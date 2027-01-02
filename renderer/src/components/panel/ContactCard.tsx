import { useMemo, useState } from 'react';
import { CalendarPlus, Copy, Pencil, Phone, Search, SquarePen } from 'lucide-react';
import { addCalendarDays, calendarDateKey, startOfCalendarDay } from '../../../../shared/calendarWorkspace';
import { contactRecipient } from '../../../../shared/contacts';
import { formatFullDateTime, listTimestampCompact } from '../../../../shared/dateFormat';
import { hasFutureReminder } from '../../../../shared/mailboxView';
import { upcomingAgendaDateTimeLabel, upcomingEventsWith } from '../../lib/calendarAgenda';
import { addressKey, findPerson, type Person } from '../../lib/people';
import { closeSideTab, setShellState, type ContactRef } from '../../lib/shellState';
import { emitToast } from '../../lib/toastBus';
import { waitingInfo } from '../../lib/waiting';
import { useAppStore } from '../../stores/AppStore';
import { goToCalendar, goToSearch } from '../shell/navigation';
import { Avatar, Button, IconButton, Tag } from '../ui';
import { ContactGroups, ContactNote, EditContactDialog } from './ContactDetails';
import { ContactFiles } from './ContactFiles';
import { ContactSorting } from './ContactSorting';
import { revealEvent, revealThread, uncoverWorkspace } from './panelNavigation';
import { colorStyle, eventColor } from './ScheduleTab';
import { useAgenda } from './useAgenda';
import { useCorrespondents } from './usePeople';
import './panel.css';

const LOOKAHEAD_DAYS = 30;

export function PersonAvatar({ person, size }: { person: Person; size: number }) {
  const { settings } = useAppStore();
  const [failed, setFailed] = useState(false);
  const photo = person.contact?.photoUrl;
  if (photo && !failed && settings.appearance.showAvatars && settings.privacy.loadRemoteImages) {
    return <img className="cc-photo" src={photo} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  }
  return <Avatar name={person.name} seed={person.email || person.name} size={size} automated={person.automated} />;
}

export function copyText(value: string): void {
  navigator.clipboard.writeText(value).then(
    () => emitToast({ type: 'success', message: 'Copied to clipboard.' }),
    error => { console.error('Could not copy:', error); emitToast({ type: 'error', message: 'Could not copy.' }); },
  );
}

function meetingTitle(name: string, own: string): string {
  const first = (value: string) => (value.includes('@') ? value.split('@')[0] : value.trim().split(/\s+/)[0]);
  return own.trim() ? `${first(name)} / ${first(own)}` : `Meeting with ${name}`;
}

/** Everything known about one person. Used in the side panel and, `wide`, on the People page. */
export function ContactCard({ contact, person, wide = false, onManageGroups }: {
  contact: ContactRef; person?: Person; wide?: boolean; onManageGroups?: () => void;
}) {
  const store = useAppStore();
  const index = useCorrespondents();
  const who = useMemo(() => person ?? findPerson(contact, store.contacts, index), [person, contact, store.contacts, index]);
  return <Card key={`${who.key}:${who.contact?.id ?? ''}`} who={who} wide={wide} onManageGroups={onManageGroups} />;
}

function Card({ who, wide, onManageGroups }: { who: Person; wide: boolean; onManageGroups?: () => void }) {
  const store = useAppStore();
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const range = useMemo(() => {
    const start = startOfCalendarDay(new Date());
    return { key: `ahead:${calendarDateKey(start)}`, startAt: start.toISOString(), endAt: addCalendarDays(start, LOOKAHEAD_DAYS).toISOString() };
  }, []);
  const reachable = Boolean(who.email) && !who.automated;
  const { events } = useAgenda(reachable ? range : null);
  const upcoming = reachable ? upcomingEventsWith(events, who.email, Date.now(), wide ? 3 : 2) : [];
  const shown = all ? who.threads.slice(0, 50) : who.threads.slice(0, wide ? 8 : 5);
  const saved = who.contact;
  const accountId = store.accounts.find(account => addressKey(account.email) === addressKey(who.accountId))?.email;

  const email = () => {
    const name = who.name === who.email ? '' : who.name;
    if (!store.startNewDraft(accountId, { to: [contactRecipient({ displayName: name, email: who.email })] })) {
      emitToast({ type: 'error', message: 'Connect an account before composing.' });
    }
  };
  const meet = () => {
    const own = store.settings.profile.fullName || store.accounts.find(account => account.email === accountId)?.displayName || '';
    goToCalendar(store);
    uncoverWorkspace(store);
    store.startCalendarEventWithGuests({ summary: meetingTitle(who.name, own), attendees: [who.email] });
  };
  const search = () => {
    // Searching closes the conversation; the card stays beside the results.
    if (!wide) setShellState({ sideContact: { email: who.email, name: who.name, accountId: who.accountId } });
    else closeSideTab();
    goToSearch(store, `from:${who.email}`);
    uncoverWorkspace(store);
  };

  return (
    <article className="cc" data-wide={wide || undefined} aria-label={who.name}>
      <header className="cc-head">
        <PersonAvatar person={who} size={52} />
        {saved && <IconButton className="cc-edit" icon={Pencil} label="Edit contact" onClick={() => setEditing(true)} />}
        <h2 className={wide ? 'ui-heading' : undefined}>{who.name}</h2>
        {saved && saved.organizations.length > 0 && <p className="cc-work">{saved.organizations.join(' · ')}</p>}
        {who.automated && <p className="ui-meta">Automated sender</p>}
        {who.email && (
          <p className="cc-line ui-meta">
            <span className="select-text">{who.email}</span>
            <IconButton size="sm" icon={Copy} label="Copy email" onClick={() => copyText(who.email)} />
          </p>
        )}
        {saved?.phoneNumbers.map(phone => (
          <p key={phone} className="cc-line ui-meta">
            <Phone aria-hidden="true" /><span className="select-text">{phone}</span>
            <IconButton size="sm" icon={Copy} label={`Copy ${phone}`} title="Copy number" onClick={() => copyText(phone)} />
          </p>
        ))}
        {who.email && (
          <div className="cc-actions">
            {reachable && <Button size="sm" variant="primary" icon={SquarePen} onClick={email}>Email</Button>}
            {reachable && <Button size="sm" icon={CalendarPlus} onClick={meet}>Meet</Button>}
            <Button size="sm" icon={Search} onClick={search}>All mail</Button>
          </div>
        )}
      </header>

      {upcoming.length > 0 && (
        <section>
          <h3 className="ui-label">Upcoming</h3>
          <div className="cc-stack">
            {upcoming.map(event => (
              <button key={`${event.accountId}:${event.calendarId}:${event.id}`} type="button" className="sp-item" onClick={() => revealEvent(store, event)}>
                <i className="cc-bar" style={colorStyle(eventColor(event, store.calendarLists))} aria-hidden="true" />
                <span className="sp-item-text"><b>{event.summary || '(No title)'}</b><small>{upcomingAgendaDateTimeLabel(event)}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="ui-label">Conversations {who.threads.length > 0 && <span className="cc-count">{who.threads.length}</span>}</h3>
        {who.threads.length === 0 && <p className="ui-meta">{store.mailboxListStatus === 'loading' ? 'Loading…' : 'No conversations stored on this Mac.'}</p>}
        {shown.map(thread => {
          const current = !wide && store.openedThread?.id === thread.id && store.openedThread.accountId === thread.accountId;
          return (
            <button key={`${thread.accountId}:${thread.id}`} type="button" className="sp-item" data-plain aria-current={current || undefined}
              title={`${thread.subject || '(no subject)'} · ${formatFullDateTime(thread.lastMessageAt)}`} onClick={() => void revealThread(store, thread)}>
              <span className="sp-item-text"><b>{thread.subject || '(no subject)'}</b></span>
              {waitingInfo(thread, store.followUpRadar) ? <Tag tone="warning">Waiting</Tag>
                : hasFutureReminder(thread) ? <Tag>Snoozed</Tag> : null}
              <small>{listTimestampCompact(thread.lastMessageAt)}</small>
            </button>
          );
        })}
        {!all && who.threads.length > shown.length && (
          <button type="button" className="ui-link cc-more" onClick={() => setAll(true)}>Show more</button>
        )}
      </section>

      {who.email && <ContactFiles person={who} limit={wide ? 8 : 4} />}
      {who.email && accountId && <ContactSorting person={who} />}
      {saved && <ContactGroups contact={saved} onCreate={onManageGroups} />}
      {saved && <ContactNote contact={saved} />}
      {editing && saved && <EditContactDialog contact={saved} onClose={() => setEditing(false)} />}
    </article>
  );
}
