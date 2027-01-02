import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { groupThreadsByDecision, type DecisionEntry, type DecisionSection } from '../../../shared/decision';
import { INBOX_GROUP_KEY, INBOX_GROUP_LABELS, groupIntoInbox, groupOfKey, type InboxGroup, type InboxGroupSection } from '../../../shared/inboxGroups';
import {
  buildUserCorrection,
  hasDecisionModel,
  indexDecisionRecords,
  planClearBatch,
  frozenBatchIsGone,
  planLaterBatch,
  resolveInboxDecision,
  selectGroupBatch,
  selectUnsubscribeBatch,
  threadEntryKey,
  type StoredDecisions,
  type ThreadDecisionMap,
} from '../../../shared/inboxSections';
import { senderSectionAvailability } from '../../../shared/senderSections';
import { aggregateMailActionResults } from '../../../shared/mailActionFeedback';
import {
  confirmedUnsubscribeTargets,
  type SenderSectionLookup,
  type UnsubscribeConfirmOptions,
  type UnsubscribeTarget,
} from '../../../shared/unsubscribeConfirm';
import type {
  Account,
  AIProviderDescriptor,
  AppearanceSettings,
  Decision,
  MailActionExecutionResult,
  MailActionLog,
  MailboxView,
  MailThread,
  SenderSection,
  SenderSectionTarget,
  ThreadDecision,
} from '../../../shared/types';
import {
  buildFlatListItems,
  buildGroupListItems,
  buildNewestListItems,
  collapsedGroupForThread,
  isGroupExpanded,
  isReviewGroup,
  navigationThreads,
  selectableThreadIds,
  type GroupViewState,
  type GroupViewStates,
  type MailboxListItem,
} from '../lib/inboxListItems';
import {
  NO_LIST_FILTER,
  applyListFilter,
  entriesOf,
  groupAfterMove,
  groupKeyFor,
  isFiltering,
  movedMessage,
  standingChoiceForMove,
  standingOfferForMove,
  type ListFilter,
} from '../lib/inboxView';
import { findUnsubscribeTargets } from '../lib/unsubscribeTargets';
import { presentMailActionFeedback } from '../lib/presentMailAction';
import { emitToast } from '../lib/toastBus';
import { useModelStatus } from './useAgentPrep';
import { senderSectionSenderName } from './useSenderSections';
import { sortingConfig, sortingCacheMatches, type SortingSettingsSource } from '../../../shared/sortingConfig';

type ExecuteMailAction = (
  kind: MailActionLog['kind'],
  threadId?: string | null,
  draftId?: string | null,
  customAction?: (actionId: string) => Promise<unknown>,
  payloadJson?: string | null,
) => Promise<MailActionExecutionResult>;

interface UseInboxSectionsProps {
  modelAllowedAccountIds?: readonly string[];
  sortingSettings?: SortingSettingsSource;
  decisionsConfigured?: boolean;
  inboxOrder?: AppearanceSettings['inboxOrder'];
  accounts: Account[];
  activeAccount: Account | null;
  mailboxView: MailboxView;
  searchQuery: string;
  visibleThreads: MailThread[];
  searchTopCount: number;
  focusedThreadId: string | null;
  setFocusedThreadId: (id: string | null) => void;
  setSelectedThreadIds: (ids: Set<string>) => void;
  openedThread: MailThread | null;
  inboxCount: number;
  aiProviderDesc: AIProviderDescriptor | null;
  /** False when no account in scope has the model sort its mail (mail text kept local, or background sorting off): rules only. */
  modelAllowedForScope?: boolean;
  navigationOrderRef: MutableRefObject<MailThread[] | null>;
  executeMailAction: ExecuteMailAction;
  executeBatchMailAction: (kind: 'markDone', threadIds: string[]) => Promise<void>;
  undoMailActionBatch: (batchId: string) => Promise<void>;
  unsubscribeSenders: (targets: UnsubscribeTarget[], options: { archive: boolean; decisions?: ThreadDecisionMap; senderSections?: SenderSectionLookup }) => Promise<void>;
  /** The account's sender sections (stable function; `senderSectionsRevision` changes with them). */
  senderSectionsFor: (accountId: string) => readonly SenderSection[];
  senderSectionsRevision: unknown;
  alwaysSortSender: (thread: MailThread, target: SenderSectionTarget) => Promise<boolean>;
}

/** `V` options: `always` also makes the choice standing for the thread's sender. */
export interface MoveToSectionOptions {
  always?: boolean;
}

const REVIEW_KEY = INBOX_GROUP_KEY.lowPriority;
const NO_GROUPS: GroupViewStates = {};
const NO_UNCAPPED: ReadonlySet<InboxGroup> = new Set();

function scopeAccountIds(activeAccount: Account | null, accounts: Account[]): string[] {
  if (!activeAccount) return [];
  return activeAccount.id === 'unified' ? accounts.map(account => account.email).filter(Boolean) : [activeAccount.email];
}

function storedForSections(stored: StoredDecisions | undefined, hasModel: boolean, config: ReturnType<typeof sortingConfig>): StoredDecisions | undefined {
  if (!stored || (hasModel && (!stored.model || sortingCacheMatches(stored.model.model, config)))) return stored;
  return stored.user ? { user: stored.user } : undefined;
}

function closedGroupState(): GroupViewState {
  return { expanded: false, frozenKeys: null, excludedKeys: new Set() };
}

export function useInboxSections({
  modelAllowedAccountIds,
  sortingSettings, decisionsConfigured = false,
  inboxOrder = 'priority',
  accounts,
  activeAccount,
  mailboxView,
  searchQuery,
  visibleThreads,
  searchTopCount,
  focusedThreadId,
  setFocusedThreadId,
  setSelectedThreadIds,
  openedThread,
  inboxCount,
  aiProviderDesc,
  modelAllowedForScope = true,
  navigationOrderRef,
  executeMailAction,
  executeBatchMailAction,
  undoMailActionBatch,
  unsubscribeSenders,
  senderSectionsFor,
  senderSectionsRevision,
  alwaysSortSender,
}: UseInboxSectionsProps) {
  const accountIds = useMemo(() => scopeAccountIds(activeAccount, accounts), [accounts, activeAccount]);
  const accountKey = accountIds.join('\u0000');
  const [threadDecisions, setThreadDecisions] = useState<ThreadDecisionMap>({});
  const [groupSnapshot, setGroupSnapshot] = useState<{ scope: string; groups: GroupViewStates; uncapped: ReadonlySet<InboxGroup> }>(
    { scope: '', groups: NO_GROUPS, uncapped: NO_UNCAPPED });
  const [filterSnapshot, setFilterSnapshot] = useState<{ scope: string; filter: ListFilter }>({ scope: '', filter: NO_LIST_FILTER });
  const [unsubscribeReviewTargets, setUnsubscribeReviewTargets] = useState<UnsubscribeTarget[] | null>(null);
  const [unsubscribeReviewBusy, setUnsubscribeReviewBusy] = useState(false);
  const [inboxCountsByAccount, setInboxCountsByAccount] = useState<Record<string, number>>({});

  // --- Stored decisions (seam for the model slice) ---------------------------
  useEffect(() => {
    let cancelled = false;
    const ids = accountKey ? accountKey.split('\u0000') : [];
    void Promise.all(ids.map(async accountId => {
      try {
        return [accountId, indexDecisionRecords(await window.electronAPI.listThreadDecisions(accountId))] as const;
      } catch (error) {
        console.error('Failed to load thread decisions:', error);
        return [accountId, {}] as const;
      }
    })).then(entries => {
      if (cancelled) return;
      setThreadDecisions(current => {
        const next = { ...current };
        for (const [accountId, byThread] of entries) next[accountId] = byThread;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [accountKey]);

  // Model rows are written by the main process; reload that account's map.
  useEffect(() => {
    const ids = accountKey ? accountKey.split('\u0000') : [];
    if (ids.length === 0 || !window.electronAPI.onThreadDecisionsChanged) return;
    let disposed = false;
    const unsubscribe = window.electronAPI.onThreadDecisionsChanged(({ accountId }) => {
      if (!ids.includes(accountId)) return;
      window.electronAPI.listThreadDecisions(accountId)
        .then(records => {
          if (disposed) return;
          setThreadDecisions(current => ({ ...current, [accountId]: indexDecisionRecords(records) }));
        })
        .catch(error => console.error('Failed to reload thread decisions:', error));
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [accountKey]);

  // --- Rail badges: threads left per account --------------------------------
  const accountEmailsKey = accounts.map(account => account.email).filter(Boolean).join('\u0000');
  useEffect(() => {
    const ids = accountEmailsKey ? accountEmailsKey.split('\u0000') : [];
    if (ids.length === 0) {
      setInboxCountsByAccount({});
      return;
    }
    let cancelled = false;
    // Debounced: inboxCount changes with every archive in a burst.
    const timer = window.setTimeout(() => {
      window.electronAPI.countInboxThreads(ids)
        .then(counts => { if (!cancelled) setInboxCountsByAccount(counts); })
        .catch(error => console.error('Failed to count inbox threads:', error));
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accountEmailsKey, inboxCount]);
  const railInboxCounts = useMemo(() => {
    // The active account's live count wins over the (debounced) database count.
    if (!activeAccount || activeAccount.id === 'unified') return inboxCountsByAccount;
    return { ...inboxCountsByAccount, [activeAccount.email]: inboxCount };
  }, [activeAccount, inboxCount, inboxCountsByAccount]);

  // --- Sections -----------------------------------------------------------------
  // --- Sections -----------------------------------------------------------------
  // An unreachable model, an account that keeps mail text local or one with
  // background sorting off (the default) uses the no-model section set;
  // stored model rows are then ignored.
  const modelStatus = useModelStatus();
  const sortConfig = useMemo(() => sortingConfig(sortingSettings), [sortingSettings]);
  const allowedAccounts = useMemo(() => modelAllowedAccountIds
    ? new Set(modelAllowedAccountIds.map(id => id.toLowerCase())) : null, [modelAllowedAccountIds]);
  const usesDecisions = sortConfig.engine === 'openAIDecisions';
  const hasModel = (usesDecisions ? decisionsConfigured && Boolean(sortConfig.model)
    : hasDecisionModel(aiProviderDesc) && modelStatus !== 'unreachable') && modelAllowedForScope;
  /** Model sorting is on for this scope, but the model is not answering: sections fall back to rules until it does. */
  const modelSortingPaused = !usesDecisions && hasDecisionModel(aiProviderDesc) && modelStatus === 'unreachable' && modelAllowedForScope;
  /** The inbox itself: its conversations carry decisions in either order. */
  const sectioned = mailboxView === 'inbox' && !searchQuery.trim();
  const inboxGrouped = sectioned && inboxOrder !== 'newest';

  // --- Filters ------------------------------------------------------------------
  const filterScope = `${accountKey}|${mailboxView}|${searchQuery.trim()}`;
  const listFilter = filterSnapshot.scope === filterScope ? filterSnapshot.filter : NO_LIST_FILTER;
  const listFiltered = isFiltering(listFilter);
  const scope = `${filterScope}|${inboxGrouped ? 'groups' : 'flat'}|${listFilter.unread ? 'u' : ''}${listFilter.files ? 'f' : ''}`;
  const groups = groupSnapshot.scope === scope ? groupSnapshot.groups : NO_GROUPS;
  const uncapped = groupSnapshot.scope === scope ? groupSnapshot.uncapped : NO_UNCAPPED;

  // Conversations the person was on stay listed for as long as this view is
  // shown, also once they are read or the keyboard moves on. Only grows.
  const keptRef = useRef<{ scope: string; keys: Set<string> }>({ scope: '', keys: new Set() });
  if (keptRef.current.scope !== scope) keptRef.current = { scope, keys: new Set() };
  const kept = keptRef.current.keys;
  const openedKey = openedThread ? threadEntryKey(openedThread) : null;
  if (openedKey && (!listFilter.unread || openedThread?.isUnread)) kept.add(openedKey);

  const listedThreads = useMemo(
    () => applyListFilter(visibleThreads, listFilter, kept),
    // `kept` is filled before this runs for the same opened conversation.
    [visibleThreads, listFilter, kept, openedKey],
  );

  const setListFilter = useCallback((patch: Partial<ListFilter>) => {
    setFilterSnapshot(current => ({
      scope: filterScope,
      filter: { ...(current.scope === filterScope ? current.filter : NO_LIST_FILTER), ...patch },
    }));
    setSelectedThreadIds(new Set());
  }, [filterScope, setSelectedThreadIds]);

  const decisionSections = useMemo<DecisionSection[]>(() => {
    if (!sectioned) return [];
    const entries: DecisionEntry[] = listedThreads.map(thread => ({
      thread,
      decision: resolveInboxDecision(
        thread,
        { accountEmail: thread.accountId, senderSections: senderSectionsFor(thread.accountId) },
        storedForSections(threadDecisions[thread.accountId]?.[thread.id],
          hasModel && (!allowedAccounts || allowedAccounts.has(thread.accountId.toLowerCase())), sortConfig),
      ),
    }));
    return groupThreadsByDecision(entries, hasModel);
    // senderSectionsRevision: `senderSectionsFor` is stable, the sections it returns are not.
  }, [hasModel, sectioned, threadDecisions, listedThreads, sortConfig, allowedAccounts, senderSectionsFor, senderSectionsRevision]);

  const inboxGroupSections = useMemo<InboxGroupSection[]>(() => groupIntoInbox(decisionSections), [decisionSections]);

  const decisionByThreadKey = useMemo(() => {
    const map = new Map<string, ThreadDecision>();
    for (const section of decisionSections) {
      for (const entry of section.entries) map.set(threadEntryKey(entry.thread), entry.decision);
    }
    return map;
  }, [decisionSections]);

  const groupByThreadKey = useMemo(() => {
    const map = new Map<string, InboxGroup>();
    for (const section of inboxGroupSections) {
      for (const entry of section.entries) map.set(threadEntryKey(entry.thread), section.group);
    }
    return map;
  }, [inboxGroupSections]);

  const focusedKey = useMemo(() => {
    if (!inboxGrouped || !focusedThreadId) return null;
    const thread = listedThreads.find(candidate => candidate.id === focusedThreadId);
    return thread ? threadEntryKey(thread) : null;
  }, [focusedThreadId, inboxGrouped, listedThreads]);

  const mailboxListItems = useMemo<MailboxListItem[]>(() => {
    if (!sectioned) return buildFlatListItems(listedThreads, listFiltered ? 0 : searchTopCount);
    if (!inboxGrouped) return buildNewestListItems(decisionSections);
    if (focusedKey) kept.add(focusedKey);
    const items = buildGroupListItems(inboxGroupSections, groups, { uncapped, noCaps: listFiltered, pinned: kept });
    // An unread row shown beyond the cap stays after it is read.
    for (const item of items) {
      if (item.kind === 'thread' && item.section === INBOX_GROUP_KEY.people && item.thread.isUnread) kept.add(item.key);
    }
    return items;
  }, [decisionSections, focusedKey, groups, inboxGroupSections, inboxGrouped, kept, listFiltered, listedThreads, searchTopCount, sectioned, uncapped]);

  const listNavigationThreads = useMemo(
    () => (sectioned ? navigationThreads(mailboxListItems) : listedThreads),
    [mailboxListItems, sectioned, listedThreads],
  );
  // Read synchronously by executeMailAction ("next thread" after archive).
  navigationOrderRef.current = listNavigationThreads;

  /** `⌘A` selects the rows the list shows, never the ones hidden in a collapsed group or behind "Show more". */
  const selectAllThreads = useCallback(() => {
    setSelectedThreadIds(new Set(selectableThreadIds(mailboxListItems)));
  }, [mailboxListItems, setSelectedThreadIds]);

  // Sections choose the initial focus in visual order, not chronological
  // order. A hidden thread is represented by its collapsed group row.
  useEffect(() => {
    if ((!sectioned && !listFiltered) || openedThread || listNavigationThreads.length === 0) return;
    if (focusedThreadId && listNavigationThreads.some(thread => thread.id === focusedThreadId)) return;
    const group = collapsedGroupForThread(mailboxListItems, focusedThreadId);
    setFocusedThreadId(group?.entries[0]?.thread.id || listNavigationThreads[0].id);
  }, [focusedThreadId, listFiltered, listNavigationThreads, mailboxListItems, openedThread, sectioned, setFocusedThreadId]);

  const sectionOfThread = useCallback((thread: MailThread | null | undefined): Decision | null => {
    if (!thread) return null;
    return decisionByThreadKey.get(threadEntryKey(thread))?.decision || null;
  }, [decisionByThreadKey]);

  const decisionOfThread = useCallback((thread: MailThread | null | undefined): ThreadDecision | null => (
    thread ? decisionByThreadKey.get(threadEntryKey(thread)) || null : null
  ), [decisionByThreadKey]);

  const focusedThread = useMemo(
    () => (focusedThreadId ? listNavigationThreads.find(thread => thread.id === focusedThreadId) || null : null),
    [focusedThreadId, listNavigationThreads],
  );
  const focusedCollapsedGroup = useMemo(() => {
    if (!inboxGrouped || openedThread) return null;
    return collapsedGroupForThread(mailboxListItems, focusedThreadId)?.decision || null;
  }, [focusedThreadId, inboxGrouped, mailboxListItems, openedThread]);
  /** `INBOX_GROUP_KEY` of the group the keyboard acts on: the open thread's, else the focused row's. */
  const keyboardThread = openedThread || focusedThread;
  const focusedGroup = inboxGrouped && keyboardThread ? groupByThreadKey.get(threadEntryKey(keyboardThread)) : undefined;
  const focusedSection: Decision | null = focusedGroup ? INBOX_GROUP_KEY[focusedGroup] : null;

  // --- Group state ----------------------------------------------------------------
  const updateView = useCallback((updater: (current: { groups: GroupViewStates; uncapped: ReadonlySet<InboxGroup> }) => { groups: GroupViewStates; uncapped: ReadonlySet<InboxGroup> }) => {
    setGroupSnapshot(current => {
      const base = current.scope === scope ? current : { groups: NO_GROUPS, uncapped: NO_UNCAPPED };
      const next = updater(base);
      return next === base && current.scope === scope ? current : { scope, groups: next.groups, uncapped: next.uncapped };
    });
  }, [scope]);

  const reviewEntries = useMemo(
    () => inboxGroupSections.find(section => section.group === 'lowPriority')?.entries || [],
    [inboxGroupSections],
  );
  const reviewOpen = inboxGrouped && Boolean(groups[REVIEW_KEY]?.expanded);

  /** Opens or closes the group `decision` stands for. Opening Low priority freezes the rows under review. */
  const toggleSectionGroup = useCallback((decision: Decision, expand?: boolean) => {
    if (!inboxGrouped) return;
    const group = groupOfKey(decision);
    const key = groupKeyFor(decision);
    updateView(current => {
      const isExpanded = isGroupExpanded(group, current.groups);
      const nextExpanded = expand ?? !isExpanded;
      if (nextExpanded === isExpanded) return current;
      const state: GroupViewState = {
        expanded: nextExpanded,
        frozenKeys: nextExpanded && isReviewGroup(group) ? new Set(reviewEntries.map(entry => threadEntryKey(entry.thread))) : null,
        excludedKeys: new Set<string>(),
      };
      return { ...current, groups: { ...current.groups, [key]: state } };
    });
  }, [inboxGrouped, reviewEntries, updateView]);

  const setGroupUncapped = useCallback((group: InboxGroup, lifted: boolean) => {
    updateView(current => {
      const next = new Set(current.uncapped);
      if (lifted) next.add(group);
      else next.delete(group);
      return { ...current, uncapped: next };
    });
  }, [updateView]);

  // An open group whose reviewed rows have all left (archived elsewhere, re-sorted)
  // is empty or holds only later arrivals. Close it: its action would archive nothing.
  useEffect(() => {
    if (reviewOpen && (reviewEntries.length === 0 || frozenBatchIsGone(reviewEntries, groups[REVIEW_KEY]?.frozenKeys))) toggleSectionGroup(REVIEW_KEY, false);
  }, [groups, reviewEntries, reviewOpen, toggleSectionGroup]);

  const setGroupRowChecked = useCallback((decision: Decision, thread: MailThread, checked: boolean) => {
    const groupKey = groupKeyFor(decision);
    updateView(current => {
      const state = current.groups[groupKey] || closedGroupState();
      const excludedKeys = new Set(state.excludedKeys);
      const key = threadEntryKey(thread);
      if (checked) excludedKeys.delete(key);
      else excludedKeys.add(key);
      return { ...current, groups: { ...current.groups, [groupKey]: { ...state, excludedKeys } } };
    });
  }, [updateView]);

  const reviewInput = useCallback((decision: 'clear' | 'unsubscribe') => {
    const state = reviewOpen ? groups[REVIEW_KEY] : undefined;
    return {
      entries: entriesOf(decisionSections, decision),
      frozenKeys: state?.frozenKeys || null,
      excludedKeys: state?.excludedKeys,
    };
  }, [decisionSections, groups, reviewOpen]);

  /** The rows `⇧E` would archive right now (frozen, checked, never protected). */
  const clearBatchThreads = useMemo(() => planClearBatch(reviewInput('clear')), [reviewInput]);
  const unsubscribeBatchEntries = useMemo(() => selectUnsubscribeBatch(reviewInput('unsubscribe')), [reviewInput]);

  /** `⇧E` on Low priority: open the group first; once open, archive its checked rows as one batch. */
  const runClearGroupAction = useCallback(async () => {
    if (!sectioned) {
      emitToast({ type: 'info', message: 'Group actions work in the inbox.' });
      return;
    }
    if (!inboxGrouped) {
      emitToast({ type: 'info', message: 'Order the inbox by priority to review and archive Low priority mail.' });
      return;
    }
    const input = reviewInput('clear');
    if (input.entries.length === 0) {
      emitToast({ type: 'info', message: 'Nothing in Low priority to archive together.' });
      return;
    }
    if (!reviewOpen || !input.frozenKeys) {
      // The keyboard moves into the group, so the next `⇧E` confirms.
      if (!openedThread) setFocusedThreadId(input.entries[0].thread.id);
      toggleSectionGroup(REVIEW_KEY, true);
      return;
    }
    const threads = planClearBatch(input);
    if (threads.length === 0) {
      emitToast({ type: 'info', message: 'No checked conversations to archive.' });
      return;
    }
    toggleSectionGroup(REVIEW_KEY, false);
    await executeBatchMailAction('markDone', threads.map(thread => thread.id));
  }, [executeBatchMailAction, inboxGrouped, openedThread, reviewInput, reviewOpen, sectioned, setFocusedThreadId, toggleSectionGroup]);

  /** Snoozes several conversations as one undoable batch. */
  const snoozeBatch = useCallback(async (plan: Array<{ thread: MailThread; at: Date }>) => {
    const batchId = crypto.randomUUID();
    const results = await Promise.all(plan.map(item => executeMailAction(
      'setReminder',
      item.thread.id,
      null,
      undefined,
      JSON.stringify({ accountId: item.thread.accountId, reminderAt: item.at.toISOString(), batchId, silent: true }),
    )));
    const aggregated = aggregateMailActionResults(results);
    presentMailActionFeedback({
      result: aggregated,
      kind: 'setReminder',
      count: results.length,
      succeeded: aggregated.succeeded,
      failed: aggregated.failed,
    }, {
      onUndo: () => {
        void undoMailActionBatch(batchId).catch(error => {
          console.error('Failed to undo Later batch:', error);
          emitToast({ type: 'error', message: 'Could not undo.' });
        });
      },
      onRetry: () => { void snoozeBatch(plan); },
    });
  }, [executeMailAction, undoMailActionBatch]);

  const snoozeThreads = useCallback((threads: MailThread[], at: Date) => snoozeBatch(threads.map(thread => ({ thread, at }))), [snoozeBatch]);


  /** Conversations `⇧H` would snooze, each until its suggested time. */
  const laterBatchEntries = useMemo(
    () => selectGroupBatch({ entries: entriesOf(decisionSections, 'later'), frozenKeys: null }),
    [decisionSections],
  );

  /** `⇧H`: snooze every conversation that can wait until its suggested time. */
  const remindLaterGroup = useCallback(async () => {
    const plan = planLaterBatch({ entries: laterBatchEntries, frozenKeys: null });
    if (plan.length === 0) {
      emitToast({ type: 'info', message: 'Nothing here is suggested for snoozing.' });
      return;
    }
    await snoozeBatch(plan);
  }, [laterBatchEntries, snoozeBatch]);

  const openUnsubscribeReview = useCallback(async (threads: MailThread[]) => {
    setUnsubscribeReviewBusy(true);
    try {
      const targets = await findUnsubscribeTargets(threads, (accountId, threadId) => window.electronAPI.listMessagesForThread(accountId, threadId));
      if (targets.length === 0) {
        emitToast({ type: 'warning', message: threads.length === 1
          ? 'No usable unsubscribe method found for this sender.'
          : 'No usable unsubscribe method found for these senders.' });
        return;
      }
      setUnsubscribeReviewTargets(targets);
    } catch (error) {
      console.error('Unsubscribe review failed:', error);
      emitToast({ type: 'error', message: 'Could not prepare the unsubscribe review.' });
    } finally {
      setUnsubscribeReviewBusy(false);
    }
  }, []);

  /** `Unsubscribe` on Low priority: resolve each sender's method, then confirm in the sheet. */
  const reviewUnsubscribeGroup = useCallback(async () => {
    if (unsubscribeBatchEntries.length === 0) {
      emitToast({ type: 'info', message: 'No senders to unsubscribe from.' });
      return;
    }
    await openUnsubscribeReview(unsubscribeBatchEntries.map(entry => entry.thread));
  }, [openUnsubscribeReview, unsubscribeBatchEntries]);

  /** Asks before unsubscribing from the sender of one conversation. */
  const reviewUnsubscribeThread = useCallback((thread: MailThread) => openUnsubscribeReview([thread]), [openUnsubscribeReview]);

  const confirmUnsubscribeReview = useCallback(async (options: UnsubscribeConfirmOptions) => {
    if (!unsubscribeReviewTargets) return;
    const targets = confirmedUnsubscribeTargets(unsubscribeReviewTargets, options);
    if (targets.length === 0) return;
    setUnsubscribeReviewBusy(true);
    try {
      await unsubscribeSenders(targets, { archive: options.archive, decisions: threadDecisions, senderSections: senderSectionsFor });
      setUnsubscribeReviewTargets(null);
    } finally {
      setUnsubscribeReviewBusy(false);
    }
  }, [senderSectionsFor, threadDecisions, unsubscribeReviewTargets, unsubscribeSenders]);

  const cancelUnsubscribeReview = useCallback(() => setUnsubscribeReviewTargets(null), []);

  // --- Corrections (V) ----------------------------------------------------------------
  const threadDecisionsRef = useRef(threadDecisions);
  threadDecisionsRef.current = threadDecisions;

  /**
   * Stores a user correction (`source: 'user'`); the thread moves immediately.
   * With `always`, the choice also becomes the sender's section. A plain move
   * that disagrees with how the rules see the sender offers that in a toast.
   */
  const moveThreadToSection = useCallback(async (thread: MailThread, decision: Decision, options: MoveToSectionOptions = {}) => {
    const record = buildUserCorrection(thread, decision);
    const previous = threadDecisionsRef.current[thread.accountId]?.[thread.id];
    const apply = (stored: typeof previous) => setThreadDecisions(current => {
      const byThread = { ...(current[thread.accountId] || {}) };
      if (stored) byThread[thread.id] = stored;
      else delete byThread[thread.id];
      return { ...current, [thread.accountId]: byThread };
    });
    apply({ ...previous, user: record });
    try {
      await window.electronAPI.saveThreadDecision(record);
    } catch (error) {
      console.error('Failed to save section correction:', error);
      apply(previous);
      emitToast({ type: 'error', message: 'Could not move the conversation.' });
      return;
    }
    const accountEmail = thread.accountId;
    const sections = senderSectionsFor(accountEmail);
    const group = groupAfterMove(thread, decision, sections);
    keptRef.current.keys.add(threadEntryKey(thread));
    // Show where it went. Low priority stays closed: opening it starts a review.
    if (!isReviewGroup(group)) toggleSectionGroup(INBOX_GROUP_KEY[group], true);

    if (options.always) {
      const target = standingChoiceForMove(thread, decision, group);
      if (target) {
        await alwaysSortSender(thread, target);
        return;
      }
      // Said plainly: the conversation moved, the standing choice was not made.
      const availability = senderSectionAvailability(thread, accountEmail);
      emitToast({
        type: 'info',
        message: availability === 'fixed'
          ? 'Moved this conversation only. Invitations and security notices are never sorted by sender.'
          : availability === 'noSender'
            ? 'Moved this conversation only. Its last message is yours, so there is no sender to remember.'
            : `Moved this conversation only. A sender cannot always go to ${INBOX_GROUP_LABELS[group]}.`,
      });
      return;
    }
    const offer = standingOfferForMove(thread, decision, group, sections);
    if (offer) {
      emitToast({
        type: 'success',
        message: movedMessage(group),
        actionLabel: `Always for ${senderSectionSenderName(thread)}`,
        duration: 8000,
        onAction: () => { void alwaysSortSender(thread, offer); },
      });
      return;
    }
    emitToast({
      type: 'success',
      message: movedMessage(group),
      actionLabel: 'Undo',
      duration: 8000,
      onAction: () => {
        const moved = threadDecisionsRef.current[accountEmail]?.[thread.id];
        apply(previous);
        const restore = previous?.user
          ? window.electronAPI.saveThreadDecision(previous.user)
          : window.electronAPI.deleteThreadDecision(accountEmail, thread.id);
        restore.catch(error => {
          console.error('Failed to undo the move:', error);
          apply(moved);
          emitToast({ type: 'error', message: 'Could not undo.' });
        });
      },
    });
  }, [alwaysSortSender, senderSectionsFor, toggleSectionGroup]);

  return {
    threadDecisions,
    hasModel,
    modelSortingPaused,
    sectioned,
    inboxGrouped,
    decisionSections,
    inboxGroupSections,
    listFilter,
    listFiltered,
    setListFilter,
    listedThreads,
    mailboxListItems,
    listNavigationThreads,
    selectAllThreads,
    groupViewStates: groups,
    focusedSection,
    focusedCollapsedGroup,
    clearBatchThreads,
    laterBatchEntries,
    unsubscribeBatchEntries,
    sectionOfThread,
    decisionOfThread,
    snoozeThreads,
    toggleSectionGroup,
    setGroupUncapped,
    setGroupRowChecked,
    runClearGroupAction,
    remindLaterGroup,
    reviewUnsubscribeGroup,
    reviewUnsubscribeThread,
    unsubscribeReviewTargets,
    unsubscribeReviewBusy,
    confirmUnsubscribeReview,
    cancelUnsubscribeReview,
    moveThreadToSection,
    inboxCountsByAccount: railInboxCounts,
  };
}

export type InboxSectionsState = ReturnType<typeof useInboxSections>;
