import { useMemo} from 'react';
import { Archive, CircleCheck, Clock, History, Hourglass, Inbox, ListFilter, LoaderCircle, MailX, ShieldCheck, Sparkles } from 'lucide-react';
import { withKey } from '../../../../shared/appKeymap';
import { buildDoneSummary, doneSummaryLines } from '../../../../shared/doneSummary';
import { conversationsLabel, explainClearBatch, hasDecisionModel, idleInboxCopy, threadEntryKey } from '../../../../shared/inboxSections';
import { MAILBOX_VIEW_LABELS } from '../../../../shared/mailboxNavigation';
import { actionKeyHints, hintLabel } from '../../lib/actionKeyHints';
import { resolveAskAccess } from '../../lib/askDumka';
import { firstListedThread } from '../../lib/inboxListItems';
import { NO_LIST_FILTER, entriesOf } from '../../lib/inboxView';
import { requestShell } from '../../lib/shellState';
import { useAppStore } from '../../stores/AppStore';
import { goToMailbox, goToPage } from '../shell/navigation';
import { Button, EmptyState, Kbd, Tag } from '../ui';
import { MAILBOX_ICONS } from './mailboxIcons';
import { decisionAttribution } from './decisionAttribution';
import './mailbox.css';

type Store = ReturnType<typeof useAppStore>;

/** Ask Dumka can answer about the mailbox in scope. */
export function canAskAboutMailbox(store: Store): boolean {
  return hasDecisionModel(store.aiProviderDesc) && resolveAskAccess({ settings: store.settings, accounts: store.accounts, activeAccount: store.activeAccount, openedThread: null }).status === 'ready';
}

export function askAboutMailboxText(store: Store, text?: string): void {
  if (!requestShell({ type: 'ask', scope: 'mailbox', text })) store.setAiPanelOpen(true);
}

/** Today's totals for the active account (every account in Unified). */
function useTodaySummary() {
  const store = useAppStore();
  const account = store.activeAccount;
  const scopeEmail = !account ? '' : account.id === 'unified' ? null : account.email;
  return useMemo(() => buildDoneSummary(store.actionLog, scopeEmail === null ? {} : { accountIds: [scopeEmail] }), [store.actionLog, scopeEmail]);
}

function useHints() {
  const { shortcuts } = useAppStore().settings;
  return useMemo(() => actionKeyHints(shortcuts), [shortcuts]);
}

/** No conversation open and the inbox is not empty. */
export function PreparedPane() {
  const store = useAppStore();
  const listed = store.listedThreads;
  const first = firstListedThread(store.mailboxListItems);
  const closed = first ? undefined : store.mailboxListItems.find(item => item.kind === 'collapsedGroup');
  const copy = idleInboxCopy({
    total: store.listFiltered ? listed.length : store.mailboxCounts.inbox || listed.length,
    unread: listed.filter(thread => thread.isUnread).length,
    needsYou: store.inboxGroupSections.find(section => section.group === 'needsYou')?.entries.length || 0,
    filtered: store.listFiltered,
  });
  return (
    <section data-prepared-pane aria-label="Inbox overview" className="ml-idle">
      <EmptyState icon={listed.length === 0 ? ListFilter : Inbox} title={copy.title} actions={<>
        {first && <Button onClick={() => { store.setWorkspaceView('mail'); void store.openThread(first); }}>Open first</Button>}
        {closed?.kind === 'collapsedGroup' && <Button onClick={() => store.toggleSectionGroup(closed.decision, true)}>Show {closed.label}</Button>}
        {listed.length === 0 && <Button onClick={() => store.setListFilter(NO_LIST_FILTER)}>Clear filter</Button>}
        {canAskAboutMailbox(store) && <Button variant="ai" icon={Sparkles} onClick={() => askAboutMailboxText(store)}>Ask Dumka</Button>}
      </>}>{copy.body}</EmptyState>
    </section>
  );
}

/** Low priority opened (first `⇧E`): what the second `⇧E` will do. */
export function ClearGroupPane() {
  const store = useAppStore();
  const hints = useHints();
  const count = store.clearBatchThreads.length;
  const clearEntries = entriesOf(store.decisionSections, 'clear');
  const groupEntries = store.inboxGroupSections.find(section => section.group === 'lowPriority')?.entries || [];
  const first = clearEntries[0]?.thread || groupEntries[0]?.thread;
  const kept = clearEntries.filter(entry => entry.decision.protected).length;
  const senders = new Set(store.unsubscribeBatchEntries.map(entry => `${entry.thread.accountId}:${entry.thread.senderEmail.toLowerCase()}`)).size;
  // Explains exactly the rows the button will archive, in list order.
  const { explanation, sourceByKey } = useMemo(() => {
    const inBatch = new Set(store.clearBatchThreads.map(threadEntryKey));
    const batch = entriesOf(store.decisionSections, 'clear').filter(entry => inBatch.has(threadEntryKey(entry.thread)));
    return {
      explanation: explainClearBatch(batch),
      sourceByKey: new Map(batch.map(entry => [threadEntryKey(entry.thread), decisionAttribution(entry.decision)] as const)),
    };
  }, [store.decisionSections, store.clearBatchThreads]);
  const moveKey = hintLabel(hints.moveToSection);
  const undoKey = hintLabel(hints.undo);
  const collapse = <Button variant="ghost" onClick={() => store.toggleSectionGroup('clear', false)}>Collapse</Button>;
  const unsubscribe = senders > 0 && (
    <Button icon={MailX} variant={clearEntries.length === 0 ? 'primary' : 'secondary'} disabled={store.unsubscribeReviewBusy}
      onClick={() => void store.reviewUnsubscribeGroup()}>Unsubscribe…</Button>
  );
  const openOne = first && <Button onClick={() => { store.setWorkspaceView('mail'); void store.openThread(first); }}>Open one by one</Button>;

  if (clearEntries.length === 0) {
    return (
      <section data-clear-confirm-pane aria-label="Low priority" className="ml-idle">
        <EmptyState icon={MailX} title={senders > 0 ? `${senders} ${senders === 1 ? 'sender' : 'senders'} you can unsubscribe from` : 'Low priority'}
          actions={<>{unsubscribe}{openOne}{collapse}</>}>
          {senders > 0 ? 'Promotional mailing lists. Nothing is sent until you confirm.' : 'Nothing here can be archived together.'}
        </EmptyState>
      </section>
    );
  }

  return (
    <section data-clear-confirm-pane aria-labelledby="clear-confirm-title" className="ml-idle">
      <div className="ml-review">
        <header>
          <h2 id="clear-confirm-title" className="ui-heading">Archive {conversationsLabel(count)}</h2>
          <p>They leave the inbox and stay in All mail. Nothing is deleted and nothing is sent to these senders.</p>
        </header>
        <div className="ui-card">
          {count > 0 && <div className="ui-row"><span><strong>Why these.</strong> {explanation.summary}</span></div>}
          {explanation.reasons.length > 0 && (
            <div className="ui-row" data-clear-reasons>
              <ul className="ml-reasons">
                {explanation.reasons.map(item => {
                  const source = sourceByKey.get(item.key);
                  return (
                    <li key={item.key}>
                      <Tag tone={source?.source === 'model' ? 'ai' : 'neutral'} title={source?.tooltip}>{source?.badge === 'Rule' ? 'Rules' : source?.badge}</Tag>
                      <strong>{item.sender}</strong>
                      <span>{item.reason}</span>
                    </li>
                  );
                })}
                {explanation.more > 0 && <li className="ui-meta block">and {explanation.more} more, each checked in the list</li>}
              </ul>
            </div>
          )}
          <div className="ui-row">
            <ShieldCheck aria-hidden="true" />
            <span>
              Mail from people, security notices and invitations is never archived this way.
              {kept > 0 && ` ${conversationsLabel(kept)} here ${kept === 1 ? 'stays' : 'stay'} in the inbox.`}
              {senders > 0 && ` Mail from ${senders} ${senders === 1 ? 'sender' : 'senders'} you can unsubscribe from is not included.`}
            </span>
          </div>
          <div className="ui-row">
            <span>Uncheck a row to keep it. {moveKey ? <><Kbd>{moveKey}</Kbd> moves it</> : 'Move to group in its menu moves it'} to another group.</span>
          </div>
        </div>
        <div className="ml-review-actions">
          <Button variant="primary" icon={Archive} disabled={count === 0} aria-keyshortcuts={hints.archiveClearSection.aria}
            title={withKey('Archive', hintLabel(hints.archiveClearSection))} onClick={() => void store.runClearGroupAction()}>Archive {count}</Button>
          {unsubscribe}
          {openOne}
          {collapse}
        </div>
        {count > 0 && <p className="ui-meta">One {undoKey ? <Kbd>{undoKey}</Kbd> : 'Undo'} brings {count === 1 ? 'it' : `all ${count}`} back.</p>}
      </div>
    </section>
  );
}

/** Inbox empty after the first sync: today's work for the active account. */
export function DoneSummaryPane() {
  const store = useAppStore();
  const lines = doneSummaryLines(useTodaySummary());
  const snoozed = store.mailboxCounts.later || 0;
  const waiting = store.mailboxCounts.waiting || 0;
  const handled = store.handledItems.length;
  const ahead = [
    snoozed > 0 ? `${conversationsLabel(snoozed)} snoozed` : null,
    waiting > 0 ? `${waiting} waiting for a reply` : null,
  ].filter(Boolean).join(' · ');
  const actions = (snoozed > 0 || waiting > 0 || handled > 0) && <>
    {snoozed > 0 && <Button icon={Clock} data-open-mailbox="later" onClick={() => goToMailbox(store, 'later')}>Open Snoozed</Button>}
    {waiting > 0 && <Button icon={Hourglass} data-open-mailbox="waiting" onClick={() => goToMailbox(store, 'waiting')}>Open Waiting</Button>}
    {handled > 0 && <Button icon={History} data-done-inspect-handled onClick={() => goToPage(store, 'activity')}>Review {handled} archived by rules</Button>}
  </>;
  return (
    <section data-done-summary aria-label="Inbox is clear" className="ml-idle">
      <div className="m-auto flex w-full max-w-[400px] flex-col items-center px-6 py-10">
        <EmptyState icon={CircleCheck} title="Inbox is clear" className="!p-0">{ahead || 'Nothing needs you right now.'}</EmptyState>
        <div className="ml-idle-extra w-full">
          {lines.length > 0 && (
            <ul className="ui-card ml-done" aria-label="Done today">
              {lines.map(line => (
                <li key={line.id} data-done-line={line.id}>
                  <b>{line.count}</b><span className="ml-grow">{line.text}</span>
                  {line.id === 'unsubscribed' && <span className="ui-meta">can’t be undone</span>}
                </li>
              ))}
            </ul>
          )}
          {actions && <div className="ui-empty-actions !mt-1">{actions}</div>}
        </div>
      </div>
    </section>
  );
}

/** First sync still running and nothing has arrived yet. */
export function FetchingInboxPane() {
  return (
    <section data-fetching-pane aria-label="Getting your inbox" className="ml-idle">
      <EmptyState icon={LoaderCircle} title="Getting your inbox" className="ml-spin">
        The first conversations appear as they arrive. You can open and answer them while the rest comes in. Nothing changes in Gmail until you act.
      </EmptyState>
    </section>
  );
}

/** No conversation open in any other mailbox. */
export function MailboxIdlePane() {
  const store = useAppStore();
  const view = store.mailboxView;
  const icon = MAILBOX_ICONS[view];
  if (view === 'drafts') {
    if (store.draftsList.length === 0) return <div className="ml-idle" aria-hidden="true" />;
    return (
      <section className="ml-idle" aria-label="Drafts">
        <EmptyState icon={icon} title="Pick a draft to keep writing" />
      </section>
    );
  }
  if (store.mailboxListStatus !== 'ready') return <div className="ml-idle" aria-hidden="true" />;
  const first = firstListedThread(store.mailboxListItems);
  // The list already explains an empty mailbox.
  if (!first) return <div className="ml-idle" aria-hidden="true" />;
  return (
    <section className="ml-idle" aria-label={MAILBOX_VIEW_LABELS[view]}>
      <EmptyState icon={icon} title="No conversation open" actions={<Button onClick={() => void store.openThread(first)}>Open first</Button>}>Choose a conversation from the list.</EmptyState>
    </section>
  );
}
