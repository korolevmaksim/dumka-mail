import { mailboxFocusAfterListUpdate } from '../lib/mailboxFocus';
import { mailboxListStatus as resolveMailboxListStatus } from '../lib/mailboxListStatus';
import { startTransition, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Account, GmailSignatureSyncResult, MailThread, MailMessage, MailActionLog, MailActionExecutionResult, AppSettings, TabCategory, MailboxView, ThreadAgentInsights, MailLabelDefinition, FollowUpRadarResult, FollowUpRadarItem, MailboxDelta, NavigationActivity } from '../../../shared/types';
import { SplitInboxKind } from '../../../shared/classifier';
import { buildFtsMatchQuery, parseSearchQuery, searchTextQuery } from '../../../shared/search';
import { fuseSearchMatches, orderSearchResults, type RankedSourceList } from '../../../shared/searchRanking';
import { categorize } from '../../../shared/categoryEngine';
import { applyInboxSplitToggles } from '../../../shared/inboxSplits';
import { reverseMailActionKind } from '../../../shared/mailActions';
import {
  aggregateMailActionResults,
  isUndoableMailActionLog,
  mailActionBatchId,
  mailActionPayloadFields,
} from '../../../shared/mailActionFeedback';
import { describeReminder } from '../../../shared/reminders';
import { emptyMailboxCounts } from '../../../shared/mailboxNavigation';
import { isThreadInMailbox, waitingThreadKey, type WaitingMailboxOptions } from '../../../shared/mailboxView';
import { emitToast } from '../lib/toastBus';
import { presentMailActionFeedback, undoPayloadJson } from '../lib/presentMailAction';
import { cancelPendingMailAction } from '../lib/cancelPendingMailAction';
import { useMailSync } from './useMailSync';
import type { ThreadHeaderMessagesStatus } from '../lib/threadHeader';
import {
  collectFtsMatchLists,
  collectSemanticOutcomes,
  flattenMatchLists,
  SEMANTIC_SEARCH_SETTLE_DELAY_MS,
  shouldRunSemanticSearch,
  waitUnlessCancelled,
} from './mailSearchHelpers';
import { filterVisibleThreadsCooperatively } from './mailThreadFilter';
import { IDLE_SEARCH_STATE, type MailSearchState } from './mailSearchStatus';
import {
  buildMailboxIndexCooperatively,
  categoryFromMailboxIndex,
  applyDeltaToMailboxIndex,
  replaceThreadInMailboxIndex,
  threadsForMailboxIndex,
  type MailboxIndex,
} from './mailboxIndex';
import { applyDeltaToThreads, readerMessagesAfterSync } from './mailboxDelta';
import { LOCAL_SAVE_FAILED_MESSAGE, failedMailActionResult } from '../../../shared/mailActionErrors';
import { runJournaledMailAction } from '../lib/mailActionJournal';
import { batchScope, type BatchTarget } from '../lib/batchTargets';
import {
  isArchivableAfterUnsubscribe,
  planArchiveAfterUnsubscribe,
  unsubscribeOutcomeFeedback,
  type SenderSectionLookup,
  type UnsubscribeTarget,
} from '../../../shared/unsubscribeConfirm';
import type { ThreadDecisionMap } from '../../../shared/inboxSections';

type BatchMailActionKind = 'markRead' | 'markUnread' | 'markDone' | 'moveToTrash' | 'restoreFromTrash' | 'reportSpam' | 'restoreFromSpam';

export interface SpeedProof {
  cacheReadyMs?: number;
  syncReadyMs?: number;
  searchMs?: number;
  aiMs?: number;
  detailCacheCoverage: string;
}

const SENT_SYNC_MIN_INTERVAL_MS = 60_000;
const SEARCH_COMPLETE_VISIBLE_MS = 1_200;
const DEFAULT_FOLLOW_UP_SCAN_LIMIT = 150;

interface UseMailStateProps {
  tabCategories: TabCategory[];
  categorySettings: AppSettings['inbox']['categories'];
  inboxSettings: AppSettings['inbox'];
  privacySettings: AppSettings['privacy'];
  labelDefinitions: MailLabelDefinition[];
  mutedLabelIdsByAccount: Readonly<Record<string, readonly string[]>>;
  applyGmailSignatureSyncResult: (result: GmailSignatureSyncResult) => Promise<void>;
  prepareNotificationThreadNavigation: () => void;
}

// The filters and message hits must travel with the rows through React's
// transition. The text field and account picker can already be one step ahead.
export interface VisibleMailResult {
  threads: MailThread[];
  matchLists: RankedSourceList[];
  query: string;
  mailboxView: MailboxView;
  scopeKey: string | null;
}

function mailboxResult(threads: MailThread[], mailboxView: MailboxView, scopeKey: string | null): VisibleMailResult {
  return { threads, mailboxView, scopeKey, query: '', matchLists: [] };
}

interface CachedMailboxSnapshot {
  accountIds: string[];
  threads: MailThread[];
  index: MailboxIndex;
  indexConfigKey: string;
}

const IDLE_NAVIGATION_ACTIVITY: NavigationActivity = {
  phase: 'idle',
  label: '',
  scopeKey: null,
  startedAt: null,
};

function accountScopeKey(account: Account | null, accounts: Account[]): string | null {
  if (!account) return null;
  if (account.id !== 'unified') return account.email;
  return `unified:${accounts.map(item => item.email).filter(Boolean).sort().join('|')}`;
}

function accountIdsForScope(account: Account | null, accounts: Account[]): string[] {
  if (!account) return [];
  return account.id === 'unified'
    ? accounts.map(item => item.email).filter(Boolean)
    : [account.email];
}

function shouldRefreshInlineCidMetadata(messages: MailMessage[]): boolean {
  return messages.some(message => {
    const html = message.bodyHtml || '';
    if (!/cid:/i.test(html)) return false;

    const imageAttachments = message.attachments.filter(att => att.mimeType.toLowerCase().startsWith('image/'));
    if (imageAttachments.length === 0) return true;

    return imageAttachments.some(att => !att.contentId || (!att.attachmentId && !att.base64Data));
  });
}

function threadStateKey(thread: Pick<MailThread, 'accountId' | 'id'> | null): string | null {
  return thread ? `${thread.accountId}:${thread.id}` : null;
}

function followUpRadarItemMatches(a: FollowUpRadarItem, b: FollowUpRadarItem): boolean {
  return a.accountId === b.accountId && a.threadId === b.threadId && a.sentMessageId === b.sentMessageId;
}

function removeFollowUpRadarItem(result: FollowUpRadarResult | null, item: FollowUpRadarItem): FollowUpRadarResult | null {
  if (!result) return result;
  const items = result.items.filter(candidate => !followUpRadarItemMatches(candidate, item));
  if (items.length === result.items.length) return result;
  return {
    ...result,
    candidateCount: Math.max(0, result.candidateCount - (result.items.length - items.length)),
    items,
  };
}

export function useMailState({
  tabCategories,
  categorySettings,
  inboxSettings,
  privacySettings,
  labelDefinitions,
  mutedLabelIdsByAccount,
  applyGmailSignatureSyncResult,
  prepareNotificationThreadNavigation,
}: UseMailStateProps) {
  const [activeSplit, setActiveSplitState] = useState<SplitInboxKind>('important');
  const [splitCounts, setSplitCounts] = useState<Record<string, number>>({});
  const [splitUnreadCounts, setSplitUnreadCounts] = useState<Record<string, number>>({});
  const [mailboxView, setMailboxViewState] = useState<MailboxView>('inbox');
  const [mailboxCounts, setMailboxCounts] = useState<Record<MailboxView, number>>(emptyMailboxCounts);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeAccount, setActiveAccountState] = useState<Account | null>(null);
  
  const [threads, setThreads] = useState<MailThread[]>([]);
  const [mailboxIndex, setMailboxIndex] = useState<MailboxIndex | null>(null);
  const [loadedThreadScopeKey, setLoadedThreadScopeKey] = useState<string | null>(null);
  /** The scope that has never been read and whose last read failed. */
  const [failedThreadScopeKey, setFailedThreadScopeKey] = useState<string | null>(null);
  const loadedThreadScopeKeyRef = useRef<string | null>(loadedThreadScopeKey);
  loadedThreadScopeKeyRef.current = loadedThreadScopeKey;
  const [navigationActivity, setNavigationActivity] = useState<NavigationActivity>(IDLE_NAVIGATION_ACTIVITY);
  const [published, setPublished] = useState(() => mailboxResult([], 'inbox', null));
  const visibleThreads = published.threads;
  const [focusedThreadId, setFocusedThreadId] = useState<string | null>(null);
  const [openedThread, setOpenedThread] = useState<MailThread | null>(null);
  const [openedThreadMessages, setOpenedThreadMessagesState] = useState<MailMessage[]>([]);
  const [openedThreadMessagesKey, setOpenedThreadMessagesKey] = useState<string | null>(null);
  const [openedThreadMessagesStatus, setOpenedThreadMessagesStatus] = useState<ThreadHeaderMessagesStatus>('idle');
  // What the reader shows right now, for callbacks that outlive a render.
  const openedThreadMessagesRef = useRef<{ key: string | null; messages: MailMessage[] }>({ key: null, messages: [] });
  openedThreadMessagesRef.current = {
    key: openedThreadMessagesStatus === 'ready' ? openedThreadMessagesKey : null,
    messages: openedThreadMessages,
  };
  const [threadAgentInsights, setThreadAgentInsights] = useState<ThreadAgentInsights | null>(null);
  const [agentInsightsLoading, setAgentInsightsLoading] = useState(false);
  const openedThreadKeyRef = useRef<string | null>(null);
  const mailboxSnapshotCacheRef = useRef<Map<string, CachedMailboxSnapshot>>(new Map());
  const mailboxLoadGenerationRef = useRef(0);
  const threadsRef = useRef<MailThread[]>(threads);
  const mailboxIndexRef = useRef<MailboxIndex | null>(mailboxIndex);
  threadsRef.current = threads;
  mailboxIndexRef.current = mailboxIndex;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchCoverage] = useState<string>('Local Cache');
  const [searchStatus, setSearchStatusState] = useState<MailSearchState>(IDLE_SEARCH_STATE);
  const searchStatusResetRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const [searchTopCount, setSearchTopCount] = useState(0);
  const [semanticMatchThreadIds, setSemanticMatchThreadIds] = useState<Set<string>>(new Set());
  
  const [actionLog, setActionLog] = useState<MailActionLog[]>([]);
  const [followUpRadar, setFollowUpRadar] = useState<FollowUpRadarResult | null>(null);
  const [followUpRadarLoading, setFollowUpRadarLoading] = useState(false);
  const [followUpRadarError, setFollowUpRadarError] = useState<string | null>(null);
  
  const [speedProof, setSpeedProof] = useState<SpeedProof>({
    detailCacheCoverage: '0% detail · 0% bodies'
  });

  const [selectedThreadIds, setSelectedThreadIds] = useState<Set<string>>(new Set());
  // Display order of the mailbox list (decision sections reorder the inbox);
  // "next thread" after archive/trash follows it. Set by the store each render.
  const navigationOrderRef = useRef<MailThread[] | null>(null);
  const actionLogRef = useRef<MailActionLog[]>([]);
  const waitingThreadsRef = useRef<MailThread[]>([]);
  const mailboxViewRef = useRef<MailboxView>(mailboxView);
  mailboxViewRef.current = mailboxView;
  const sentSyncAtRef = useRef<Map<string, number>>(new Map());
  const activeScopeKey = accountScopeKey(activeAccount, accounts);
  const visibleMailResult = published.scopeKey === activeScopeKey && loadedThreadScopeKey === activeScopeKey
    && published.mailboxView === mailboxView && published.query === searchQuery.trim() ? published : null;
  const mailboxIndexConfigKey = JSON.stringify({
    categorySettings,
    tabCategories,
    mutedLabelIdsByAccount,
    showPurchasesSplit: inboxSettings.showPurchasesSplit,
    showLinkedInSplit: inboxSettings.showLinkedInSplit,
    showAutomationSplit: inboxSettings.showAutomationSplit,
  });
  const activeScopeKeyRef = useRef<string | null>(activeScopeKey);
  activeScopeKeyRef.current = activeScopeKey;

  const updateSearchState = useCallback((state: MailSearchState) => {
    if (searchStatusResetRef.current !== null) {
      globalThis.clearTimeout(searchStatusResetRef.current);
      searchStatusResetRef.current = null;
    }

    setSearchStatusState(state);
    // Auto-hide the Done chip only once the semantic pass has settled.
    if (state.phase === 'complete' && state.semantic !== 'pending') {
      searchStatusResetRef.current = globalThis.setTimeout(() => {
        setSearchStatusState(current =>
          current.phase === 'complete' ? { ...current, phase: 'idle' } : current);
        searchStatusResetRef.current = null;
      }, SEARCH_COMPLETE_VISIBLE_MS);
    }
  }, []);

  useEffect(() => () => {
    if (searchStatusResetRef.current !== null) {
      globalThis.clearTimeout(searchStatusResetRef.current);
    }
  }, []);

  const resetOpenedThreadMessages = () => {
    setOpenedThreadMessagesState([]);
    setOpenedThreadMessagesKey(null);
    setOpenedThreadMessagesStatus('idle');
    setThreadAgentInsights(null);
    setAgentInsightsLoading(false);
    setNavigationActivity(current => (
      current.phase === 'loadingThread' || current.phase === 'renderingMessages'
        ? IDLE_NAVIGATION_ACTIVITY
        : current
    ));
  };

  const startOpenedThreadMessagesLoad = (key: string) => {
    setOpenedThreadMessagesState([]);
    setOpenedThreadMessagesKey(key);
    setOpenedThreadMessagesStatus('loading');
    setNavigationActivity({
      phase: 'loadingThread',
      label: 'Loading conversation…',
      scopeKey: key,
      startedAt: performance.now(),
    });
  };

  const acceptOpenedThreadMessages = (key: string, messages: MailMessage[]) => {
    setOpenedThreadMessagesState(messages);
    setOpenedThreadMessagesKey(key);
    setOpenedThreadMessagesStatus('ready');
    setNavigationActivity(current => (
      current.scopeKey === key ? IDLE_NAVIGATION_ACTIVITY : current
    ));
  };

  const rejectOpenedThreadMessages = (key: string, error: unknown) => {
    console.error('Failed to load conversation:', error);
    if (openedThreadKeyRef.current !== key) return;
    setOpenedThreadMessagesState([]);
    setOpenedThreadMessagesKey(key);
    setOpenedThreadMessagesStatus('ready');
    setThreadAgentInsights(null);
    setAgentInsightsLoading(false);
    setNavigationActivity(current => current.scopeKey === key ? IDLE_NAVIGATION_ACTIVITY : current);
    emitToast({ type: 'error', message: 'Conversation details could not be loaded.' });
  };

  const setOpenedThreadMessages = (messages: MailMessage[]) => {
    const currentKey = openedThreadKeyRef.current;
    setOpenedThreadMessagesState(messages);
    setOpenedThreadMessagesKey(currentKey);
    setOpenedThreadMessagesStatus(currentKey ? 'ready' : 'idle');
  };

  const refreshThreadAgentInsights = useCallback(async (threadArg?: MailThread | null) => {
    const thread = threadArg === undefined ? openedThread : threadArg;
    if (!thread) {
      setThreadAgentInsights(null);
      setAgentInsightsLoading(false);
      return;
    }

    const key = threadStateKey(thread);
    setAgentInsightsLoading(true);
    try {
      const insights = await window.electronAPI.getThreadAgentInsights(thread.accountId, thread.id);
      if (openedThreadKeyRef.current === key) {
        setThreadAgentInsights(insights);
      }
    } catch (err) {
      console.error('Failed to load agent insights:', err);
      if (openedThreadKeyRef.current === key) {
        setThreadAgentInsights(null);
      }
    } finally {
      if (openedThreadKeyRef.current === key) {
        setAgentInsightsLoading(false);
      }
    }
  }, [openedThread]);



  useEffect(() => {
    openedThreadKeyRef.current = threadStateKey(openedThread);
  }, [openedThread]);

  useEffect(() => {
    setOpenedThread(current => {
      if (!current) return current;
      const latestThread = threads.find(t => t.id === current.id && t.accountId === current.accountId);
      return latestThread || current;
    });
  }, [threads]);

  const setActiveSplit = (split: SplitInboxKind) => {
    setMailboxViewState('inbox');
    setActiveSplitState(split);
    if (mailboxIndex && !searchQuery.trim()) {
      setPublished(mailboxResult(threadsForMailboxIndex(mailboxIndex, 'inbox', null), 'inbox', activeScopeKey));
      setNavigationActivity(IDLE_NAVIGATION_ACTIVITY);
    }
    setOpenedThread(null);
    resetOpenedThreadMessages();
    setFocusedThreadId(null);
    setSelectedThreadIds(new Set());
  };

  const setMailboxView = useCallback((view: MailboxView) => {
    setMailboxViewState(view);
    if (mailboxIndex && !searchQuery.trim()) {
      const rows = view === 'waiting' ? waitingThreadsRef.current : threadsForMailboxIndex(mailboxIndex, view, null);
      setPublished(mailboxResult(rows, view, activeScopeKey));
      setNavigationActivity(IDLE_NAVIGATION_ACTIVITY);
    }
    setOpenedThread(null);
    resetOpenedThreadMessages();
    setFocusedThreadId(null);
    setSelectedThreadIds(new Set());
  }, [mailboxIndex, searchQuery, activeScopeKey]);


  const getThreadCategory = useCallback((t: MailThread): string => (
    categorize(t, applyInboxSplitToggles(categorySettings.builtIn, inboxSettings), categorySettings.custom, 'other')
  ), [categorySettings, inboxSettings]);

  const patchThread = useCallback((
    accountId: string,
    threadId: string,
    patch: (thread: MailThread) => MailThread,
  ) => {
    const previousThreads = threadsRef.current;
    const threadIndex = previousThreads.findIndex(thread => thread.accountId === accountId && thread.id === threadId);
    if (threadIndex < 0) return;
    const previousThread = previousThreads[threadIndex];
    const nextThread = patch(previousThread);
    const nextThreads = previousThreads.slice();
    nextThreads[threadIndex] = nextThread;

    let nextIndex = mailboxIndexRef.current;
    if (nextIndex) {
      nextIndex = replaceThreadInMailboxIndex({
        index: nextIndex,
        previousThread,
        nextThread,
        tabCategories,
        mutedLabelIdsByAccount,
        getThreadCategory,
      });
    }

    threadsRef.current = nextThreads;
    mailboxIndexRef.current = nextIndex;
    setThreads(nextThreads);
    setMailboxIndex(nextIndex);
    if (nextIndex) {
      setSplitCounts(nextIndex.splitCounts);
      setSplitUnreadCounts(nextIndex.splitUnreadCounts);
      setMailboxCounts(nextIndex.mailboxCounts);
      const scopeKey = activeScopeKeyRef.current;
      if (scopeKey) {
        mailboxSnapshotCacheRef.current.set(scopeKey, {
          accountIds: accountIdsForScope(activeAccount, accounts),
          threads: nextThreads,
          index: nextIndex,
          indexConfigKey: mailboxIndexConfigKey,
        });
      }
    }
  }, [
    accounts,
    activeAccount,
    getThreadCategory,
    mailboxIndexConfigKey,
    mutedLabelIdsByAccount,
    tabCategories,
  ]);

  // Load accounts initially
  const loadAccounts = useCallback(async () => {
    const accList = await window.electronAPI.listAccounts();
    setAccounts(accList);
    if (accList.length > 0 && !activeAccount) {
      setActiveAccountState(accList[0]);
    }
  }, [activeAccount]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  // `view`: the mailbox the caller switches to in the same update (defaults to the one on screen).
  const setActiveAccount = useCallback((account: Account | null, view: MailboxView = mailboxViewRef.current) => {
    const nextScopeKey = accountScopeKey(account, accounts);
    const cachedCandidate = nextScopeKey ? mailboxSnapshotCacheRef.current.get(nextScopeKey) : null;
    const cached = cachedCandidate?.indexConfigKey === mailboxIndexConfigKey ? cachedCandidate : null;
    setActiveAccountState(account);
    // Choosing the scope that is already on screen before it has a snapshot
    // (its read is running, failed, or its index is being built) starts no new
    // read: the same account object reruns no effect. Its load state must then
    // stay as it is, or the list would wait for ever for a read nobody started.
    const keepLoadState = !cached && Boolean(nextScopeKey) && nextScopeKey === activeScopeKeyRef.current;
    if (!keepLoadState) {
      mailboxLoadGenerationRef.current += 1;
      setThreads(cached?.threads || []);
      setMailboxIndex(cached?.index || null);
      setLoadedThreadScopeKey(cached ? nextScopeKey : null);
      setFailedThreadScopeKey(null);
      // A cached scope shows its rows in the same render; otherwise the list
      // would be empty until the filtering effect publishes them.
      setPublished(mailboxResult(cached ? threadsForMailboxIndex(cached.index, view, null) : [], view, nextScopeKey));
      if (cached) {
        setSplitCounts(cached.index.splitCounts);
        setSplitUnreadCounts(cached.index.splitUnreadCounts);
        setMailboxCounts(cached.index.mailboxCounts);
        setNavigationActivity(IDLE_NAVIGATION_ACTIVITY);
      } else {
        setSplitCounts({});
        setSplitUnreadCounts({});
        setMailboxCounts(emptyMailboxCounts());
        setNavigationActivity(account ? {
          phase: 'loadingAccount',
          label: 'Loading account…',
          scopeKey: nextScopeKey,
          startedAt: performance.now(),
        } : IDLE_NAVIGATION_ACTIVITY);
      }
    }
    setOpenedThread(null);
    resetOpenedThreadMessages();
    setFocusedThreadId(null);
    setSearchQuery('');
    setSelectedThreadIds(new Set());
  }, [accounts, mailboxIndexConfigKey]);


  // Listen to open thread requests from push notification click
  useEffect(() => {
    // Request notification permission if not already requested or granted
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(err => {
        console.error('Failed to request notification permission:', err);
      });
    }

    if (accounts.length === 0) return;

    const handleOpenNotificationThread = async (data: { accountId: string; threadId: string }) => {
      const { accountId, threadId } = data;
      
      const acc = accounts.find(a => a.email === accountId);
      if (!acc) return;

      prepareNotificationThreadNavigation();
      setActiveAccount(acc, 'inbox');
      setMailboxViewState('inbox');
      resetOpenedThreadMessages();

      const threadsList = await window.electronAPI.listThreads(accountId);
      const thread = threadsList.find(t => t.id === threadId);
      if (thread) {
        const category = getThreadCategory(thread);
        setActiveSplitState(category);

        const nextThreadKey = threadStateKey(thread);
        if (!nextThreadKey) return;
        openedThreadKeyRef.current = nextThreadKey;
        setOpenedThread(thread);
        setFocusedThreadId(thread.id);
        startOpenedThreadMessagesLoad(nextThreadKey);
        setAgentInsightsLoading(true);

        try {
          const payload = await window.electronAPI.getThreadReaderPayload(thread.accountId, thread.id);
          if (openedThreadKeyRef.current !== nextThreadKey) return;
          acceptOpenedThreadMessages(nextThreadKey, payload.messages);
          setThreadAgentInsights(payload.insights);
          setAgentInsightsLoading(false);
        } catch (error) {
          rejectOpenedThreadMessages(nextThreadKey, error);
          return;
        }

        if (thread.isUnread && inboxSettings.autoMarkReadOnOpen) {
          patchThread(thread.accountId, thread.id, current => ({ ...current, isUnread: false }));
          window.electronAPI.modifyLabels(thread.accountId, thread.id, [], ['UNREAD']).catch(err => {
            console.error('Failed to mark thread as read from notification:', err);
          });
        }
      }
    };

    const unsubscribe = window.electronAPI.onOpenThread((data) => {
      handleOpenNotificationThread(data);
    });

    // Check if there was a pending open thread from app cold startup
    (async () => {
      try {
        const pending = await window.electronAPI.getPendingOpenThread();
        if (pending) {
          handleOpenNotificationThread(pending);
        }
      } catch (err) {
        console.error('Failed to get pending open thread on mount:', err);
      }
    })();

    return unsubscribe;
  }, [accounts, getThreadCategory, inboxSettings.autoMarkReadOnOpen, patchThread, prepareNotificationThreadNavigation, setActiveAccount]);

  // Main threads load & sync loop
  const loadThreadsFromDB = useCallback(async (force = false) => {
    if (!activeAccount) return;
    const scopeKey = accountScopeKey(activeAccount, accounts);
    if (!scopeKey) return;
    const cachedCandidate = mailboxSnapshotCacheRef.current.get(scopeKey);
    const cached = cachedCandidate?.indexConfigKey === mailboxIndexConfigKey ? cachedCandidate : null;
    if (cached && !force) {
      setThreads(cached.threads);
      setMailboxIndex(cached.index);
      setSplitCounts(cached.index.splitCounts);
      setSplitUnreadCounts(cached.index.splitUnreadCounts);
      setMailboxCounts(cached.index.mailboxCounts);
      setLoadedThreadScopeKey(scopeKey);
      setNavigationActivity(IDLE_NAVIGATION_ACTIVITY);
      return;
    }

    const generation = ++mailboxLoadGenerationRef.current;
    const start = performance.now();
    setFailedThreadScopeKey(null);
    setNavigationActivity({
      phase: cached ? 'refreshing' : 'loadingAccount',
      label: cached ? 'Refreshing…' : 'Loading account…',
      scopeKey,
      startedAt: performance.now(),
    });

    const accountIds = accountIdsForScope(activeAccount, accounts);
    try {
      const list = await window.electronAPI.listThreadsForAccounts(accountIds);
      if (generation !== mailboxLoadGenerationRef.current || activeScopeKeyRef.current !== scopeKey) return;

      setThreads(list);
      setMailboxIndex(null);
      setLoadedThreadScopeKey(scopeKey);
    } catch (error) {
      if (generation !== mailboxLoadGenerationRef.current || activeScopeKeyRef.current !== scopeKey) return;
      console.error('Failed to load mailbox threads:', error);
      setNavigationActivity(IDLE_NAVIGATION_ACTIVITY);
      // A scope that was never read has nothing to show: the list reports the
      // failure itself and offers to try again. A failed refresh of a scope
      // that was read keeps that read (its rows, or its empty mailbox, kept
      // current by sync deltas), so only a toast reports it.
      if (loadedThreadScopeKeyRef.current !== scopeKey) {
        setFailedThreadScopeKey(scopeKey);
      } else {
        emitToast({
          type: 'error',
          message: error instanceof Error ? error.message : 'Could not load the mailbox.',
        });
      }
      return;
    }
    
    setSpeedProof((prev: SpeedProof) => ({
      ...prev,
      cacheReadyMs: Math.round(performance.now() - start)
    }));

    setSpeedProof((prev: SpeedProof) => ({
      ...prev,
      detailCacheCoverage: 'Bodies load on open',
    }));
  }, [activeAccount, accounts, mailboxIndexConfigKey]);

  useEffect(() => {
    loadThreadsFromDB();
  }, [loadThreadsFromDB]);

  const retryMailboxLoad = useCallback(() => {
    void loadThreadsFromDB(true);
  }, [loadThreadsFromDB]);

  useEffect(() => {
    if (!activeScopeKey || loadedThreadScopeKey !== activeScopeKey) return;

    const cached = mailboxSnapshotCacheRef.current.get(activeScopeKey);
    if (cached && cached.threads === threads && cached.indexConfigKey === mailboxIndexConfigKey) {
      setMailboxIndex(cached.index);
      setSplitCounts(cached.index.splitCounts);
      setSplitUnreadCounts(cached.index.splitUnreadCounts);
      setMailboxCounts(cached.index.mailboxCounts);
      setNavigationActivity(current => (
        current.phase === 'loadingThread' ? current : IDLE_NAVIGATION_ACTIVITY
      ));
      return;
    }

    let cancelled = false;
    setNavigationActivity(current => current.phase === 'loadingThread' ? current : {
      phase: 'buildingMailbox',
      label: 'Organizing mail…',
      scopeKey: activeScopeKey,
      startedAt: performance.now(),
    });

    void buildMailboxIndexCooperatively({
      threads,
      tabCategories,
      mutedLabelIdsByAccount,
      getThreadCategory,
      isCancelled: () => cancelled,
    }).then(index => {
      if (!index || cancelled || activeScopeKeyRef.current !== activeScopeKey) return;
      setMailboxIndex(index);
      setSplitCounts(index.splitCounts);
      setSplitUnreadCounts(index.splitUnreadCounts);
      setMailboxCounts(index.mailboxCounts);
      mailboxSnapshotCacheRef.current.set(activeScopeKey, {
        accountIds: accountIdsForScope(activeAccount, accounts),
        threads,
        index,
        indexConfigKey: mailboxIndexConfigKey,
      });
      setNavigationActivity(current => (
        current.phase === 'loadingThread' ? current : IDLE_NAVIGATION_ACTIVITY
      ));
    });

    return () => {
      cancelled = true;
    };
  }, [
    accounts,
    activeAccount,
    activeScopeKey,
    getThreadCategory,
    loadedThreadScopeKey,
    mailboxIndexConfigKey,
    mutedLabelIdsByAccount,
    tabCategories,
    threads,
  ]);

  useEffect(() => {
    const unsubscribe = window.electronAPI.onRemindersDue(() => {
      loadThreadsFromDB(true);
    });
    return unsubscribe;
  }, [loadThreadsFromDB]);

  /**
   * A sync stored the open conversation again. If one of the messages on
   * screen was deleted for good in Gmail, show the conversation as it is
   * stored now; otherwise leave the reader alone.
   */
  const dropDeletedReaderMessages = useCallback(async (thread: MailThread) => {
    const key = threadStateKey(thread);
    if (!key || openedThreadMessagesRef.current.key !== key) return;
    try {
      const payload = await window.electronAPI.getThreadReaderPayload(thread.accountId, thread.id);
      const shown = openedThreadMessagesRef.current;
      if (openedThreadKeyRef.current !== key || shown.key !== key) return;
      const next = readerMessagesAfterSync(shown.messages, payload.messages);
      if (!next) return;
      setOpenedThreadMessagesState(next);
      setThreadAgentInsights(payload.insights);
    } catch (error) {
      console.error('Failed to refresh the open conversation after a sync:', error);
    }
  }, []);

  const applyMailboxDelta = useCallback((delta: MailboxDelta) => {
    if (delta.upserts.length === 0 && delta.deletedThreadIds.length === 0) return;
    const removedFromReader = delta.deletedThreadIds.find(id =>
      threadStateKey({ accountId: delta.accountId, id }) === openedThreadKeyRef.current
      && !delta.upserts.some(thread => thread.id === id));
    if (removedFromReader) {
      openedThreadKeyRef.current = null;
      setOpenedThread(null);
      resetOpenedThreadMessages();
      setFocusedThreadId(current => current === removedFromReader ? null : current);
    } else {
      const storedAgain = delta.upserts.find(thread => threadStateKey(thread) === openedThreadKeyRef.current);
      if (storedAgain) void dropDeletedReaderMessages(storedAgain);
    }
    for (const [scopeKey, snapshot] of mailboxSnapshotCacheRef.current) {
      if (!snapshot.accountIds.includes(delta.accountId)) continue;
      const nextThreads = applyDeltaToThreads(snapshot.threads, delta);
      const nextIndex = applyDeltaToMailboxIndex({
        index: snapshot.index,
        previousThreads: snapshot.threads,
        delta,
        tabCategories,
        mutedLabelIdsByAccount,
        getThreadCategory,
      });
      mailboxSnapshotCacheRef.current.set(scopeKey, {
        ...snapshot,
        threads: nextThreads,
        index: nextIndex,
      });
      if (scopeKey === activeScopeKeyRef.current) {
        setThreads(nextThreads);
        setMailboxIndex(nextIndex);
        setSplitCounts(nextIndex.splitCounts);
        setSplitUnreadCounts(nextIndex.splitUnreadCounts);
        setMailboxCounts(nextIndex.mailboxCounts);
      }
    }

    if (!accountIdsForScope(activeAccount, accounts).includes(delta.accountId)) return;
    const activeScopeKey = activeScopeKeyRef.current;
    if (activeScopeKey && mailboxSnapshotCacheRef.current.has(activeScopeKey)) return;
    setThreads(current => applyDeltaToThreads(current, delta));
    setMailboxIndex(null);
  }, [activeAccount, accounts, dropDeletedReaderMessages, getThreadCategory, mutedLabelIdsByAccount, tabCategories]);

  const {
    syncHealth,
    syncStatusText,
    backfillProgress,
    isSyncing,
    lastSuccessfulSync,
    googleAuthIssues,
    reauthorizingAccountId,
    onboardAccount,
    reauthorizeAccount,
    disconnectAccount,
    triggerSyncManual,
    triggerBackfillManual,
    fetchingInbox,
    olderMailIndexing,
    signInError,
    signInBusy,
    clearSignInError,
    setSyncHealth,
    setSyncStatusText,
    setBackfillProgress,
    setIsSyncing,
  } = useMailSync({
    accounts,
    activeAccount,
    clearCacheOnDisconnect: privacySettings.clearCacheOnDisconnect,
    loadAccounts,
    setActiveAccountState,
    applyMailboxDelta,
    setSpeedProof,
    applyGmailSignatureSyncResult,
    reloadMailbox: () => { void loadThreadsFromDB(true); },
  });

  useEffect(() => {
    if (mailboxView !== 'sent' || !activeAccount) return;

    const targetAccounts = activeAccount.id === 'unified' ? accounts : [activeAccount];
    const targetEmails = targetAccounts.map(account => account.email).filter(Boolean).sort();
    if (targetEmails.length === 0) return;

    const syncKey = targetEmails.join('|');
    const lastSyncAt = sentSyncAtRef.current.get(syncKey);
    if (lastSyncAt && Date.now() - lastSyncAt < SENT_SYNC_MIN_INTERVAL_MS) return;
    sentSyncAtRef.current.set(syncKey, Date.now());

    let cancelled = false;

    void (async () => {
      try {
        setSyncHealth('syncing');
        setSyncStatusText('Syncing sent mail...');

        await Promise.all(targetAccounts.map(account => window.electronAPI.syncSent(account.email)));
        sentSyncAtRef.current.set(syncKey, Date.now());
        if (cancelled) return;
        setSyncHealth('ready');
        setSyncStatusText('Ready');
      } catch (err) {
        sentSyncAtRef.current.delete(syncKey);
        console.error('Sent mailbox sync failed:', err);
        if (!cancelled) {
          setSyncHealth('failed');
          setSyncStatusText('Sent sync failed');
          emitToast({ type: 'warning', message: 'Could not refresh Sent mail.' });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mailboxView, activeAccount, accounts, setSyncHealth, setSyncStatusText]);

  // Sync Action Log
  const loadActionLog = useCallback(async () => {
    if (!activeAccount) return;
    if (activeAccount.id === 'unified') {
      const allLogs: MailActionLog[] = [];
      for (const acc of accounts) {
        const list = await window.electronAPI.listActionLog(acc.email);
        allLogs.push(...list);
      }
      allLogs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setActionLog(allLogs);
    } else {
      const list = await window.electronAPI.listActionLog(activeAccount.email);
      setActionLog(list);
    }
  }, [activeAccount, accounts]);

  useEffect(() => {
    loadActionLog();
  }, [loadActionLog]);

  useEffect(() => {
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = window.electronAPI.onActionLogChanged(() => {
      void loadActionLog();
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        void loadThreadsFromDB(true);
      }, 400);
    });
    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      unsubscribe();
    };
  }, [loadActionLog, loadThreadsFromDB]);

  const radarRequest = useRef(0);
  const radarLoadedAt = useRef(0);
  const loadFollowUpRadar = useCallback(async () => {
    const request = ++radarRequest.current;
    radarLoadedAt.current = Date.now();
    if (!activeAccount || !inboxSettings.enableFollowUps) {
      setFollowUpRadar(null);
      setFollowUpRadarError(null);
      return;
    }

    const targetAccounts = activeAccount.id === 'unified' ? accounts : [activeAccount];
    const accountIds = targetAccounts.map(account => account.email).filter(Boolean);
    if (accountIds.length === 0) {
      setFollowUpRadar(null);
      setFollowUpRadarError(null);
      return;
    }

    setFollowUpRadarLoading(true);
    setFollowUpRadarError(null);
    try {
      const maxAgeDays = Math.max(1, Math.floor(inboxSettings.followUpMaxAgeDays || 30));
      const options = {
        thresholdHours: inboxSettings.followUpThresholdHours,
        maxAgeHours: maxAgeDays * 24,
        maxItems: inboxSettings.followUpMaxItems,
        sentThreadScanLimit: DEFAULT_FOLLOW_UP_SCAN_LIMIT,
        requireAsk: true,
      };
      const results = await Promise.all(accountIds.map(accountId => (
        window.electronAPI.listFollowUpRadarItems(accountId, options)
      )));

      if (request !== radarRequest.current) return;
      if (results.length === 1) {
        setFollowUpRadar(results[0]);
        return;
      }

      const items = results
        .flatMap(result => result.items)
        .sort((a, b) => {
          if (a.priority === b.priority) return Date.parse(b.lastSentAt) - Date.parse(a.lastSentAt);
          return b.priority - a.priority;
        })
        .slice(0, inboxSettings.followUpMaxItems);
      setFollowUpRadar({
        accountId: 'unified',
        generatedAt: new Date().toISOString(),
        scannedThreadCount: results.reduce((sum, result) => sum + result.scannedThreadCount, 0),
        candidateCount: results.reduce((sum, result) => sum + result.candidateCount, 0),
        items,
        warnings: Array.from(new Set(results.flatMap(result => result.warnings))),
      });
    } catch (err) {
      console.error('Follow-up Radar failed:', err);
      if (request !== radarRequest.current) return;
      setFollowUpRadar(null);
      setFollowUpRadarError(err instanceof Error ? err.message : String(err));
    } finally {
      if (request === radarRequest.current) setFollowUpRadarLoading(false);
    }
  }, [
    activeAccount,
    accounts,
    inboxSettings.enableFollowUps,
    inboxSettings.followUpThresholdHours,
    inboxSettings.followUpMaxAgeDays,
    inboxSettings.followUpMaxItems,
  ]);

  useEffect(() => {
    void loadFollowUpRadar();
    // Mail crosses the waiting threshold while the app stays open.
    const timer = window.setInterval(() => { void loadFollowUpRadar(); }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [loadFollowUpRadar]);

  // Sent mail that arrived through sync or backfill after the first read.
  const sentCount = mailboxCounts.sent;
  const inWaiting = mailboxView === 'waiting';
  useEffect(() => {
    const wait = inWaiting ? 300 : Math.max(2000, 60000 - (Date.now() - radarLoadedAt.current));
    const timer = window.setTimeout(() => { void loadFollowUpRadar(); }, wait);
    return () => window.clearTimeout(timer);
  }, [loadFollowUpRadar, sentCount, inWaiting]);

  const dismissFollowUpRadarItem = useCallback(async (item: FollowUpRadarItem) => {
    const previousRadar = followUpRadar;
    setFollowUpRadar(prev => removeFollowUpRadarItem(prev, item));
    try {
      await window.electronAPI.dismissFollowUpRadarItem(item.accountId, item.threadId, item.sentMessageId);
      void loadFollowUpRadar();
    } catch (err) {
      setFollowUpRadar(previousRadar);
      throw err;
    }
  }, [followUpRadar, loadFollowUpRadar]);

  const snoozeFollowUpRadarItem = useCallback(async (item: FollowUpRadarItem, snoozedUntil: string) => {
    const previousRadar = followUpRadar;
    setFollowUpRadar(prev => removeFollowUpRadarItem(prev, item));
    try {
      await window.electronAPI.snoozeFollowUpRadarItem(item.accountId, item.threadId, item.sentMessageId, snoozedUntil);
      void loadFollowUpRadar();
    } catch (err) {
      setFollowUpRadar(previousRadar);
      throw err;
    }
  }, [followUpRadar, loadFollowUpRadar]);

  const waitingOptions = useMemo<WaitingMailboxOptions>(() => ({
    radarThreadKeys: new Set((followUpRadar?.items || []).map(item => waitingThreadKey(item.accountId, item.threadId))),
    maxAgeDays: inboxSettings.followUpMaxAgeDays,
    trackedOnly: true,
  }), [followUpRadar, inboxSettings.followUpMaxAgeDays]);
  const waitingThreads = useMemo(() => {
    const now = new Date();
    return threads.filter(thread => isThreadInMailbox(thread, 'waiting', now, { mutedLabelIdsByAccount, waiting: waitingOptions }));
  }, [mutedLabelIdsByAccount, threads, waitingOptions]);
  waitingThreadsRef.current = waitingThreads;
  const effectiveMailboxCounts = useMemo(
    () => ({ ...mailboxCounts, waiting: waitingThreads.length }),
    [mailboxCounts, waitingThreads.length],
  );
  // An empty list is "nothing here" only once the rows are read, indexed and published.
  const mailboxListStatus = resolveMailboxListStatus({
    activeScopeKey: activeAccount ? activeScopeKey : null,
    loadedScopeKey: loadedThreadScopeKey,
    failedScopeKey: failedThreadScopeKey,
    mailboxView,
    hasSearchQuery: Boolean(searchQuery.trim()),
    searchRunning: searchStatus.phase === 'searching',
    threadCount: threads.length,
    visibleCount: visibleThreads.length,
    indexed: Boolean(mailboxIndex),
    expectedCount: mailboxView === 'waiting'
      ? waitingThreads.length
      : mailboxIndex ? threadsForMailboxIndex(mailboxIndex, mailboxView, null).length : 0,
  });

  const publishVisibleThreads = useCallback((filtered: MailThread[], matchLists: RankedSourceList[] = []) => {
    startTransition(() => {
      setPublished({ threads: filtered, mailboxView, query: searchQuery.trim(), scopeKey: activeScopeKey, matchLists });
      setFocusedThreadId(prev => mailboxFocusAfterListUpdate(prev, filtered, mailboxView, searchQuery));
    });
  }, [activeScopeKey, mailboxView, searchQuery]);

  // Visible Threads filtering based on Search Query and Split Tabs
  useEffect(() => {
    if (threads.length === 0 || !activeAccount) {
      publishVisibleThreads([]);
      updateSearchState(IDLE_SEARCH_STATE);
      setSearchTopCount(0);
      setSemanticMatchThreadIds(prev => (prev.size === 0 ? prev : new Set()));
      return;
    }

    if (!searchQuery.trim()) {
      if (mailboxView === 'waiting') {
        publishVisibleThreads(waitingThreads);
      } else {
        if (!mailboxIndex) return;
        publishVisibleThreads(threadsForMailboxIndex(mailboxIndex, mailboxView, null));
      }
      updateSearchState(IDLE_SEARCH_STATE);
      setSearchTopCount(0);
      setSemanticMatchThreadIds(prev => (prev.size === 0 ? prev : new Set()));
      return;
    }

    let cancelled = false;
    const isCancelled = () => cancelled;
    const indexedThreadCategory = (thread: MailThread) => (
      mailboxIndex ? categoryFromMailboxIndex(mailboxIndex, thread) || getThreadCategory(thread) : getThreadCategory(thread)
    );

    const filterThreads = async () => {
      const start = performance.now();
      const now = new Date();
      const trimmedQuery = searchQuery.trim();
      const parsed = trimmedQuery ? parseSearchQuery(searchQuery) : null;
      const textQuery = parsed ? searchTextQuery(parsed) : '';
      const ftsQuery = parsed ? buildFtsMatchQuery(parsed.textTerms) : '';
      const accountIds = activeAccount.id === 'unified'
        ? accounts.map(acc => acc.email)
        : [activeAccount.email];
      const semanticDue = Boolean(textQuery) && shouldRunSemanticSearch(textQuery);

      updateSearchState({ phase: 'searching', semantic: semanticDue ? 'pending' : 'off', coverage: null });

      const applyMatches = async (
        matchLists: RankedSourceList[],
      ): Promise<boolean> => {
        const matches = flattenMatchLists(matchLists);
        const nextFiltered = await filterVisibleThreadsCooperatively({
          threads,
          searchQuery,
          matches,
          activeSplit: null,
          mailboxView,
          now,
          tabCategories,
          labelDefinitions,
          mutedLabelIdsByAccount,
          mailboxFilterOptions: { waiting: waitingOptions },
          getThreadCategory: indexedThreadCategory,
          isCancelled,
        });

        if (!nextFiltered || cancelled) return false;

        if (textQuery) {
          const fusion = fuseSearchMatches(matchLists);
          const ordered = orderSearchResults(nextFiltered, fusion);
          publishVisibleThreads(ordered.threads, matchLists);
          setSearchTopCount(ordered.topCount);
          setSemanticMatchThreadIds(ordered.semanticOnlyThreadIds);
        } else {
          publishVisibleThreads(nextFiltered);
          setSearchTopCount(0);
          setSemanticMatchThreadIds(prev => (prev.size === 0 ? prev : new Set()));
        }
        return true;
      };

      try {
        let ftsLists: RankedSourceList[] = [];
        if (ftsQuery) {
          try {
            ftsLists = await collectFtsMatchLists(accountIds, ftsQuery, window.electronAPI.searchFTS);
          } catch (err) {
            console.error('Local mail search failed:', err);
            ftsLists = [];
          }
        }

        if (cancelled) return;

        const didApplyFts = await applyMatches(ftsLists);
        if (!didApplyFts || cancelled) return;

        setSpeedProof((prev: SpeedProof) => ({
          ...prev,
          searchMs: Math.round(performance.now() - start)
        }));

        if (!semanticDue) {
          if (!cancelled) updateSearchState({ phase: 'complete', semantic: 'off', coverage: null });
          return;
        }

        updateSearchState({ phase: 'complete', semantic: 'pending', coverage: null });

        // Fire semantic search only after the user has paused typing; a new
        // searchQuery commit cancels this effect and skips the IPC call.
        const settled = await waitUnlessCancelled(SEMANTIC_SEARCH_SETTLE_DELAY_MS, isCancelled);
        if (!settled || cancelled) return;

        // Apply-when-ready: no timeout race — late results still land unless
        // this effect was cancelled by a newer query (main also supersedes).
        const semantic = await collectSemanticOutcomes(accountIds, textQuery, window.electronAPI.searchSemantic);
        if (cancelled) return;

        if (semantic.lists.length > 0) {
          const didApplySemantic = await applyMatches([...ftsLists, ...semantic.lists]);
          if (!didApplySemantic || cancelled) return;
        }

        updateSearchState({
          phase: 'complete',
          semantic: semantic.state === 'ok' ? 'applied' : semantic.state === 'error' ? 'error' : 'off',
          coverage: semantic.coverage,
          errorMessage: semantic.errorMessage,
        });
      } catch (err) {
        console.error('Mail search filtering failed:', err);
        if (!cancelled) updateSearchState({ phase: 'complete', semantic: 'off', coverage: null });
      }
    };

    void filterThreads();
    return () => {
      cancelled = true;
    };
  }, [
    threads,
    searchQuery,
    mailboxView,
    mailboxIndex,
    activeAccount,
    accounts,
    getThreadCategory,
    labelDefinitions,
    mutedLabelIdsByAccount,
    publishVisibleThreads,
    updateSearchState,
    waitingOptions,
    waitingThreads,
  ]);

  // Open Thread Detail
  const openThread = async (thread: MailThread | null) => {
    const previousThreadKey = openedThreadKeyRef.current;
    const nextThreadKey = threadStateKey(thread);
    openedThreadKeyRef.current = nextThreadKey;
    setOpenedThread(thread);
    if (!thread || !activeAccount) {
      resetOpenedThreadMessages();
      return;
    }

    setFocusedThreadId(thread.id);
    if (!nextThreadKey) {
      resetOpenedThreadMessages();
      return;
    }
    if (previousThreadKey !== nextThreadKey || openedThreadMessagesKey !== nextThreadKey) {
      startOpenedThreadMessagesLoad(nextThreadKey);
    }

    setAgentInsightsLoading(true);
    let msgs: MailMessage[];
    try {
      const payload = await window.electronAPI.getThreadReaderPayload(thread.accountId, thread.id);
      if (openedThreadKeyRef.current !== nextThreadKey) return;
      msgs = payload.messages;
      acceptOpenedThreadMessages(nextThreadKey, msgs);
      setThreadAgentInsights(payload.insights);
      setAgentInsightsLoading(false);
    } catch (error) {
      rejectOpenedThreadMessages(nextThreadKey, error);
      return;
    }

    if (shouldRefreshInlineCidMetadata(msgs)) {
      void (async () => {
        try {
          const freshMessages = await window.electronAPI.fetchThreadDetail(thread.accountId, thread.id);
          if (openedThreadKeyRef.current === nextThreadKey) {
            acceptOpenedThreadMessages(nextThreadKey, freshMessages);
            void refreshThreadAgentInsights(thread);
          }
        } catch (err) {
          console.error('Failed to refresh inline message assets:', err);
        }
      })();
    }

    if (thread.isUnread && inboxSettings.autoMarkReadOnOpen && openedThreadKeyRef.current === nextThreadKey) {
      void executeMailAction(
        'markRead',
        thread.id,
        null,
        undefined,
        JSON.stringify({ auto: true, accountId: thread.accountId }),
      ).catch(error => console.error('Auto mark-read failed:', error));
    }
  };

  // Mail Operations wrapper (Read, Done, Reminders)
  const executeMailAction = async (
    kind: MailActionLog['kind'],
    threadId?: string | null,
    draftId?: string | null,
    customAction?: (actionId: string) => Promise<any>,
    payloadJson?: string | null
  ): Promise<MailActionExecutionResult> => {
    const feedbackFields = mailActionPayloadFields(payloadJson);
    const retryAction = () => {
      void executeMailAction(kind, threadId, draftId, customAction, payloadJson);
    };

    if (!activeAccount) {
      return presentMailActionFeedback({
        result: { accepted: false, offline: false, errorMessage: 'No active account.' },
        kind,
        auto: feedbackFields.auto,
        silent: feedbackFields.silent,
        undo: feedbackFields.undo,
      }, { onRetry: retryAction });
    }

    const targetThreadId = threadId || openedThread?.id || focusedThreadId || null;
    if (!targetThreadId && kind !== 'send') {
      return presentMailActionFeedback({
        result: { accepted: false, offline: false, errorMessage: 'No target thread.' },
        kind,
        auto: feedbackFields.auto,
        silent: feedbackFields.silent,
        undo: feedbackFields.undo,
      }, { onRetry: retryAction });
    }

    const payload = payloadJson ? JSON.parse(payloadJson) : {};
    const propagateReviewedFailure = Boolean(payload.proposalValidationItem);
    const payloadAccountId = typeof payload.accountId === 'string' ? payload.accountId : null;
    const readerTarget = openedThread?.id === targetThreadId ? openedThread : null;
    const actionId = crypto.randomUUID();
    const thread = targetThreadId
      ? payloadAccountId
        ? threads.find(t => t.id === targetThreadId && t.accountId === payloadAccountId) || null
        : readerTarget || threads.find(t => t.id === targetThreadId) || null
      : null;
    if (targetThreadId && payloadAccountId && !thread) {
      return presentMailActionFeedback({
        result: { accepted: false, offline: false, errorMessage: 'The account-scoped target thread is no longer available.' },
        kind,
        auto: feedbackFields.auto,
        silent: feedbackFields.silent,
        undo: feedbackFields.undo,
      }, { onRetry: retryAction });
    }
    const targetAccountId = payloadAccountId || (thread ? thread.accountId : activeAccount.email);
    
    const log: MailActionLog = {
      id: actionId,
      accountId: targetAccountId,
      threadId: targetThreadId,
      draftId,
      kind,
      status: 'queued',
      createdAt: new Date().toISOString(),
      payloadJson: payloadJson || null
    };

    setActionLog(prev => [log, ...prev]);

    // OPTIMISTIC UI STATE TRANSITIONS
    const orderedThreads = navigationOrderRef.current || visibleThreads;
    const currentIdx = targetThreadId ? orderedThreads.findIndex(t => t.id === targetThreadId && t.accountId === targetAccountId) : -1;
    let nextThread: MailThread | null = null;
    if (currentIdx !== -1) {
      if (currentIdx + 1 < orderedThreads.length) {
        nextThread = orderedThreads[currentIdx + 1];
      } else if (currentIdx - 1 >= 0) {
        nextThread = orderedThreads[currentIdx - 1];
      }
    }

    const payloadLabelId = typeof payload.labelId === 'string' ? payload.labelId : null;

    if (kind === 'markDone') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: current.labelIds.filter(label => label.toUpperCase() !== 'INBOX'),
        }));
      }
      if (mailboxView === 'inbox' && openedThread?.id === targetThreadId) {
        openThread(inboxSettings.openNextThreadAfterDone ? nextThread : null);
      }
      if (mailboxView === 'inbox' && nextThread && inboxSettings.openNextThreadAfterDone) {
        setFocusedThreadId(nextThread.id);
      } else if (mailboxView === 'inbox') {
        setFocusedThreadId(null);
      }
    } else if (kind === 'autoMarkRead' || kind === 'setReminder') {
      const fallbackReminder = new Date();
      fallbackReminder.setDate(fallbackReminder.getDate() + 1);
      fallbackReminder.setHours(9, 0, 0, 0);
      const reminderAt = typeof payload.reminderAt === 'string' ? payload.reminderAt : fallbackReminder.toISOString();
      patchThread(targetAccountId, targetThreadId || '', current => ({ ...current, reminderAt }));
      // A snooze (H) leaves the list like an archive: move on to the next thread.
      const advances = kind === 'autoMarkRead' || (payload.advance === true && payload.undo !== true);
      if (advances) {
        if (openedThread?.id === targetThreadId) {
          openThread(nextThread);
        }
        if (nextThread) {
          setFocusedThreadId(nextThread.id);
        } else {
          setFocusedThreadId(null);
        }
      }
    } else if (kind === 'clearReminder') {
      if (targetThreadId) patchThread(targetAccountId, targetThreadId, current => ({ ...current, reminderAt: null }));
    } else if (kind === 'markRead') {
      if (targetThreadId) patchThread(targetAccountId, targetThreadId, current => ({ ...current, isUnread: false }));
    } else if (kind === 'markUnread') {
      if (targetThreadId) patchThread(targetAccountId, targetThreadId, current => ({ ...current, isUnread: true }));
    } else if (kind === 'moveToTrash') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([...current.labelIds.filter(label => label.toUpperCase() !== 'INBOX'), 'TRASH'])),
        }));
      }
      if (openedThread?.id === targetThreadId) openThread(nextThread);
    } else if (kind === 'restoreFromTrash') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([...current.labelIds.filter(label => label.toUpperCase() !== 'TRASH'), 'INBOX'])),
        }));
      }
      if (mailboxView === 'trash' && openedThread?.id === targetThreadId) {
        openThread(nextThread);
      }
    } else if (kind === 'reportSpam') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([...current.labelIds.filter(label => label.toUpperCase() !== 'INBOX'), 'SPAM'])),
        }));
      }
      if (openedThread?.id === targetThreadId) openThread(nextThread);
    } else if (kind === 'restoreFromSpam') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([...current.labelIds.filter(label => label.toUpperCase() !== 'SPAM'), 'INBOX'])),
        }));
      }
      if (mailboxView === 'spam' && openedThread?.id === targetThreadId) {
        openThread(nextThread);
      }
    } else if (kind === 'muteThread') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([
            ...current.labelIds.filter(label => label.toUpperCase() !== 'INBOX'),
            ...(payloadLabelId ? [payloadLabelId] : []),
          ])),
        }));
      }
      if (openedThread?.id === targetThreadId) openThread(nextThread);
    } else if (kind === 'unmuteThread' && payloadLabelId) {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([...current.labelIds.filter(label => label !== payloadLabelId), 'INBOX'])),
        }));
      }
      if (mailboxView === 'muted' && openedThread?.id === targetThreadId) {
        openThread(nextThread);
      }
    } else if (kind === 'unsubscribeSender') {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: current.labelIds.filter(label => label.toUpperCase() !== 'INBOX'),
        }));
      }
      if (mailboxView === 'inbox' && openedThread?.id === targetThreadId) {
        openThread(nextThread);
      }
      if (mailboxView === 'inbox' && nextThread) {
        setFocusedThreadId(nextThread.id);
      } else if (mailboxView === 'inbox') {
        setFocusedThreadId(null);
      }
    } else if ((kind === 'applyLabel' || kind === 'moveToLabel') && payloadLabelId) {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: Array.from(new Set([
            ...current.labelIds.filter(label => kind === 'moveToLabel' ? label.toUpperCase() !== 'INBOX' : true),
            payloadLabelId,
          ])),
        }));
      }
      if (kind === 'moveToLabel' && openedThread?.id === targetThreadId) openThread(nextThread);
    } else if (kind === 'removeLabel' && payloadLabelId) {
      if (targetThreadId) {
        patchThread(targetAccountId, targetThreadId, current => ({
          ...current,
          labelIds: current.labelIds.filter(label => label !== payloadLabelId),
        }));
      }
    }

    const result = await (async (): Promise<MailActionExecutionResult> => {
      // Journal, mutation, journal: see lib/mailActionJournal.ts for what a
      // failed journal write means before and after the mutation.
      const outcome = await runJournaledMailAction({
        log,
        saveActionLog: entry => window.electronAPI.saveActionLog(entry),
        onJournalSettled: loadActionLog,
        mutate: async () => {
          let res: any = null;
          if (customAction) {
            res = await customAction(actionId);
          } else {
            if (!targetThreadId && kind !== 'send') {
              throw new Error('No target thread.');
            }

            if (kind === 'markDone' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, [], ['INBOX'], actionId, kind, payloadJson || undefined);
            } else if (kind === 'restoreInbox' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['INBOX'], [], actionId);
              loadThreadsFromDB(true);
            } else if (kind === 'markRead' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, [], ['UNREAD'], actionId);
            } else if (kind === 'markUnread' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['UNREAD'], [], actionId);
            } else if (kind === 'moveToTrash' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['TRASH'], ['INBOX'], actionId, kind, payloadJson || undefined);
            } else if (kind === 'restoreFromTrash' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['INBOX'], ['TRASH'], actionId, kind, payloadJson || undefined);
            } else if (kind === 'reportSpam' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['SPAM'], ['INBOX'], actionId, kind, payloadJson || undefined);
            } else if (kind === 'restoreFromSpam' && targetThreadId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['INBOX'], ['SPAM'], actionId, kind, payloadJson || undefined);
            } else if (kind === 'muteThread' && targetThreadId) {
              const addLabels = payloadLabelId ? [payloadLabelId] : [];
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, addLabels, ['INBOX'], actionId, kind, payloadJson || undefined);
            } else if (kind === 'unmuteThread' && targetThreadId) {
              const removeLabels = payloadLabelId ? [payloadLabelId] : [];
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['INBOX'], removeLabels, actionId, kind, payloadJson || undefined);
            } else if ((kind === 'applyLabel' || kind === 'moveToLabel') && targetThreadId && payloadLabelId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, [payloadLabelId], kind === 'moveToLabel' ? ['INBOX'] : [], actionId, kind, payloadJson || undefined);
            } else if (kind === 'removeLabel' && targetThreadId && payloadLabelId) {
              res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, [], [payloadLabelId], actionId, kind, payloadJson || undefined);
            } else if (kind === 'setReminder' && targetThreadId) {
              const fallbackReminder = new Date();
              fallbackReminder.setDate(fallbackReminder.getDate() + 1);
              fallbackReminder.setHours(9, 0, 0, 0);
              const reminderAt = typeof payload.reminderAt === 'string' ? payload.reminderAt : fallbackReminder.toISOString();
              await window.electronAPI.saveReminder(
                targetAccountId,
                targetThreadId,
                reminderAt,
                payload.proposalValidationItem,
              );
            } else if (kind === 'clearReminder' && targetThreadId) {
              await window.electronAPI.deleteReminder(targetAccountId, targetThreadId);
            }
          }
          return res;
        },
      });

      if (outcome.status === 'parked') {
        loadActionLog();
        return { accepted: true, offline: true, actionId };
      }
      if (outcome.status === 'completed') {
        loadActionLog();
        return { accepted: true, offline: false, actionId };
      }

      if (outcome.status === 'notSaved') {
        // The journal stayed locked past the main process's bounded wait, so
        // the action never reached Gmail. Put the list back first.
        console.error('Mail action was not saved locally:', outcome.error);
        loadThreadsFromDB(true);
        loadActionLog();
        if (propagateReviewedFailure) throw outcome.error;
        return { accepted: false, offline: false, actionId, errorMessage: LOCAL_SAVE_FAILED_MESSAGE };
      }

      console.error('Background mail action failed:', outcome.error);
      loadActionLog();

      // Roll back the optimistic change from what SQLite actually holds.
      loadThreadsFromDB(true);
      if (propagateReviewedFailure) throw outcome.error;
      return failedMailActionResult(outcome.error, kind, actionId);
    })();

    return presentMailActionFeedback({
      result,
      kind,
      auto: feedbackFields.auto,
      silent: feedbackFields.silent,
      undo: feedbackFields.undo,
    }, {
      onUndo: () => {
        const reverseKind = reverseMailActionKind(kind);
        if (!reverseKind) return;
        void (async () => {
          if (result.offline) {
            await cancelPendingMailAction(log);
          }
          await executeMailAction(reverseKind, targetThreadId, draftId, undefined, undoPayloadJson(payloadJson, { accountId: targetAccountId }));
        })().catch(error => {
          console.error('Failed to undo mail action:', error);
          emitToast({ type: 'error', message: 'Could not undo.' });
        });
      },
      onRetry: retryAction,
    });
  };

  const reverseMailActionLogs = async (items: MailActionLog[]) => {
    if (items.length === 0) {
      emitToast({ type: 'info', message: 'Nothing to undo.' });
      return;
    }
    const results: MailActionExecutionResult[] = [];
    const redoBatchId = items.length > 1 ? crypto.randomUUID() : undefined;
    for (const item of items) {
      if (item.status === 'pending_sync' || item.status === 'queued') {
        await cancelPendingMailAction(item);
      }
      const reverseKind = reverseMailActionKind(item.kind);
      if (!reverseKind) continue;
      results.push(await executeMailAction(
        reverseKind,
        item.threadId,
        item.draftId,
        undefined,
        undoPayloadJson(item.payloadJson, {
          silent: items.length > 1,
          ...(redoBatchId ? { batchId: redoBatchId } : {}),
        }),
      ));
    }
    if (items.length <= 1) return;
    const aggregated = aggregateMailActionResults(results);
    const summaryKind = reverseMailActionKind(items[0].kind) || items[0].kind;
    presentMailActionFeedback({
      result: aggregated,
      kind: summaryKind,
      count: results.length,
      succeeded: aggregated.succeeded,
      failed: aggregated.failed,
    }, {
      onUndo: () => {
        void undoLastAction().catch(error => {
          console.error('Failed to redo undone actions:', error);
          emitToast({ type: 'error', message: 'Could not undo.' });
        });
      },
      onRetry: () => {
        void reverseMailActionLogs(items).catch(error => {
          console.error('Failed to retry undo:', error);
          emitToast({ type: 'error', message: 'Could not undo.' });
        });
      },
    });
  };

  const undoLastAction = async () => {
    const lastReversible = actionLog.find(isUndoableMailActionLog);
    if (!lastReversible) {
      emitToast({ type: 'info', message: 'Nothing to undo.' });
      return;
    }

    const batchId = mailActionBatchId(lastReversible.payloadJson);
    const items = batchId
      ? actionLog.filter(log => mailActionBatchId(log.payloadJson) === batchId && isUndoableMailActionLog(log))
      : [lastReversible];
    await reverseMailActionLogs(items);
  };

  /** Reverses every undoable action of one batch (a group action's toast Undo). */
  const undoMailActionBatch = async (batchId: string) => {
    const items = actionLogRef.current.filter(log => mailActionBatchId(log.payloadJson) === batchId && isUndoableMailActionLog(log));
    await reverseMailActionLogs(items);
  };

  const clearThreadReminder = async (thread: MailThread) => {
    await window.electronAPI.deleteReminder(thread.accountId, thread.id);
    patchThread(thread.accountId, thread.id, current => ({ ...current, reminderAt: null }));
    emitToast({ type: 'success', message: 'Snooze removed.' });
  };

  const snoozeThread = async (thread: MailThread, date: Date) => {
    const reminderAt = date.toISOString();
    const previousReminderAt = thread.reminderAt || null;
    let result: MailActionExecutionResult;
    try {
      // Logged as setReminder so one Z clears it (SPEC §2: Later can be undone with Z).
      result = await executeMailAction('setReminder', thread.id, null, async () => {
        await window.electronAPI.saveReminder(thread.accountId, thread.id, reminderAt);
      }, JSON.stringify({ accountId: thread.accountId, reminderAt, silent: true, advance: true }));
    } catch (error) {
      patchThread(thread.accountId, thread.id, current => ({ ...current, reminderAt: previousReminderAt }));
      throw error;
    }

    if (!result.accepted) {
      patchThread(thread.accountId, thread.id, current => ({ ...current, reminderAt: previousReminderAt }));
      throw new Error(result.errorMessage || 'The reminder could not be saved.');
    }

    emitToast({
      type: 'success',
      message: `Snoozed until ${describeReminder(date).replace(/^To/, 'to')}.`,
      actionLabel: 'Undo',
      onAction: () => {
        void clearThreadReminder(thread).catch(error => {
          console.error('Failed to clear reminder:', error);
          emitToast({ type: 'error', message: 'Could not remove the snooze.' });
        });
      },
    });
  };

  const triggerVisibleBodyRepair = async () => {
    if (!activeAccount || visibleThreads.length === 0) return;
    
    setSyncStatusText('Caching bodies...');
    setSyncHealth('syncing');

    const targets = visibleThreads.slice(0, 25);
    try {
      await Promise.all(targets.map(async t => {
        await window.electronAPI.fetchThreadDetail(t.accountId, t.id);
      }));
      await loadThreadsFromDB();
      setSyncHealth('ready');
      setSyncStatusText('Ready');
    } catch (e) {
      console.error('Body repair caching failed:', e);
      setSyncHealth('failed');
      setSyncStatusText('Cache repair failed');
    }
  };

  const toggleThreadSelection = useCallback((threadId: string) => {
    setSelectedThreadIds(prev => {
      const next = new Set(prev);
      if (next.has(threadId)) {
        next.delete(threadId);
      } else {
        next.add(threadId);
      }
      return next;
    });
  }, []);

  const selectAllThreads = useCallback(() => {
    setSelectedThreadIds(new Set(visibleThreads.map(t => t.id)));
  }, [visibleThreads]);

  const clearThreadSelection = useCallback(() => {
    setSelectedThreadIds(new Set());
  }, []);

  const handleSetSearchQuery = useCallback((q: string) => {
    setSearchQuery(q);
    setSelectedThreadIds(new Set());
  }, []);

  const executeBatchMailAction = async (
    kind: BatchMailActionKind,
    threadIds: string[],
    scoped?: readonly BatchTarget[]
  ) => {
    const outcome = await runBatchMailAction(kind, threadIds, scoped);
    if (!outcome) return;
    presentMailActionFeedback({
      result: outcome.aggregated,
      kind,
      count: threadIds.length,
      succeeded: outcome.aggregated.succeeded,
      failed: outcome.aggregated.failed,
    }, {
      onUndo: () => {
        void outcome.undo().catch(error => {
          console.error('Failed to undo batch mail action:', error);
          emitToast({ type: 'error', message: 'Could not undo.' });
        });
      },
      onRetry: () => { void executeBatchMailAction(kind, threadIds, scoped); },
    });
  };

  // Shared batch engine: optimistic local change, per-thread offline-aware
  // remote call, action log. Callers present their own feedback.
  const runBatchMailAction = async (
    kind: BatchMailActionKind,
    threadIds: string[],
    scoped?: readonly BatchTarget[]
  ): Promise<{ aggregated: ReturnType<typeof aggregateMailActionResults>; undo: () => Promise<void> } | null> => {
    if (!activeAccount || threadIds.length === 0) return null;
    const scope = batchScope(threadIds, threads, scoped);

    setSelectedThreadIds(new Set());

    // OPTIMISTIC UI STATE TRANSITIONS
    if (kind === 'markDone') {
      setThreads(prev => prev.map(t => (
        scope.includes(t)
          ? { ...t, labelIds: t.labelIds.filter(label => label.toUpperCase() !== 'INBOX') }
          : t
      )));
      if (mailboxView === 'inbox' && openedThread && scope.includes(openedThread)) {
        const remainingVisible = (navigationOrderRef.current || visibleThreads).filter(t => !scope.includes(t));
        if (inboxSettings.openNextThreadAfterDone && remainingVisible.length > 0) {
          openThread(remainingVisible[0]);
        } else {
          openThread(null);
        }
      }
      if (mailboxView === 'inbox') {
        setFocusedThreadId(null);
      }
    } else if (kind === 'markRead') {
      setThreads(prev => prev.map(t => scope.includes(t) ? { ...t, isUnread: false } : t));
    } else if (kind === 'markUnread') {
      setThreads(prev => prev.map(t => scope.includes(t) ? { ...t, isUnread: true } : t));
    } else if (kind === 'moveToTrash' || kind === 'reportSpam') {
      const targetLabel = kind === 'moveToTrash' ? 'TRASH' : 'SPAM';
      setThreads(prev => prev.map(t => scope.includes(t)
        ? { ...t, labelIds: Array.from(new Set([...t.labelIds.filter(label => label.toUpperCase() !== 'INBOX'), targetLabel])) }
        : t));
    } else if (kind === 'restoreFromTrash' || kind === 'restoreFromSpam') {
      const sourceLabel = kind === 'restoreFromTrash' ? 'TRASH' : 'SPAM';
      setThreads(prev => prev.map(t => scope.includes(t)
        ? { ...t, labelIds: Array.from(new Set([...t.labelIds.filter(label => label.toUpperCase() !== sourceLabel), 'INBOX'])) }
        : t));
    }

    const batchId = crypto.randomUUID();
    const results: MailActionExecutionResult[] = [];
    const logs: MailActionLog[] = [];

    const promises = scope.targets.map(async ({ id: targetThreadId, accountId }) => {
      const actionId = crypto.randomUUID();
      const targetAccountId = accountId ?? activeAccount.email;
      const payloadJson = JSON.stringify({
        batchId,
        accountId: targetAccountId,
      });

      const log: MailActionLog = {
        id: actionId,
        accountId: targetAccountId,
        threadId: targetThreadId,
        kind,
        status: 'queued',
        createdAt: new Date().toISOString(),
        payloadJson,
      };

      const outcome = await runJournaledMailAction({
        log,
        saveActionLog: entry => window.electronAPI.saveActionLog(entry),
        onJournalSettled: loadActionLog,
        mutate: async () => {
          let res: any = null;
          if (kind === 'markDone') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, [], ['INBOX'], actionId);
          } else if (kind === 'markRead') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, [], ['UNREAD'], actionId);
          } else if (kind === 'markUnread') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['UNREAD'], [], actionId);
          } else if (kind === 'moveToTrash') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['TRASH'], ['INBOX'], actionId, kind);
          } else if (kind === 'restoreFromTrash') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['INBOX'], ['TRASH'], actionId, kind);
          } else if (kind === 'reportSpam') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['SPAM'], ['INBOX'], actionId, kind);
          } else if (kind === 'restoreFromSpam') {
            res = await window.electronAPI.modifyLabels(targetAccountId, targetThreadId, ['INBOX'], ['SPAM'], actionId, kind);
          }
          return res;
        },
      });

      if (outcome.status === 'parked') {
        results.push({ accepted: true, offline: true, actionId });
      } else if (outcome.status === 'completed') {
        results.push({ accepted: true, offline: false, actionId });
      } else {
        console.error(`Batch action item failed for thread ${targetThreadId}:`, outcome.error);
        results.push(outcome.status === 'notSaved'
          ? { accepted: false, offline: false, actionId, errorMessage: LOCAL_SAVE_FAILED_MESSAGE }
          : failedMailActionResult(outcome.error, kind, actionId));
      }
      logs.push(log);
    });

    await Promise.all(promises);
    loadActionLog();
    await loadThreadsFromDB(true);

    return {
      aggregated: aggregateMailActionResults(results),
      undo: () => reverseMailActionLogs(logs.filter(isUndoableMailActionLog)),
    };
  };

  const dismissAgentDraftSuggestion = useCallback(async (id: string) => {
    await window.electronAPI.dismissAgentDraftSuggestion(id);
    setThreadAgentInsights(current => current?.draftSuggestion?.id === id
      ? { ...current, draftSuggestion: null }
      : current);
  }, []);

  const markAgentDraftSuggestionApplied = useCallback(async (id: string) => {
    await window.electronAPI.markAgentDraftSuggestionApplied(id);
    setThreadAgentInsights(current => current?.draftSuggestion?.id === id
      ? { ...current, draftSuggestion: null }
      : current);
  }, []);

  // Runs only after the confirmation sheet (SPEC §6). The unsubscribe request
  // itself is external and irreversible; the optional archive goes through the
  // normal batch path so the toast's Undo restores only the archive.
  const unsubscribeSenders = async (
    targets: UnsubscribeTarget[],
    options: { archive: boolean; decisions?: ThreadDecisionMap; senderSections?: SenderSectionLookup },
  ): Promise<void> => {
    if (targets.length === 0) return;
    const succeeded: UnsubscribeTarget[] = [];
    const failed: UnsubscribeTarget[] = [];
    for (const target of targets) {
      try {
        await window.electronAPI.unsubscribeThread(
          target.accountId,
          target.threadId,
          undefined,
          target.sourceMessageId || undefined,
          { archive: false },
        );
        succeeded.push(target);
      } catch (error) {
        console.error('Unsubscribe request failed:', error);
        failed.push(target);
      }
    }
    loadActionLog();

    let archivedCount = 0;
    let keptInInbox = 0;
    let undo: (() => Promise<void>) | null = null;
    if (options.archive && succeeded.length > 0) {
      // Only clear / unsubscribe threads that are not protected: a person, a
      // security notice or an invitation from the same address stays put.
      const plan = planArchiveAfterUnsubscribe(threadsRef.current, succeeded, options.decisions, options.senderSections);
      keptInInbox = plan.keptInInbox;
      // Re-checked against the latest cached threads right at the batch boundary.
      const latest = new Map(threadsRef.current.map(thread => [`${thread.accountId}:${thread.id}`, thread]));
      const toArchive = plan.threads
        .filter(thread => {
          const current = latest.get(`${thread.accountId}:${thread.id}`);
          return Boolean(current) && isArchivableAfterUnsubscribe(current!, options.decisions, options.senderSections);
        });
      keptInInbox += plan.threads.length - toArchive.length;
      const outcome = await runBatchMailAction('markDone', toArchive.map(thread => thread.id), toArchive);
      if (outcome) {
        archivedCount = outcome.aggregated.succeeded;
        undo = outcome.undo;
      }
    }

    const feedback = unsubscribeOutcomeFeedback({ succeeded, failed, archivedCount, keptInInbox });
    emitToast({
      type: feedback.tone,
      message: feedback.message,
      ...(feedback.offerUndo && undo ? {
        duration: 8000,
        actionLabel: 'Undo',
        onAction: () => {
          void undo?.().catch(error => {
            console.error('Failed to undo archive after unsubscribe:', error);
            emitToast({ type: 'error', message: 'Could not undo.' });
          });
        },
      } : {}),
    });
  };

  const unsubscribeThread = useCallback(async (threadId?: string | null) => {
    const targetThreadId = threadId || openedThread?.id || focusedThreadId;
    if (!targetThreadId) return;
    const thread = threads.find(item => item.id === targetThreadId) || openedThread;
    const targetAccountId = thread?.accountId || activeAccount?.email;
    if (!targetAccountId) return;

    await executeMailAction(
      'unsubscribeSender',
      targetThreadId,
      null,
      async (actionId: string) => window.electronAPI.unsubscribeThread(targetAccountId, targetThreadId, actionId),
      JSON.stringify({ accountId: targetAccountId }),
    );
  }, [activeAccount?.email, executeMailAction, focusedThreadId, openedThread, threads]);


  actionLogRef.current = actionLog;

  return {
    mailboxView,
    setMailboxView,
    mailboxCounts: effectiveMailboxCounts,
    navigationOrderRef,
    undoMailActionBatch,
    navigationActivity,
    mailboxListStatus,
    retryMailboxLoad,
    activeSplit,
    setActiveSplit,
    splitCounts,
    splitUnreadCounts,
    accounts,
    activeAccount,
    threads,
    visibleThreads,
    visibleMailResult,
    focusedThreadId,
    openedThread,
    openedThreadMessages,
    openedThreadMessagesKey,
    openedThreadMessagesStatus,
    threadAgentInsights,
    agentInsightsLoading,
    searchQuery,
    searchStatus,
    searchTopCount,
    semanticMatchThreadIds,
    searchCoverage,
    actionLog,
    followUpRadar,
    followUpRadarLoading,
    followUpRadarError,
    syncHealth,
    syncStatusText,
    backfillProgress,
    fetchingInbox,
    olderMailIndexing,
    signInError,
    signInBusy,
    clearSignInError,
    isSyncing,
    lastSuccessfulSync,
    speedProof,
    selectedThreadIds,
    setSelectedThreadIds,
    toggleThreadSelection,
    selectAllThreads,
    clearThreadSelection,
    executeBatchMailAction,

    setThreads,
    setFocusedThreadId,
    setOpenedThread,
    setOpenedThreadMessages,
    setSearchQuery: handleSetSearchQuery,
    setActionLog,
    setSyncHealth,
    setSyncStatusText,
    setBackfillProgress,
    setIsSyncing,
    setSpeedProof,
    setActiveAccount,
    openThread,
    refreshThreadAgentInsights,
    dismissAgentDraftSuggestion,
    markAgentDraftSuggestionApplied,
    unsubscribeThread,
    unsubscribeSenders,
    loadFollowUpRadar,
    dismissFollowUpRadarItem,
    snoozeFollowUpRadarItem,
    executeMailAction,
    undoLastAction,
    snoozeThread,
    clearThreadReminder,
    onboardAccount,
    googleAuthIssues,
    reauthorizingAccountId,
    reauthorizeAccount,
    disconnectAccount,
    triggerSyncManual,
    triggerBackfillManual,
    triggerVisibleBodyRepair,
    loadThreadsFromDB,
    loadActionLog,
    getThreadCategory
  };
}
