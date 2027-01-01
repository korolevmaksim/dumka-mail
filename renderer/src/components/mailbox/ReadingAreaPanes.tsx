import React, { useMemo } from 'react';
import { ChevronRight, History, LoaderCircle, RotateCcw, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { retryModel } from '../../stores/useAgentPrep';
import {
  PREPARED_UNDO_SENTENCE,
  PREPARED_UNTOUCHED_SENTENCE,
  explainClearBatch,
  preparedLines,
  threadEntryKey,
} from '../../../../shared/inboxSections';
import { buildDoneSummary, doneSummaryLines, hasDoneSummaryActivity } from '../../../../shared/doneSummary';
import { DecisionSourceBadge, Kbd, KeyHint } from './SectionRows';
import { decisionAttribution } from './decisionAttribution';
import { HarborWave } from './HarborWave';
import { boundSectionKeys, actionKeyHints, type ActionKeyHints } from '../../lib/actionKeyHints';
import { activeSectionJump } from '../../lib/sectionJumpBridge';
import './harborMailbox.css';

function useActionKeyHints(): ActionKeyHints {
  const store = useAppStore();
  return useMemo(() => actionKeyHints(store.settings.shortcuts), [store.settings.shortcuts]);
}

/** A hint line item; omitted when its key is not bound in this shortcut mode. */
function HintItem({ keys, children }: { keys: readonly string[]; children: React.ReactNode }) {
  if (keys.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key, index) => <Kbd key={`${key}-${index}`}>{key}</Kbd>)} {children}
    </span>
  );
}

/** Today's totals for the active account (every account in Unified). */
function useTodaySummary() {
  const store = useAppStore();
  const account = store.activeAccount;
  const scopeEmail = !account ? '' : account.id === 'unified' ? null : account.email;
  return useMemo(
    () => buildDoneSummary(store.actionLog, scopeEmail === null ? {} : { accountIds: [scopeEmail] }),
    [store.actionLog, scopeEmail],
  );
}

const countClass = 'w-8 shrink-0 text-[calc(16px*var(--font-scale))] font-semibold tabular-nums text-[var(--accent-solid)]';
const bodyText = 'text-[calc(13.5px*var(--font-scale))] leading-relaxed text-[var(--text-secondary)]';

export function preparedStatusPrefix(options: {
  hasTodayActivity: boolean;
  handledCount: number;
  hasPendingActions?: boolean;
}): string {
  if (options.handledCount > 0 || options.hasTodayActivity || options.hasPendingActions) {
    return '';
  }
  return PREPARED_UNTOUCHED_SENTENCE;
}

/** No thread open, inbox not empty: what the sections hold and the key for each. */
export function PreparedPane() {
  const store = useAppStore();
  const summary = useTodaySummary();
  const lines = preparedLines(store.decisionSections);
  const hints = useActionKeyHints();
  const undoKey = hints.undo.keys[0];
  const handledCount = store.handledItems.length;
  const hasPendingActions = store.actionLog.some(action => action.status === 'pending_sync' || action.status === 'running');
  const statusPrefix = preparedStatusPrefix({
    hasTodayActivity: hasDoneSummaryActivity(summary),
    handledCount,
    hasPendingActions,
  });

  return (
    <section data-prepared-pane aria-labelledby="prepared-title" className="dm-reading-pane dm-harbor-idle">
      <div className="flex max-w-[600px] flex-col gap-5">
        <div className="flex flex-col gap-2">
          <HarborWave className="h-5 w-7 text-[var(--accent-solid)]" />
          <h2 id="prepared-title" className="dm-harbor-idle-title">
            Prepared for you
          </h2>
          {store.modelSortingPaused ? (
            <div className="flex flex-wrap items-center gap-2 text-[calc(13px*var(--font-scale))] text-[var(--text-secondary)]">
              <span>Model not answering — sections come from local rules for now.</span>
              <button type="button" onClick={() => retryModel()} className="dm-harbor-btn-secondary dm-harbor-btn-compact">
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          ) : (
            <p className={bodyText}>
              {store.hasModel
                ? 'Local rules protect people, invitations and security notices. AI refines the order and adds reasons. Your moves always win.'
                : 'Sorted locally by rules on this computer. Choose any section below or open a conversation to read and reply.'}
            </p>
          )}
        </div>

        <ul className="dm-harbor-idle-list" aria-label="Sections">
          {lines.map(line => (
            <li key={line.decision} data-prepared-line={line.decision} className="dm-harbor-idle-row">
              {/* The line is a link to its section in the list; the key beside it acts on the section. */}
              <button
                type="button"
                title="Show this section in the list"
                onClick={(event) => {
                  activeSectionJump()?.jumpTo(line.decision);
                  // After a pointer click the keyboard goes back to the list.
                  if (event.detail > 0) event.currentTarget.blur();
                }}
                className="-mx-2 -my-2 flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch rounded-[var(--row-radius)] px-2 py-2 text-left transition-colors hover:bg-[var(--hover-row)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <span className={countClass}>{line.count}</span>
                <span className="min-w-0 flex-1 text-[calc(13.5px*var(--font-scale))] text-[var(--text-primary)]">{line.text}</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
              </button>
              <KeyHint keys={boundSectionKeys(line.keys, hints)} />
            </li>
          ))}
        </ul>

        {handledCount > 0 && (
          <div
            data-prepared-handled-notice
            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--row-radius)] border border-[var(--border)] bg-[color-mix(in_srgb,var(--rail-bg)_55%,var(--panel-bg))] px-3.5 py-2.5"
          >
            <span className="flex min-w-0 items-center gap-2 text-[calc(13px*var(--font-scale))] text-[var(--text-secondary)]">
              <History aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--accent-solid)]" />
              <span>
                {handledCount} {handledCount === 1 ? 'conversation was' : 'conversations were'} archived by your sender rules — inspect before bringing {handledCount === 1 ? 'it' : 'them'} back.
              </span>
            </span>
            <button
              type="button"
              data-prepared-inspect-handled
              onClick={() => store.toggleHandledExpanded(true)}
              className="dm-harbor-section-action cursor-pointer"
            >
              Inspect handled
            </button>
          </div>
        )}

        <p className={bodyText}>
          {statusPrefix ? `${statusPrefix} ` : ''}
          {undoKey
            ? PREPARED_UNDO_SENTENCE.split('Z').map((part, index, parts) => (
              <span key={index}>
                {part}
                {index < parts.length - 1 ? <Kbd>{undoKey}</Kbd> : null}
              </span>
            ))
            // No undo key in this mode: the toast's Undo button still works.
            : PREPARED_UNDO_SENTENCE.replace(' with Z', '')}
        </p>

        <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">
          <HintItem keys={hints.move.keys}>move</HintItem>
          <HintItem keys={hints.jumpSection.keys}>previous or next section</HintItem>
          <HintItem keys={hints.archive.keys}>archive</HintItem>
          <HintItem keys={hints.later.keys}>later</HintItem>
          <HintItem keys={hints.archiveClearSection.keys}>archive Clear</HintItem>
          <HintItem keys={hints.moveToSection.keys}>move to another section</HintItem>
        </p>
      </div>
    </section>
  );
}

/** Clear group opened (first `⇧E`): what the second `⇧E` will do. */
export function ClearGroupPane() {
  const store = useAppStore();
  const count = store.clearBatchThreads.length;
  const clearEntries = store.decisionSections.find(section => section.decision === 'clear')?.entries;
  const first = clearEntries?.[0]?.thread;
  // Explains exactly the rows the button will archive, in list order.
  const { explanation, attributionByKey } = useMemo(() => {
    const inBatch = new Set(store.clearBatchThreads.map(thread => threadEntryKey(thread)));
    const batchEntries = (clearEntries || []).filter(entry => inBatch.has(threadEntryKey(entry.thread)));
    const byKey = new Map(batchEntries.map(entry => [threadEntryKey(entry.thread), decisionAttribution(entry.decision)] as const));
    return { explanation: explainClearBatch(batchEntries), attributionByKey: byKey };
  }, [clearEntries, store.clearBatchThreads]);
  const conversations = `${count} conversation${count === 1 ? '' : 's'}`;
  const hints = useActionKeyHints();

  return (
    <section data-clear-confirm-pane aria-labelledby="clear-confirm-title" className="dm-reading-pane dm-harbor-idle">
      <div className="flex max-w-[600px] flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 id="clear-confirm-title" className="dm-harbor-idle-title">
            Archive {conversations}
          </h2>
          <p className={bodyText}>They leave the inbox and stay in All mail. Nothing is deleted and nothing is sent to these senders.</p>
        </div>

        <ul className="dm-harbor-idle-list">
          <li className="dm-harbor-idle-row">
            <span className="min-w-0 flex-1 text-[calc(13.5px*var(--font-scale))] leading-relaxed text-[var(--text-primary)]">
              <strong className="font-semibold">Why these.</strong> {explanation.summary}
            </span>
          </li>
          {explanation.reasons.length > 0 && (
            <li className="dm-harbor-idle-row !items-start" data-clear-reasons>
              <ul className="flex min-w-0 flex-1 flex-col gap-2">
                {explanation.reasons.map(item => {
                  const attr = attributionByKey.get(item.key);
                  return (
                    <li key={item.key} className="flex min-w-0 items-baseline gap-2.5 text-[calc(13px*var(--font-scale))]">
                      {attr ? (
                        <DecisionSourceBadge source={attr.source} label={attr.badge} tooltip={attr.tooltip} compact />
                      ) : null}
                      <span className="w-[136px] shrink-0 truncate font-semibold text-[var(--text-primary)]">{item.sender}</span>
                      <span className="min-w-0 flex-1 text-[var(--text-secondary)]">{item.reason}</span>
                    </li>
                  );
                })}
                {explanation.more > 0 && (
                  <li className="text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">
                    and {explanation.more} more, each checked in the list
                  </li>
                )}
              </ul>
            </li>
          )}
          <li className="dm-harbor-idle-row">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--accent-solid)]" />
            <span className={bodyText}>Kept out of this group: anything from a person, security notices, invitations.</span>
          </li>
          <li className="dm-harbor-idle-row">
            <span className={bodyText}>
              Uncheck a row to keep it.{' '}
              {hints.moveToSection.keys.length > 0
                ? <><Kbd>V</Kbd> moves it to another section. The move is remembered for that conversation only.</>
                : 'Move to another section (row menu) to remember the correction.'}
            </span>
          </li>
        </ul>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="dm-harbor-btn-primary"
            disabled={count === 0}
            aria-keyshortcuts={hints.archiveClearSection.aria}
            onClick={() => void store.runClearGroupAction()}
          >
            Archive {count}
            {hints.archiveClearSection.keys.length > 0 && (
              <span aria-hidden="true" className="inline-flex items-center gap-0.5 opacity-90">
                {hints.archiveClearSection.keys.map((key, index) => (
                  <kbd key={`${key}-${index}`} className="rounded border border-current/40 px-1 font-mono text-[calc(10.5px*var(--font-scale))] font-normal leading-[14px]">
                    {key}
                  </kbd>
                ))}
              </span>
            )}
          </button>
          {first && (
            <button
              type="button"
              className="dm-harbor-btn-secondary"
              onClick={() => {
                store.setWorkspaceView('mail');
                void store.openThread(first);
              }}
            >
              Open one by one
            </button>
          )}
          <button type="button" className="dm-harbor-btn-secondary" onClick={() => store.toggleSectionGroup('clear', false)}>
            Collapse
          </button>
        </div>
        <p className="text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">
          {hints.undo.keys.length > 0
            ? <>One <Kbd>Z</Kbd> brings all {count} back.</>
            : <>One Undo brings all {count} back.</>}
        </p>
      </div>
    </section>
  );
}

/** Inbox empty after the first sync: today's work for the active account. */
export function DoneSummaryPane() {
  const store = useAppStore();
  const summary = useTodaySummary();
  const lines = doneSummaryLines(summary);
  const laterCount = store.mailboxCounts.later || 0;
  const waitingCount = store.mailboxCounts.waiting || 0;
  const handledCount = store.handledItems.length;
  const openMailbox = (view: 'later' | 'waiting') => {
    store.setWorkspaceView('mail');
    store.setMailboxView(view);
  };

  return (
    <section data-done-summary aria-labelledby="done-summary-title" className="dm-reading-pane dm-harbor-idle">
      <div className="flex max-w-[600px] flex-col gap-5">
        <div className="flex flex-col gap-2">
          <HarborWave className="h-5 w-7 text-[var(--accent-solid)]" />
          <h2 id="done-summary-title" className="dm-harbor-idle-title">
            {lines.length > 0 ? 'Done today' : 'Inbox is clear'}
          </h2>
          {lines.length === 0 ? <p className={bodyText}>Nothing needs you right now.</p> : null}
        </div>
        {lines.length > 0 ? (
          <ul className="dm-harbor-idle-list" aria-label="Today">
            {lines.map(line => (
              <li key={line.id} data-done-line={line.id} className="dm-harbor-idle-row">
                <span className={countClass}>{line.count}</span>
                <span className="min-w-0 flex-1 text-[calc(13.5px*var(--font-scale))] text-[var(--text-primary)]">{line.text}</span>
                {line.id === 'unsubscribed' && <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">cannot be undone</span>}
              </li>
            ))}
          </ul>
        ) : null}
        {(laterCount > 0 || waitingCount > 0) && (
          <p className={bodyText}>
            {[
              laterCount > 0 ? `${laterCount} conversation${laterCount === 1 ? ' is' : 's are'} waiting in Later` : null,
              waitingCount > 0 ? `${waitingCount} sent conversation${waitingCount === 1 ? ' is' : 's are'} waiting for an answer` : null,
            ].filter(Boolean).join(' and ')}.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" data-open-mailbox="later" className="dm-harbor-btn-secondary" onClick={() => openMailbox('later')}>Open Later</button>
          <button type="button" data-open-mailbox="waiting" className="dm-harbor-btn-secondary" onClick={() => openMailbox('waiting')}>Open Waiting</button>
          {handledCount > 0 && (
            <button
              type="button"
              data-done-inspect-handled
              className="dm-harbor-btn-secondary"
              onClick={() => store.toggleHandledExpanded(true)}
            >
              <History aria-hidden="true" className="h-4 w-4 text-[var(--accent-solid)]" />
              Inspect {handledCount} rule {handledCount === 1 ? 'archive' : 'archives'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** First sync still running and nothing has arrived yet. */
export function FetchingInboxPane() {
  return (
    <section data-fetching-pane aria-labelledby="fetching-title" className="dm-reading-pane dm-harbor-idle">
      <div className="flex max-w-[600px] flex-col gap-3">
        <div className="flex items-center gap-2.5 text-[var(--accent-solid)]">
          <HarborWave className="h-5 w-7" />
          <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        </div>
        <h2 id="fetching-title" className="dm-harbor-idle-title">Getting your inbox</h2>
        <p className={bodyText}>The first conversations appear as they arrive. You can open and answer them while the rest comes in. Nothing changes in Gmail until you act.</p>
      </div>
    </section>
  );
}
