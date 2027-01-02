import { useMemo, useState } from 'react';
import {
  Archive, Bell, BellOff, CalendarCheck, CalendarPlus, Check, ChevronRight, Clock, FlaskConical, Forward, History, Inbox,
  Mail, MailMinus, MailOpen, OctagonAlert, Reply, Send, Sparkles, Tag as TagIcon, Trash2, TriangleAlert, Undo2, type LucideIcon,
} from 'lucide-react';
import { isAIProviderUnavailable } from '../../../../shared/aiErrors';
import { formatDateTime, formatFullDateTime } from '../../../../shared/dateFormat';
import { ACTION_KIND_META, type MailActionLog, type MailThread } from '../../../../shared/types';
import {
  activityKey, activityOwner, activitySubject, describeActivity, describePermissions, isCancelledSend, isNotableActivity,
  type ActivityOwner, type ActivitySources,
} from '../../lib/mailActivity';
import { useAppStore } from '../../stores/AppStore';
import { useHandledMail } from '../pages/useHandledMail';
import { openSettings, revealThread } from '../panel/panelNavigation';
import { AccountMark } from '../shell/AccountSwitcher';
import { Avatar, Banner, Button, EmptyState, Tag, type Tone } from '../ui';
import { MailSyncDetails } from './MailSyncStatus';
import { ScheduledActivity } from './ScheduledActivity';

const PAGE = 30;
const HANDLED_PAGE = 8;

const ICONS: Record<string, LucideIcon> = {
  CheckCircle: Archive, Inbox, ArchiveRestore: Inbox, MailOpen, Mail, Trash2, OctagonAlert, BellOff, Bell,
  Tag: TagIcon, FolderInput: TagIcon, Clock, Send, CalendarCheck, CalendarPlus, MailMinus, Sparkles, Forward, Reply, FlaskConical,
};
const STATUS_TONE: Record<string, Tone> = { Stopped: 'danger', 'Waiting for Gmail': 'warning', Scheduled: 'info' };

function When({ at }: { at: string }) {
  return <time className="ui-meta act-when" dateTime={at} title={formatFullDateTime(at)}>{formatDateTime(at)}</time>;
}

function Subject({ subject, detail, thread }: { subject: string; detail: string; thread: MailThread | null }) {
  const store = useAppStore();
  const body = <><b>{subject}</b><small>{detail}</small></>;
  return thread
    ? <button type="button" className="act-text" title="Open conversation" onClick={() => void revealThread(store, thread)}>{body}</button>
    : <div className="act-text">{body}</div>;
}

function ActionRows({ entries, sources, several }: { entries: MailActionLog[]; sources: ActivitySources; several: boolean }) {
  const [limit, setLimit] = useState(PAGE);
  const now = Date.now();
  return <>
    <div className="ui-card">
      {entries.slice(0, limit).map(entry => {
        const row = describeActivity(entry, now);
        const { subject, thread, detail } = activitySubject(entry, sources);
        const Icon = ICONS[ACTION_KIND_META[entry.kind]?.icon] ?? Check;
        const cancelled = isCancelledSend(entry);
        const title = cancelled ? 'Scheduled send canceled' : row.title;
        const action = detail ? `${title}${/^(until|to) /.test(detail) ? ' ' : ': '}${detail}` : title;
        const rest = [row.actor, several ? entry.accountId : ''].filter(Boolean);
        return (
          <div key={entry.id} className="ui-row act-row">
            <span className="act-icon"><Icon aria-hidden="true" /></span>
            <div className="act-main">
              <Subject subject={subject || action} detail={[...(subject ? [action] : []), ...rest].join(' · ')} thread={thread} />
              {entry.failureMessage && entry.status !== 'completed' && !cancelled && <p className="act-failure select-text">{entry.failureMessage}</p>}
            </div>
            {entry.status !== 'completed' && !cancelled && <Tag tone={STATUS_TONE[row.status] ?? 'neutral'}>{row.status}</Tag>}
            <When at={row.date} />
          </div>
        );
      })}
    </div>
    {entries.length > limit && <Button variant="ghost" size="sm" className="act-more" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
  </>;
}

function Permissions() {
  const store = useAppStore();
  const hasAI = store.aiProvider !== 'disabled' && !isAIProviderUnavailable(store.aiProviderDesc);
  const accounts = store.accounts.filter(a => store.activeAccount?.id === 'unified' || a.id === store.activeAccount?.id);
  return (
    <section className="act-section">
      <div className="act-heading">
        <h2 className="ui-label">What Dumka may do</h2>
        <button type="button" className="ui-link" onClick={() => openSettings(store, { tab: 'ai' })}>AI settings</button>
      </div>
      <div className="ui-card">
        {accounts.map(account => (
          <button key={account.id} type="button" className="ui-row act-row act-link" title={`Change permissions for ${account.email}`}
            onClick={() => openSettings(store, { accountId: account.email })}>
            <AccountMark account={account} showAvatars={store.settings.appearance.showAvatars} />
            <span className="act-text">
              <b>{account.email}</b>
              <small data-wrap>{describePermissions(store.settings, account.email, { hasAI, drafts: store.settings.ai.proactiveDraftsEnabled })}</small>
            </span>
            <ChevronRight className="act-chevron" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}

export function MailActivity({ owner = 'auto' }: { owner?: ActivityOwner }) {
  const store = useAppStore();
  const [allHandled, setAllHandled] = useState(false);
  const scope = store.activeAccount;
  const several = scope?.id === 'unified' && store.accounts.length > 1;
  const threads = useMemo(() => new Map(store.threads.map(thread => [activityKey(thread.accountId, thread.id), thread])), [store.threads]);
  const sources: ActivitySources = { threads, drafts: store.draftsList, events: store.calendarEvents, labels: store.labelDefinitions };
  const handled = useHandledMail(threads);
  const handledIds = new Set(handled.items.map(item => item.actionId));
  const entries = store.actionLog.filter(item => (scope?.id === 'unified' || scope?.email === item.accountId)
    && activityOwner(item) === owner && isNotableActivity(item) && !handledIds.has(item.id));

  if (owner === 'you') {
    return <>
      <MailSyncDetails />
      <section className="act-section">
        {entries.length ? <ActionRows entries={entries} sources={sources} several={several} />
          : <EmptyState icon={History} title="No actions yet">Things you archive, snooze or send appear here.</EmptyState>}
      </section>
    </>;
  }

  const shown = allHandled ? handled.items : handled.items.slice(0, HANDLED_PAGE);
  return <>
    <MailSyncDetails />
    <section className="act-section">
      <div className="act-heading">
        <h2 className="ui-label">Archived by your rules</h2>
        {handled.items.length > 1 && <button type="button" className="ui-link" onClick={() => void handled.bringBackAll()}>Bring all back</button>}
        {handled.items.length > 0 && <button type="button" className="ui-link" title="Clear this list. The mail stays archived." onClick={() => void handled.markReviewed()}>Mark as reviewed</button>}
        <button type="button" className="ui-link" onClick={() => openSettings(store, { tab: 'rules' })}>Manage rules</button>
      </div>
      {handled.failed ? (
        <Banner tone="warning" icon={TriangleAlert} actions={<Button size="sm" onClick={handled.reload}>Try again</Button>}>
          Could not load what your rules archived.
        </Banner>
      ) : handled.items.length === 0 ? (
        <p className="act-none ui-inset">Nothing new. Mail your sender rules archive appears here.</p>
      ) : <>
        <div className="ui-card">
          {shown.map(item => (
            <div key={item.actionId} className="ui-row act-row">
              <Avatar name={item.senderName || item.senderEmail} seed={item.senderEmail} size={30} automated />
              <Subject subject={item.subject || '(no subject)'} thread={threads.get(activityKey(item.accountId, item.threadId)) ?? null}
                detail={[item.senderName || item.senderEmail, 'Archived on arrival', several ? item.accountId : ''].filter(Boolean).join(' · ')} />
              <When at={item.handledAt} />
              <Button size="sm" icon={Undo2} aria-label={`Bring back ${item.subject || 'conversation'}`} onClick={() => void handled.bringBack(item)}>Bring back</Button>
            </div>
          ))}
        </div>
        {handled.items.length > shown.length && (
          <Button variant="ghost" size="sm" className="act-more" onClick={() => setAllHandled(true)}>Show {handled.items.length - shown.length} more</Button>
        )}
      </>}
    </section>
    <ScheduledActivity />
    {entries.length > 0 && (
      <section className="act-section">
        <h2 className="ui-label act-heading">Earlier automatic actions</h2>
        <ActionRows entries={entries} sources={sources} several={several} />
      </section>
    )}
    <Permissions />
  </>;
}
