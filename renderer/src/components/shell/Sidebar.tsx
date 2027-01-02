import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronUp, Command, ContactRound, Ellipsis, History, Mail, PanelLeft, Settings, Sparkles, SquarePen, type LucideIcon } from 'lucide-react';
import { shortKey, withKey } from '../../../../shared/appKeymap';
import { filterCalendarEvents } from '../../../../shared/calendarWorkspace';
import { formatTime } from '../../../../shared/dateFormat';
import { MAILBOX_VIEW_LABELS } from '../../../../shared/mailboxNavigation';
import { DUMKA_MUTED_LABEL_NAME, isThreadInMailbox } from '../../../../shared/mailboxView';
import type { CalendarEvent, MailboxView, MailLabelDefinition, MailThread } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { composeOrConnectAccount } from '../../lib/composeOrConnect';
import { closeSideTab, requestShell, setShellState, useShellState } from '../../lib/shellState';
import { MailSyncIndicator } from '../layout/MailSyncStatus';
import { MAILBOX_ICONS } from '../mailbox/mailboxIcons';
import { IconButton } from '../ui';
import { AccountSwitcher } from './AccountSwitcher';
import { SidebarLabels } from './SidebarLabels';
import { goToCalendar, goToMail, goToMailbox, goToPage } from './navigation';
import './shell.css';

const PRIMARY: MailboxView[] = ['inbox', 'later', 'waiting', 'drafts', 'sent', 'allMail'];
const SECONDARY: MailboxView[] = ['trash', 'spam', 'muted'];
const UP_NEXT_WINDOW_MS = 12 * 60 * 60 * 1000;

function NavItem({ icon: Icon, label, count, strong, current, onClick, title, className = '', hint }: {
  icon: LucideIcon; label: string; count?: number; strong?: boolean; current?: boolean;
  onClick: () => void; title?: string; className?: string; hint?: string;
}) {
  return (
    <button type="button" className={`shell-nav ${className}`} title={title || label}
      aria-label={count ? `${label}, ${count}` : label} aria-current={current ? 'page' : undefined} onClick={onClick}>
      <Icon aria-hidden="true" />
      <span>{label}</span>
      {count ? <small data-strong={strong || undefined}>{count}</small> : null}
      {hint && <kbd aria-hidden="true">{hint}</kbd>}
    </button>
  );
}

/** The next timed event the person attends, starting within twelve hours. */
export function nextEvent(events: readonly CalendarEvent[], now: number): CalendarEvent | null {
  let best: CalendarEvent | null = null;
  let bestAt = now + UP_NEXT_WINDOW_MS;
  for (const event of events) {
    if (event.isAllDay || event.status === 'cancelled' || event.selfResponseStatus === 'declined') continue;
    const at = Date.parse(event.startAt);
    if (at > now && at <= bestAt) { best = event; bestAt = at; }
  }
  return best;
}

/** Unread conversations in the inbox of the loaded scope. */
export function unreadInboxCount(threads: readonly MailThread[], labels: readonly MailLabelDefinition[], now: Date = new Date()): number {
  const mutedLabelIdsByAccount: Record<string, string[]> = {};
  for (const label of labels) {
    if (label.name.trim().toLowerCase() === DUMKA_MUTED_LABEL_NAME.toLowerCase()) (mutedLabelIdsByAccount[label.accountId] ||= []).push(label.id);
  }
  let count = 0;
  for (const thread of threads) if (thread.isUnread && isThreadInMailbox(thread, 'inbox', now, { mutedLabelIdsByAccount })) count += 1;
  return count;
}

function startsIn(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 && hours < 3 ? `in ${hours} h ${minutes % 60} min` : `in ${hours} h`;
}

function UpNext() {
  const store = useAppStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const scope = store.activeAccount && store.activeAccount.id !== 'unified' ? store.activeAccount.email.toLowerCase() : null;
  const hidden = store.settings.calendar.hiddenCalendarIds;
  const event = useMemo(() => nextEvent(
    filterCalendarEvents(store.calendarEvents, store.calendarLists, hidden || [], '')
      .filter(item => !scope || item.accountId.toLowerCase() === scope), now), [store.calendarEvents, store.calendarLists, hidden, scope, now]);
  if (!event) return null;
  return (
    <button type="button" className="shell-upnext" title="Open in calendar" onClick={() => store.openCalendarEvent(event)}>
      <small><i aria-hidden="true" />Next · {startsIn(Date.parse(event.startAt) - now)}</small>
      <strong>{event.summary || '(No title)'}</strong>
      <span>{formatTime(event.startAt)}{event.location ? ` · ${event.location}` : ''}</span>
    </button>
  );
}

export function Sidebar({ compact, onToggleCompact }: { compact: boolean; onToggleCompact: () => void }) {
  const store = useAppStore();
  const page = useShellState(state => state.page);
  const [more, setMore] = useState(false);
  const [navigating, setNavigating] = useState('');
  const inCalendar = store.workspaceView === 'calendar';
  const inMail = !inCalendar && !page;
  const showMore = more || (inMail && SECONDARY.includes(store.mailboxView));
  const compose = shortKey('compose', store.settings.shortcuts);
  const navSlot = useCallback((node: HTMLElement | null) => setShellState({ calendarNavSlot: node }), []);
  const actionSlot = useCallback((node: HTMLElement | null) => setShellState({ calendarActionSlot: node }), []);

  const { phase, label } = store.navigationActivity;
  useEffect(() => {
    if (phase === 'idle') { setNavigating(''); return; }
    const timer = window.setTimeout(() => setNavigating(label), 120);
    return () => window.clearTimeout(timer);
  }, [phase, label]);

  const unread = useMemo(() => unreadInboxCount(store.threads, store.labelDefinitions), [store.threads, store.labelDefinitions]);
  const mailbox = (view: MailboxView) => {
    const count = view === 'drafts' ? store.draftsList.length
      : view === 'inbox' ? unread
      : (view === 'waiting' || view === 'later') && store.mailboxListStatus === 'ready' ? store.mailboxCounts[view] : 0;
    return <NavItem key={view} icon={MAILBOX_ICONS[view]} label={MAILBOX_VIEW_LABELS[view]} count={count} strong={view === 'inbox'}
      current={inMail && store.mailboxView === view && !store.searchQuery} onClick={() => goToMailbox(store, view)} />;
  };

  return (
    <nav id="mail-navigation" className="shell-sidebar" aria-label="Main navigation" data-compact={compact}>
      <div className="shell-drag">
        <IconButton icon={PanelLeft} size="sm" label={compact ? 'Expand sidebar' : 'Collapse sidebar'} aria-controls="mail-navigation"
          aria-expanded={!compact} onClick={onToggleCompact} />
      </div>
      <AccountSwitcher />
      <div className="shell-switch" role="group" aria-label="Workspace">
        <button type="button" aria-pressed={!inCalendar} title="Mail" aria-label="Mail" onClick={() => goToMail(store)}><Mail aria-hidden="true" /><span>Mail</span></button>
        <button type="button" aria-pressed={inCalendar} title="Calendar (⌘⇧C)" aria-label="Calendar" onClick={() => goToCalendar(store)}><CalendarDays aria-hidden="true" /><span>Calendar</span></button>
      </div>
      {inCalendar ? <div className="shell-action-slot" ref={actionSlot} /> : (
        <button type="button" className="shell-primary" title={withKey('Compose', compose)} aria-label="Compose" onClick={() => composeOrConnectAccount(store)}>
          <SquarePen aria-hidden="true" /><span>Compose</span>{compose && <kbd aria-hidden="true">{compose}</kbd>}
        </button>
      )}
      {inCalendar ? <div className="shell-scroll shell-calendar-slot" ref={navSlot} /> : (
        <div className="shell-scroll">
          {PRIMARY.map(mailbox)}
          {showMore && SECONDARY.map(mailbox)}
          <button type="button" className="shell-nav shell-nav-quiet" aria-expanded={showMore} aria-label={showMore ? 'Fewer mailboxes' : 'More mailboxes'}
            title={showMore ? 'Less' : 'More'} onClick={() => setMore(!showMore)}>
            {showMore ? <ChevronUp aria-hidden="true" /> : <Ellipsis aria-hidden="true" />}<span>{showMore ? 'Less' : 'More'}</span>
          </button>
          <SidebarLabels active={inMail} />
        </div>
      )}
      {!inCalendar && <UpNext />}
      <MailSyncIndicator searching={inMail && Boolean(store.searchQuery.trim())} navigation={navigating} onOpen={() => goToPage(store, 'activity')} />
      <div className="shell-foot">
        <NavItem icon={Sparkles} label="Ask Dumka" className="shell-ask" hint="⌘J" title="Ask Dumka (⌘J)" current={store.aiPanelOpen}
          onClick={() => { closeSideTab(); store.setAiPanelOpen(!store.aiPanelOpen); }} />
        <NavItem icon={ContactRound} label="People" current={!inCalendar && page === 'people'} onClick={() => goToPage(store, 'people')} />
        <NavItem icon={History} label="Activity" count={store.handledItems.length} current={!inCalendar && page === 'activity'} onClick={() => goToPage(store, 'activity')} />
        <div className="shell-foot-row">
          <NavItem icon={Settings} label="Settings" title="Settings (⌘,)" current={store.settingsOpen} onClick={() => store.setSettingsOpen(true)} />
          <IconButton icon={Command} label={withKey('Commands', shortKey('commandPalette', store.settings.shortcuts))} onClick={() => requestShell({ type: 'commands' })} />
        </div>
      </div>
    </nav>
  );
}
