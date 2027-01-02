import { applyReviewCorrections } from '../../../shared/reviewCorrections';
import { chatStream } from './chatStreamStore';
import type { ReviewCorrection } from '../../../shared/productivity';
import { useState, useMemo, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { Account, MailThread, MailMessage, MailLabelDefinition, MailSyncCompletion, AIProviderPreference, AIProviderDescriptor, AIConversation, AIChatMessage, AIAction, AppSettings, AIPromptShortcut, DailyBriefing, DailyBriefingBuildOptions, DailyBriefingItem, AgentPlan, AgentPlanItem, AgentPlanActionPreview, AgentPlanQueueReadiness, MailActionExecutionResult } from '../../../shared/types';
import { AI_UNREACHABLE_MESSAGE, formatAIUserError } from '../../../shared/aiErrors';
import { MAIL_ACCESS_CHANGED_MESSAGE, isMailAccessError } from '../../../shared/aiAccess';
import {
  anyAccountBlocksAI, askableThread, askScopeKey, askThreadKey, askToolPolicy, buildAskThreadContext, conversationOnScreen,
  extendedChatScope, messagesOfThread, noteAnswer, onMailboxQuestion, openSuggestedReply,
  resolveAskAccess, resolveAskScope, savedChatFitsScope, savedChatSourcesAllowed, switchTranscript,
  type AskAccess, type AskScopeChoice, type AskScopeKind, type AskTranscript, type ReplyDrafts,
} from '../lib/askDumka';
import { useShellState } from '../lib/shellState';
import type { MailboxSearchSource } from '../../../shared/types';
import { mailActionFailureMessage } from '../../../shared/mailActionErrors';
import type { WorkspaceView } from '../../../shared/types';
import type { ThreadHeaderMessagesStatus } from '../lib/threadHeader';

interface AIQuestion {
  /** What the person sees as their turn. */
  label: string;
  /** What the model is asked to do. */
  instruction: string;
  /** About the open conversation, or answered without any mail context. */
  aboutThread: boolean;
  /** The answer is a reply to review, so the panel offers to edit it. */
  isReply?: boolean;
}

export interface AskRequest {
  scope?: AskScopeKind;
  text?: string;
}

/** What the store adds for the scope switch of Ask Dumka. */
export interface AskScopeState {
  askScope: AskScopeKind;
  /** The open conversation the switch offers; null when none is on screen. */
  askScopeThread: MailThread | null;
  /** The conversation questions are about; null in the mailbox scope. */
  askThread: MailThread | null;
  askAccess: AskAccess;
  /** `thread` names a conversation that is being opened right now. */
  setAskScope: (scope: AskScopeKind, thread?: MailThread | null) => void;
  /** Opens Ask Dumka in a scope and asks `text` once that scope is ready. */
  requestAsk: (request: AskRequest) => void;
  /** Grows with every request, so the panel can take the focus. */
  askRequestCount: number;
  /** Text of a request that could not be asked; the panel puts it in its field. */
  askUnsentText: string | null;
  clearAskUnsentText: () => void;
  /** Stops the answer on its way and returns the question. */
  stopAIRequest: () => string | null;
  /** Saved chats that may be reopened in this scope. */
  askHistory: AIConversation[];
}

/** The last failed model request, shown as `Couldn't reach the model. Retry`. */
export interface AIRequestFailure {
  /** System message that carries the Retry action. */
  messageId: string;
  /** Messages of the failed exchange removed before retrying (the failed user turn). */
  removeMessageIds: string[];
  retry: AIQuestion;
}
import { resolveAIModelForPurpose } from '../../../shared/aiModelPurpose';
import { withAIRequestTimeout } from '../../../shared/aiRequest';
import { emitToast } from '../lib/toastBus';
import { SpeedProof } from './useMailState';
import { normalizeDailyBriefingSettings } from '../../../shared/dailyBriefing';
import { buildAgentPlanFromDailyBriefingItem, mergeAgentPlanItem } from '../../../shared/agentPlan';
import {
  dailyBriefingRefreshWindowKey,
  isOperatorRequestCurrent,
  normalizeOperatorHomeScopeId,
  type OperatorRequestToken,
} from '../../../shared/operatorHomeState';

interface UseAIStateProps {
  reviewCorrections: ReviewCorrection[];
  correctionsLoaded: boolean;
  settings: AppSettings;
  accounts: Account[];
  activeAccount: Account | null;
  openedThread: MailThread | null;
  openedThreadMessages: MailMessage[];
  threads: MailThread[];
  labelDefinitions: MailLabelDefinition[];
  lastSuccessfulSync: MailSyncCompletion | null;
  openThread: (thread: MailThread | null) => Promise<void>;
  replyDrafts: ReplyDrafts;
  executeMailAction: (kind: any, threadId?: string | null, draftId?: string | null, customAction?: any, payloadJson?: string | null) => Promise<MailActionExecutionResult>;
  setSpeedProof: React.Dispatch<React.SetStateAction<SpeedProof>>;
  workspaceView?: WorkspaceView;
  openedThreadMessagesStatus?: ThreadHeaderMessagesStatus;
}

function mergeDailyBriefings(accountId: string, briefings: DailyBriefing[], settings: AppSettings['ai']['dailyBriefing']): DailyBriefing {
  const normalizedSettings = normalizeDailyBriefingSettings(settings);
  const generatedAt = new Date().toISOString();
  const items = briefings
    .flatMap(briefing => briefing.items)
    .sort((a, b) => {
      if (a.priority === b.priority) return new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime();
      return b.priority - a.priority;
    })
    .slice(0, normalizedSettings.maxItems);

  return {
    id: `daily:${accountId}:${generatedAt}`,
    accountId,
    title: accountId === 'unified' ? 'Unified Daily Briefing' : 'Daily Briefing',
    generatedAt,
    items,
    settings: normalizedSettings,
    coverage: {
      accountId,
      generatedAt,
      lookbackHours: normalizedSettings.lookbackHours,
      candidateThreadCount: briefings.reduce((sum, briefing) => sum + briefing.coverage.candidateThreadCount, 0),
      includedItemCount: items.length,
      semanticSearchEnabled: briefings.some(briefing => briefing.coverage.semanticSearchEnabled),
      semanticMatches: briefings.reduce((sum, briefing) => sum + briefing.coverage.semanticMatches, 0),
      bodyContextIncluded: briefings.some(briefing => briefing.coverage.bodyContextIncluded),
      warnings: briefings.flatMap(briefing => briefing.coverage.warnings),
    },
  };
}

export function useAIState({
  reviewCorrections, correctionsLoaded,
  settings,
  accounts,
  activeAccount,
  openedThread,
  openedThreadMessages,
  threads,
  labelDefinitions,
  lastSuccessfulSync,
  openThread,
  replyDrafts,
  executeMailAction,
  setSpeedProof,
  workspaceView = 'mail',
  openedThreadMessagesStatus,
}: UseAIStateProps) {
  const [aiPanelOpen, setAiPanelOpen] = useState<boolean>(false);
  const [aiProvider, setAiProviderState] = useState<AIProviderPreference>('automatic');
  const [aiProviderDesc, setAiProviderDesc] = useState<AIProviderDescriptor | null>(null);
  const [aiConversations, setAiConversations] = useState<AIConversation[]>([]);
  const [activeAIConversation, setActiveAIConversation] = useState<AIConversation | null>(null);
  const [activeAIMessages, setActiveAIMessages] = useState<AIChatMessage[]>([]);
  const [rawAgentPlan, setAgentPlan] = useState<AgentPlan | null>(null);
  const [dailyBriefing, setDailyBriefing] = useState<DailyBriefing | null>(null);
  const [dailyBriefingLoading, setDailyBriefingLoading] = useState<boolean>(false);
  const [aiPanelLoading, setAiPanelLoading] = useState<boolean>(false);
  const [aiModel, setAiModel] = useState<string>('');

  const agentPlan = useMemo(() => correctionsLoaded ? applyReviewCorrections(rawAgentPlan, reviewCorrections) : null, [rawAgentPlan, reviewCorrections, correctionsLoaded]);

  const [selectedAgentPlanItemIds, setSelectedAgentPlanItemIds] = useState<Set<string>>(new Set());
  const [credentialsValidByAccount, setCredentialsValidByAccount] = useState<Record<string, boolean>>({});
  const [loadedOperatorScope, setLoadedOperatorScope] = useState<string | null>(null);
  const [lastAutoRefreshWindow, setLastAutoRefreshWindow] = useState<string | null>(null);
  const operatorScopeId = activeAccount
    ? normalizeOperatorHomeScopeId(activeAccount.id === 'unified' ? 'unified' : activeAccount.email)
    : null;
  const currentOperatorScopeRef = useRef<string | null>(operatorScopeId);
  const operatorScopeGenerationRef = useRef(0);
  const dailyBriefingRequestGenerationRef = useRef(0);
  const aiChatRequestGenerationRef = useRef(0);
  const aiChatInFlightRef = useRef(false);
  /** In-flight streaming chat request (`api:streamAIChat`), cancelled by New Chat. */
  const aiChatStreamRequestRef = useRef<string | null>(null);
  /** Assistant message currently receiving streamed text. */
  const [aiStreamingMessageId, setAiStreamingMessageId] = useState<string | null>(null);
  const autoRefreshInFlightRef = useRef<string | null>(null);
  const lastAutoRefreshAttemptRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (currentOperatorScopeRef.current === operatorScopeId) return;
    currentOperatorScopeRef.current = operatorScopeId;
    operatorScopeGenerationRef.current += 1;
    dailyBriefingRequestGenerationRef.current += 1;
    autoRefreshInFlightRef.current = null;
    lastAutoRefreshAttemptRef.current = null;
  }, [operatorScopeId]);

  // Sync provider and model from settings on load/change
  useEffect(() => {
    if (!settings?.ai) return;
    setAiProviderState(current => {
      if (current === settings.ai.provider) return current;
      setAiModel('');
      setAiProviderDesc(null);
      return settings.ai.provider;
    });
  }, [settings?.ai?.provider]);

  const setAiProvider = useCallback((pref: AIProviderPreference) => {
    setAiProviderState(pref);
    setAiModel('');
    setAiProviderDesc(null);
  }, []);

  // Credential readiness is per account so restored Unified queues cannot
  // accidentally treat every remote action as connected.
  useEffect(() => {
    let active = true;
    const connectedAccounts = accounts.filter(account => account.email && account.id !== 'unified');
    void Promise.all(connectedAccounts.map(async account => [
      account.email.trim().toLowerCase(),
      await window.electronAPI.verifyTokenExists(account.email),
    ] as const)).then(entries => {
      if (active) setCredentialsValidByAccount(Object.fromEntries(entries));
    }).catch(error => {
      console.warn('Failed to verify account credentials for Operator Home:', error);
      if (active) setCredentialsValidByAccount({});
    });
    return () => {
      active = false;
    };
  }, [accounts]);

  // Each account (and Unified) owns an independent durable Operator Home
  // snapshot. Clear old-scope state before async restore to prevent cross-account
  // persistence when the account selector changes quickly.
  useEffect(() => {
    let active = true;
    const scopeGeneration = operatorScopeGenerationRef.current;
    setLoadedOperatorScope(null);
    setAgentPlan(null);
    setSelectedAgentPlanItemIds(new Set());
    setDailyBriefing(null);
    setLastAutoRefreshWindow(null);
    setDailyBriefingLoading(false);
    setAiPanelLoading(false);
    if (!operatorScopeId) return () => {
      active = false;
    };

    const restore = async () => {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const snapshot = await window.electronAPI.getOperatorHomeState(operatorScopeId);
          if (!active
            || currentOperatorScopeRef.current !== operatorScopeId
            || operatorScopeGenerationRef.current !== scopeGeneration) return;
          setAgentPlan(snapshot?.agentPlan || null);
          setSelectedAgentPlanItemIds(new Set(snapshot?.selectedAgentPlanItemIds || []));
          setDailyBriefing(snapshot?.dailyBriefing || null);
          setLastAutoRefreshWindow(snapshot?.lastAutoRefreshWindow || null);
          setLoadedOperatorScope(operatorScopeId);
          return;
        } catch (error) {
          if (!active
            || currentOperatorScopeRef.current !== operatorScopeId
            || operatorScopeGenerationRef.current !== scopeGeneration) return;
          if (attempt === 3) {
            // Keep the scope unhydrated so the autosave effect cannot replace a
            // durable snapshot with the cleared in-memory defaults.
            console.error('Failed to restore Operator Home state:', error);
            return;
          }
          await new Promise(resolve => globalThis.setTimeout(resolve, attempt * 200));
        }
      }
    };
    void restore();

    return () => {
      active = false;
    };
  }, [operatorScopeId]);

  // Persist all review decisions and briefing dismissals after hydration. A
  // short debounce coalesces plan and selection changes from the same action.
  useEffect(() => {
    if (!operatorScopeId || loadedOperatorScope !== operatorScopeId) return;
    const timeout = globalThis.setTimeout(() => {
      void window.electronAPI.saveOperatorHomeState({
        scopeId: operatorScopeId,
        agentPlan: rawAgentPlan,
        selectedAgentPlanItemIds: Array.from(selectedAgentPlanItemIds),
        dailyBriefing,
        lastAutoRefreshWindow,
        updatedAt: new Date().toISOString(),
      }).catch(error => {
        console.error('Failed to persist Operator Home state:', error);
      });
    }, 120);
    return () => globalThis.clearTimeout(timeout);
  }, [rawAgentPlan, dailyBriefing, lastAutoRefreshWindow, loadedOperatorScope, operatorScopeId, selectedAgentPlanItemIds]);

  // Resolve active AI provider descriptors
  // Re-read when the panel opens too: a key added in Settings must replace the
  // "Add a model" line without restarting the app.
  useEffect(() => {
    let active = true;
    window.electronAPI.getAIProviderDescriptor(aiProvider).then(desc => {
      if (active) setAiProviderDesc(desc);
    }).catch(error => console.warn('Could not read the AI provider descriptor:', error));
    return () => {
      active = false;
    };
  }, [aiProvider, aiPanelOpen]);

  const [aiRequestFailure, setAiRequestFailure] = useState<AIRequestFailure | null>(null);
  const [pendingAIRetry, setPendingAIRetry] = useState<AIQuestion | null>(null);

  const reportAIRequestFailure = (error: unknown, failedUserMessageId: string, retry: AIQuestion) => {
    // Raw (redacted) detail for the developer console only; the main process
    // writes the full failure to the system log (Settings → Privacy & data → Diagnostics).
    console.error('AI request failed:', formatAIUserError(error));
    const messageId = crypto.randomUUID();
    setActiveAIMessages(prev => [...prev, { id: messageId, role: 'system', text: `${isMailAccessError(error) ? MAIL_ACCESS_CHANGED_MESSAGE : AI_UNREACHABLE_MESSAGE}.` }]);
    setAiRequestFailure({ messageId, removeMessageIds: [failedUserMessageId], retry });
  };

  const aiRequestFailureRef = useRef<AIRequestFailure | null>(null);
  aiRequestFailureRef.current = aiRequestFailure;

  const retryLastAIRequest = useCallback(() => {
    const failure = aiRequestFailureRef.current;
    if (!failure || aiChatInFlightRef.current) return;
    const removed = new Set([failure.messageId, ...failure.removeMessageIds]);
    setActiveAIMessages(prev => prev.filter(message => !removed.has(message.id)));
    setAiRequestFailure(null);
    setPendingAIRetry(failure.retry);
  }, []);

  const loadAIConversations = useCallback(async () => {
    if (!settings.ai.savePromptHistory) {
      setAiConversations([]);
      return;
    }
    if (!activeAccount) return;
    if (activeAccount.id === 'unified') {
      const allConvs: AIConversation[] = [];
      for (const acc of accounts) {
        const list = await window.electronAPI.listConversations(acc.email);
        allConvs.push(...list);
      }
      allConvs.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      setAiConversations(allConvs);
    } else {
      const list = await window.electronAPI.listConversations(activeAccount.email);
      setAiConversations(list);
    }
  }, [activeAccount, accounts, settings.ai.savePromptHistory]);

  useEffect(() => {
    loadAIConversations();
  }, [loadAIConversations]);

  const cancelChatStream = () => {
    const requestId = aiChatStreamRequestRef.current;
    aiChatStreamRequestRef.current = null;
    setAiStreamingMessageId(null);
    chatStream.clear();
    if (requestId) void window.electronAPI.cancelAI(requestId).catch(() => undefined);
  };

  /** Stops the request in flight; its answer, if it still comes, is ignored. */
  const abandonChatRequest = () => {
    cancelChatStream();
    aiChatRequestGenerationRef.current += 1;
    aiChatInFlightRef.current = false;
    setAiPanelLoading(false);
    setAiRequestFailure(null);
    setPendingAIRetry(null);
  };

  // An answer is shown only next to what it was made from. Another
  // conversation, account or permission gets its own transcript; coming back
  // (after opening a source, say) brings the earlier one back.
  const mailOnScreen = useShellState(state => conversationOnScreen(workspaceView, state));
  const askScopeThread = askableThread(openedThread, mailOnScreen);
  const [scopeChoice, setScopeChoice] = useState<AskScopeChoice | null>(null);
  const scopeKind = resolveAskScope(askScopeThread, scopeChoice);
  const askThread = scopeKind === 'thread' ? askScopeThread : null;
  const askAccess = resolveAskAccess({ settings, accounts, activeAccount, openedThread: askThread });
  const askScope = askScopeKey(operatorScopeId, askThread, askAccess);
  const setAskScope = (scope: AskScopeKind, thread: MailThread | null = askScopeThread) => {
    if (thread) setScopeChoice({ threadKey: askThreadKey(thread), scope });
  };
  // Leaving the conversation ends the choice made for it; a look at Calendar does not.
  const openedKey = openedThread ? askThreadKey(openedThread) : null;
  useEffect(() => {
    setScopeChoice(choice => (choice && choice.threadKey !== openedKey ? null : choice));
  }, [openedKey]);
  /** The question on its way, handed back when the person stops it. */
  const askedRef = useRef<{ question: AIQuestion; before: AskTranscript } | null>(null);
  const askScopeRef = useRef(askScope);
  const keptTranscriptsRef = useRef(new Map<string, AskTranscript>());
  const transcriptRef = useRef<AskTranscript>({ conversation: null, messages: [] });
  transcriptRef.current = { conversation: activeAIConversation, messages: activeAIMessages };
  useLayoutEffect(() => {
    if (askScopeRef.current === askScope) return;
    const next = switchTranscript(keptTranscriptsRef.current, { key: askScopeRef.current, transcript: transcriptRef.current }, askScope);
    askScopeRef.current = askScope;
    abandonChatRequest();
    askedRef.current = null;
    setActiveAIConversation(next.conversation);
    setActiveAIMessages(next.messages);
    // Everything else here is a ref or a state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askScope]);

  const stopAIRequest = (): string | null => {
    const asked = askedRef.current;
    if (!aiChatInFlightRef.current || !asked) return null;
    askedRef.current = null;
    abandonChatRequest();
    setActiveAIConversation(asked.before.conversation);
    setActiveAIMessages(asked.before.messages);
    return asked.question.label;
  };

  const startNewAIConversation = () => {
    abandonChatRequest();
    setActiveAIConversation(null);
    setActiveAIMessages([]);
  };

  const anyBlocked = anyAccountBlocksAI(settings, accounts);
  const fitsScope = (conv: AIConversation) => savedChatFitsScope(conv, askThread, askAccess, anyBlocked);
  const askHistory = aiConversations.filter(fitsScope);

  const selectAIConversation = async (conv: AIConversation) => {
    if (!fitsScope(conv)) return;
    const scopeId = operatorScopeId;
    const scopeGeneration = operatorScopeGenerationRef.current;
    const requestGeneration = ++aiChatRequestGenerationRef.current;
    cancelChatStream();
    aiChatInFlightRef.current = false;
    setAiPanelLoading(false);
    setAiRequestFailure(null);
    const msgs = await window.electronAPI.getConversationMessages(conv.id);
    if (scopeId !== currentOperatorScopeRef.current
      || scopeGeneration !== operatorScopeGenerationRef.current
      || requestGeneration !== aiChatRequestGenerationRef.current) return;
    if (!savedChatSourcesAllowed(msgs, askAccess)) {
      emitToast({ type: 'info', message: 'This chat used mail from an account AI may not read here.' });
      return;
    }
    setActiveAIConversation(conv);
    setActiveAIMessages(msgs);
  };

  const askModel = async ({ label, instruction, aboutThread, isReply = false }: AIQuestion) => {
    if (!activeAccount || !operatorScopeId || aiChatInFlightRef.current) return;
    // The panel says why and links to the account's setting; nothing is sent.
    if (askAccess.status !== 'ready') {
      setAiPanelOpen(true);
      return;
    }
    // A question about a conversation is only ever asked in that conversation's scope.
    if (aboutThread && !askThread) return;
    const thread = aboutThread ? askThread : null;
    const threadMessages = messagesOfThread(thread, openedThreadMessages);
    if (thread && threadMessages.length === 0) {
      emitToast({ type: 'info', message: 'This conversation is still loading. Ask again in a moment.' });
      return;
    }

    const requestToken: OperatorRequestToken = {
      scopeId: operatorScopeId,
      scopeGeneration: operatorScopeGenerationRef.current,
      requestGeneration: ++aiChatRequestGenerationRef.current,
    };
    const requestIsCurrent = () => isOperatorRequestCurrent(
      requestToken,
      currentOperatorScopeRef.current,
      operatorScopeGenerationRef.current,
      aiChatRequestGenerationRef.current,
    );

    const start = performance.now();
    aiChatInFlightRef.current = true;
    askedRef.current = {
      question: { label, instruction, aboutThread, isReply },
      before: { conversation: activeAIConversation, messages: activeAIMessages },
    };
    setAiPanelLoading(true);
    setAiRequestFailure(null);

    const userMsg: AIChatMessage = { id: crypto.randomUUID(), role: 'user', text: label };
    const targetThreadId = thread?.id || null;
    const targetAccountId = thread?.accountId
      ?? (activeAccount.id === 'unified' ? askAccess.accountIds[0] ?? accounts[0]?.email : activeAccount.email);
    // A reopened chat of unknown origin is dropped once any account is blocked.
    const canReuseConversation = (activeAIConversation?.threadId || null) === targetThreadId
      && activeAIConversation?.accountId === targetAccountId
      && !(anyBlocked && !activeAIConversation.scopeAccountIds?.length);
    const pending = [...(canReuseConversation ? activeAIMessages : []), userMsg];
    setActiveAIMessages(pending);

    let conv = canReuseConversation && activeAIConversation
      ? { ...activeAIConversation, scopeAccountIds: extendedChatScope(activeAIConversation, askAccess.accountIds) }
      : null;
    if (conv) setActiveAIConversation(conv);
    else {
      conv = {
        id: crypto.randomUUID(),
        title: label.substring(0, 30),
        accountId: targetAccountId,
        threadId: targetThreadId,
        threadSubject: thread?.subject || null,
        scopeAccountIds: [...askAccess.accountIds],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      setActiveAIConversation(conv);
    }

    const chatModel = resolveAIModelForPurpose('interactive', {
      interactiveModel: settings.ai.globalDefaultModel,
    }, aiModel);
    const request = {
      action: 'chat',
      context: thread
        ? buildAskThreadContext(thread, threadMessages, settings.ai)
        : 'No conversation is open. Answer from the instruction, the conversation history and the tools.',
      conversationHistory: pending,
      userInstruction: instruction,
      // The main process checks this account's permission again.
      ...(thread ? { mailScope: { accountId: thread.accountId, threadId: thread.id } } : {}),
    };
    const assistantId = crypto.randomUUID();

    try {
      let response: { text: string; sources?: MailboxSearchSource[] };
      // A question about the open conversation streams. Mailbox questions and
      // external tools use the tool-calling path, which does not.
      if (thread && !settings.ai.externalToolsEnabled) {
        const requestId = crypto.randomUUID();
        aiChatStreamRequestRef.current = requestId;
        setAiStreamingMessageId(assistantId);
        chatStream.start(assistantId);
        let streamedText = '';
        // Deltas go to the separate chat stream store (one publish per frame),
        // not the global store: the finished answer is committed once below.
        const unsubscribe = window.electronAPI.onAIStream(event => {
          if (event.requestId !== requestId || !event.delta || !requestIsCurrent()) return;
          streamedText += event.delta;
          chatStream.update(assistantId, streamedText);
        });
        try {
          const streamed = await window.electronAPI.streamAIChat(requestId, request, aiProvider, chatModel);
          if (streamed.cancelled) return;
          response = { text: streamed.text };
        } finally {
          unsubscribe();
          if (aiChatStreamRequestRef.current === requestId) {
            aiChatStreamRequestRef.current = null;
            setAiStreamingMessageId(null);
            chatStream.clear();
          }
        }
      } else {
        response = await withAIRequestTimeout(window.electronAPI.completeAI({
          ...request,
          toolPolicy: askToolPolicy(thread ? 'thread' : 'mailbox', askAccess, settings.ai.externalToolsEnabled),
        }, aiProvider, chatModel));
      }
      if (!requestIsCurrent()) return;

      askedRef.current = null;
      const assistantMsg: AIChatMessage = { id: assistantId, role: 'assistant', text: response.text, sources: response.sources };
      noteAnswer(assistantMsg, { lastMessageId: threadMessages.at(-1)?.id ?? null, isReply });
      const finalMsgs = [...pending, assistantMsg];
      setActiveAIMessages(finalMsgs);
      if (settings.ai.savePromptHistory) {
        await window.electronAPI.saveConversation(conv, finalMsgs);
        if (!requestIsCurrent()) return;
        loadAIConversations();
      }

      setSpeedProof((prev: SpeedProof) => ({
        ...prev,
        aiMs: Math.round(performance.now() - start)
      }));
    } catch (e) {
      if (!requestIsCurrent()) return;
      reportAIRequestFailure(e, userMsg.id, { label, instruction, aboutThread, isReply });
    } finally {
      if (requestIsCurrent()) {
        askedRef.current = null;
        aiChatInFlightRef.current = false;
        setAiPanelLoading(false);
      }
    }
  };

  const sendAIMessage = (text: string) => askModel({ label: text, instruction: text, aboutThread: Boolean(askThread) });

  // Questions from outside the panel. They wait in state, so a conversation
  // opened in the same event is known and the chosen scope's transcript is in
  // place before anything is asked.
  const [pendingAsk, setPendingAsk] = useState<{
    scope?: AskScopeKind; question: AIQuestion | null; forKey?: string | null;
    /** A prepared instruction: it keeps its own `aboutThread`. */
    prepared?: boolean;
  } | null>(null);
  const [askRequestCount, setAskRequestCount] = useState(0);
  const [askUnsentText, setAskUnsentText] = useState<string | null>(null);
  const clearAskUnsentText = useCallback(() => setAskUnsentText(null), []);
  const requestAsk = useCallback(({ scope, text }: AskRequest) => {
    const question = text?.trim();
    setAiPanelOpen(true);
    setAskRequestCount(count => count + 1);
    setPendingAsk({ scope, question: question ? { label: question, instruction: question, aboutThread: false } : null });
  }, []);
  useEffect(() => onMailboxQuestion(text => requestAsk({ scope: 'mailbox', text })), [requestAsk]);
  const scopeThreadKey = askScopeThread ? askThreadKey(askScopeThread) : null;
  useEffect(() => {
    if (!pendingAsk) return;
    const wanted: AskScopeKind = askScopeThread ? pendingAsk.scope ?? scopeKind : 'mailbox';
    // The person moved on before the question could be asked.
    if (pendingAsk.forKey !== undefined && (pendingAsk.forKey !== scopeThreadKey || !aiPanelOpen)) {
      setPendingAsk(null);
      return;
    }
    if (wanted !== scopeKind) {
      setAskScope(wanted);
      setPendingAsk({ ...pendingAsk, scope: wanted, forKey: scopeThreadKey });
      return;
    }
    const { question } = pendingAsk;
    if (!question) { setPendingAsk(null); return; }
    if (askAccess.status === 'ready') {
      // Asked about a conversation that is not on screen: the person decides whether all mail is meant.
      if (pendingAsk.scope === 'thread' && !askScopeThread) {
        setPendingAsk(null);
        setAskUnsentText(question.label);
        return;
      }
      const loading = askThread && messagesOfThread(askThread, openedThreadMessages).length === 0;
      if (loading && openedThreadMessagesStatus !== 'ready') {
        if (pendingAsk.forKey === undefined) setPendingAsk({ ...pendingAsk, scope: wanted, forKey: scopeThreadKey });
        return;
      }
      if (aiChatInFlightRef.current || loading) {
        setPendingAsk(null);
        setAskUnsentText(question.label);
        return;
      }
    }
    setPendingAsk(null);
    void askModel({ ...question, aboutThread: pendingAsk.prepared ? question.aboutThread : wanted === 'thread' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAsk, scopeKind, scopeThreadKey, aiPanelOpen, openedThreadMessages, openedThreadMessagesStatus]);

  const agentPlanActionPreview = useCallback((item: AgentPlanItem): AgentPlanActionPreview => {
    const isSelected = selectedAgentPlanItemIds.has(item.id);
    const threadExists = threads.some(thread => thread.accountId === item.accountId && thread.id === item.threadId);
    const normalizedItemAccountId = item.accountId.trim().toLowerCase();
    const accountLabels = labelDefinitions.filter(label => label.accountId.trim().toLowerCase() === normalizedItemAccountId);
    const targetLabelExists = Boolean(item.payload?.labelId)
      && accountLabels.some(label => label.id === item.payload?.labelId);
    const scope: AgentPlanActionPreview['scope'] =
      item.action === 'markRead' || item.action === 'archive' || item.action === 'applyLabel' || item.action === 'unsubscribe'
        ? 'gmail'
        : item.action === 'openThread'
          ? 'focus'
          : 'local';

    let eligibility: AgentPlanActionPreview['eligibility'] = 'ready';
    if (!threadExists) {
      eligibility = 'threadMissing';
    } else if (item.action === 'applyLabel' && (
      !item.payload?.labelId
      || !targetLabelExists
    )) {
      eligibility = 'labelMissing';
    } else if (scope === 'gmail' && credentialsValidByAccount[normalizedItemAccountId] !== true) {
      eligibility = 'requiresReconnect';
    } else if (scope === 'focus') {
      eligibility = 'focusOnly';
    }

    return {
      itemId: item.id,
      action: item.action,
      isSelected,
      eligibility,
      scope,
      selectionPolicy: item.selectionPolicy,
      riskLevel: item.riskLevel,
    };
  }, [credentialsValidByAccount, labelDefinitions, selectedAgentPlanItemIds, threads]);

  const agentPlanQueueReadiness: AgentPlanQueueReadiness | null = (() => {
    if (!agentPlan) return null;
    const selected = agentPlan.items
      .map(item => ({ item, preview: agentPlanActionPreview(item) }))
      .filter(({ preview }) => selectedAgentPlanItemIds.has(preview.itemId));
    if (selected.length === 0) return null;

    const executable = selected.filter(({ item, preview }) => (
      preview.eligibility === 'ready' && item.selectionPolicy !== 'manualOnly'
    ));
    const blocked = selected.length - executable.length;
    const gmailCount = executable.filter(({ preview }) => preview.scope === 'gmail').length;
    const localCount = executable.filter(({ preview }) => preview.scope === 'local').length;
    const focusCount = selected.filter(({ preview }) => preview.scope === 'focus').length;
    const parts: string[] = [];
    if (gmailCount > 0) parts.push(`${gmailCount} Gmail action${gmailCount === 1 ? '' : 's'} ready`);
    if (localCount > 0) parts.push(`${localCount} local action${localCount === 1 ? '' : 's'} ready`);
    if (focusCount > 0) parts.push(`${focusCount} focus-only`);
    if (blocked > 0) parts.push(`${blocked} blocked`);

    return {
      summary: parts.join(' · '),
      level: blocked > 0 ? 'warning' : 'ready',
      executableActionCount: executable.length,
      blockedActionCount: blocked,
      canApplySelected: executable.length > 0,
      applyButtonTitle: executable.length > 0 ? `Approve ${executable.length}` : 'Approve 0',
    };
  })();

  const toggleAgentPlanItemSelection = (itemId: string) => {
    setSelectedAgentPlanItemIds(prev => {
      const copy = new Set(prev);
      if (copy.has(itemId)) {
        copy.delete(itemId);
      } else {
        copy.add(itemId);
      }
      return copy;
    });
  };

  const selectAllApplicableAgentPlanItems = () => {
    if (!agentPlan) return;
    const applicableIds = agentPlan.items
      .filter(item => item.action !== 'openThread')
      // manualOnly items (draft replies, unsubscribe) must be approved one by
      // one and never get swept into a bulk selection.
      .filter(item => item.selectionPolicy !== 'manualOnly')
      .filter(item => agentPlanActionPreview(item).eligibility === 'ready')
      .map(item => item.id);
    setSelectedAgentPlanItemIds(new Set(applicableIds));
  };

  const clearAgentPlanSelection = () => {
    setSelectedAgentPlanItemIds(new Set());
  };

  const rejectAgentPlanItem = (itemId: string) => {
    setSelectedAgentPlanItemIds(prev => {
      const copy = new Set(prev);
      copy.delete(itemId);
      return copy;
    });
    setAgentPlan(prev => {
      if (!prev) return null;
      const items = prev.items.filter(item => item.id !== itemId);
      return {
        ...prev,
        items,
        coverage: {
          ...prev.coverage,
          proposedActionCount: items.length,
        },
      };
    });
  };

  const payloadForAgentPlanItem = (item: AgentPlanItem, extra: Record<string, unknown> = {}) => JSON.stringify({
    source: 'agentReviewQueue',
    accountId: item.accountId,
    planId: agentPlan?.id || null,
    itemId: item.id,
    action: item.action,
    riskLevel: item.riskLevel,
    confidence: item.confidence,
    reason: item.reason,
    citation: {
      messageId: item.citation.messageId || null,
      evidence: item.citation.evidence,
    },
    provenance: item.provenance || null,
    sourceSnapshot: item.sourceSnapshot || null,
    ...(item.provenance?.origin === 'aiAssistant'
      && (item.action === 'archive' || item.action === 'applyLabel' || item.action === 'setReminder')
      ? { proposalValidationItem: item }
      : {}),
    ...extra,
  });

  // Read after the awaits of an approval, so a reply started meanwhile counts.
  const replyDraftsRef = useRef(replyDrafts);
  replyDraftsRef.current = replyDrafts;

  const latestMessageForAgentItem = async (item: AgentPlanItem): Promise<MailMessage | null> => {
    const messages = await window.electronAPI.listMessagesForThread(item.accountId, item.threadId);
    return (item.payload?.sourceMessageId
      ? messages.find(message => message.id === item.payload?.sourceMessageId)
      : null)
      || [...messages].sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt)).at(-1)
      || null;
  };

  const applyAgentPlanItem = async (item: AgentPlanItem) => {
    const thread = threads.find(thread => thread.accountId === item.accountId && thread.id === item.threadId);
    if (!thread) {
      emitToast({ type: 'warning', message: 'Source thread is no longer in the local cache.' });
      return;
    }

    const preview = agentPlanActionPreview(item);
    if (preview.eligibility === 'requiresReconnect') {
      emitToast({ type: 'warning', message: 'Reconnect Gmail before approving this remote action.' });
      return;
    }
    if (preview.eligibility === 'labelMissing') {
      emitToast({ type: 'warning', message: 'Choose a label before approving this action.' });
      return;
    }
    if (item.provenance?.origin === 'aiAssistant') {
      const validation = await window.electronAPI.validateAgentActionProposal(item);
      if (!validation.valid) {
        emitToast({ type: 'warning', message: validation.message });
        return;
      }
    }

    try {
      let accepted = true;
      if (item.action === 'openThread') {
        await openThread(thread);
      } else if (item.action === 'markRead') {
        accepted = (await executeMailAction('markRead', item.threadId, null, undefined, payloadForAgentPlanItem(item))).accepted;
      } else if (item.action === 'archive') {
        accepted = (await executeMailAction('markDone', item.threadId, null, undefined, payloadForAgentPlanItem(item))).accepted;
      } else if (item.action === 'setReminder') {
        const reminderAt = item.payload?.reminderAt || (() => {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          tomorrow.setHours(9, 0, 0, 0);
          return tomorrow.toISOString();
        })();
        accepted = (await executeMailAction('setReminder', item.threadId, null, undefined, payloadForAgentPlanItem(item, { reminderAt }))).accepted;
      } else if (item.action === 'applyLabel') {
        accepted = (await executeMailAction(
          'applyLabel',
          item.threadId,
          null,
          undefined,
          payloadForAgentPlanItem(item, { labelId: item.payload?.labelId || null })
        )).accepted;
      } else if (item.action === 'unsubscribe') {
        accepted = (await executeMailAction(
          'unsubscribeSender',
          item.threadId,
          null,
          // Forward the reviewed message id so the main process executes exactly
          // the unsubscribe method that was shown at approval time.
          async (actionId: string) => window.electronAPI.unsubscribeThread(
            item.accountId,
            item.threadId,
            actionId,
            item.payload?.sourceMessageId || undefined,
          ),
          payloadForAgentPlanItem(item, { accountId: item.accountId })
        )).accepted;
      } else if (item.action === 'draftReply') {
        const sourceMessage = await latestMessageForAgentItem(item);
        if (!sourceMessage) {
          emitToast({ type: 'warning', message: 'No source message found for this plan item.' });
          return;
        }
        await openThread(thread);
        const { draft, kept } = openSuggestedReply(replyDraftsRef.current, sourceMessage, item.payload?.bodyPlain || '');
        if (kept) {
          emitToast({ type: 'info', message: 'You already have a reply here. It was opened unchanged.' });
          return;
        }
        if (draft) {
          accepted = (await executeMailAction(
            'applyAIDraftPreview',
            item.threadId,
            draft.id,
            async () => null,
            payloadForAgentPlanItem(item, { draftId: draft.id })
          )).accepted;
        }
      }
      if (!accepted) return;
    } catch (error) {
      emitToast({
        type: 'warning',
        message: mailActionFailureMessage(error),
      });
      return;
    }

    rejectAgentPlanItem(item.id);
  };

  const applySelectedAgentPlanItems = async () => {
    if (!agentPlan || selectedAgentPlanItemIds.size === 0) return;
    const executableItems = agentPlan.items.filter(item => (
      selectedAgentPlanItemIds.has(item.id)
      && item.selectionPolicy !== 'manualOnly'
      && agentPlanActionPreview(item).eligibility === 'ready'
    ));

    for (const item of executableItems) {
      await applyAgentPlanItem(item);
    }
    setSelectedAgentPlanItemIds(new Set());
  };

  const addDailyBriefingItemToAgentPlan = (item: DailyBriefingItem, labelId?: string | null) => {
    if (!dailyBriefing) return;
    const nextItem = buildAgentPlanFromDailyBriefingItem({ briefing: dailyBriefing, item, labelId }).items[0];
    if (nextItem.action === 'applyLabel' && !settings.ai.suggestLabels) {
      emitToast({ type: 'info', message: 'Label suggestions are disabled in AI settings.' });
      return;
    }
    if (nextItem.action === 'archive' && !settings.ai.suggestAutoArchive) {
      emitToast({ type: 'info', message: 'Auto-archive suggestions are disabled in AI settings.' });
      return;
    }
    setAgentPlan(prev => mergeAgentPlanItem(prev, nextItem));
    setSelectedAgentPlanItemIds(prev => {
      const next = new Set(prev);
      if (nextItem.selectionPolicy === 'autoSelected') next.add(nextItem.id);
      return next;
    });
    setAiPanelOpen(true);
    emitToast({ type: 'success', message: 'Added to Agent Review Queue.' });
  };

  const addAgentPlanItems = (items: AgentPlanItem[]) => {
    if (items.length === 0) return;
    setAgentPlan(prev => items.reduce((acc, item) => mergeAgentPlanItem(acc, item), prev));
    setSelectedAgentPlanItemIds(prev => {
      const next = new Set(prev);
      for (const item of items) {
        if (item.selectionPolicy === 'autoSelected') next.add(item.id);
      }
      return next;
    });
    setAiPanelOpen(true);
  };

  const runAIInstruction = async ({ label, instruction, requiresThread, isReply }: {
    label: string;
    instruction: string;
    requiresThread: boolean;
    isReply?: boolean;
  }) => {
    setAiPanelOpen(true);
    if (!activeAccount || !operatorScopeId) {
      emitToast({ type: 'warning', message: 'Connect an account before using AI actions.' });
      return;
    }
    if (requiresThread && !askScopeThread) {
      emitToast({ type: 'warning', message: 'Open a conversation before running this AI shortcut.' });
      return;
    }
    const notes = settings.ai.personalizationNotes ? `\nPersonalization notes: ${settings.ai.personalizationNotes}` : '';
    const question: AIQuestion = { label, instruction: `${instruction}${notes}`, aboutThread: requiresThread, isReply };
    if (requiresThread && !askThread) {
      setAskScope('thread');
      setPendingAsk({ scope: 'thread', question, prepared: true, forKey: scopeThreadKey });
      return;
    }
    if (!requiresThread && askThread) {
      setAskScope('mailbox');
      setPendingAsk({ scope: 'mailbox', question, prepared: true, forKey: scopeThreadKey });
      return;
    }
    await askModel(question);
  };

  const runAIAction = async (action: AIAction) => {
    // The triage queue ('queue') had no screen left; nothing to run.
    if (action === 'queue') return;

    if (action === 'translate' && !settings.ai.translationEnabled) {
      emitToast({ type: 'info', message: 'Translation is disabled in AI settings.' });
      return;
    }

    const tone = `Use a ${settings.ai.replyTone} tone.`;
    const prompts: Record<Exclude<AIAction, 'queue'>, { label: string; instruction: string }> = {
      summarize: { label: 'Summarize this conversation', instruction: 'Summarize this email thread in 3-5 crisp bullet points, then a single "Next step:" line.' },
      draftReply: { label: 'Draft a reply', instruction: `Write a complete reply to the latest message in this thread. ${tone} Return only the email body, no preamble or subject.` },
      rewrite: { label: 'Rewrite for clarity', instruction: `Rewrite the latest message to be clearer, well-structured, and polished. ${tone} Return only the rewritten text.` },
      translate: { label: 'Translate to English', instruction: 'Translate the latest message of this thread into clear English. If it is already English, return clear formal English. Return only the translation.' },
    };
    const cfg = prompts[action];
    await runAIInstruction({
      label: cfg.label,
      instruction: cfg.instruction,
      requiresThread: true,
      isReply: action === 'draftReply',
    });
  };

  const runAIPromptShortcut = async (shortcut: AIPromptShortcut) => {
    await runAIInstruction({
      label: shortcut.title,
      instruction: shortcut.instruction,
      requiresThread: shortcut.requiresThread,
    });
  };

  const runDailyBriefing = useCallback(async (
    options: DailyBriefingBuildOptions = {},
    behavior: { openPanel?: boolean; silent?: boolean; preserveOnError?: boolean; autoRefreshWindowKey?: string } = {}
  ): Promise<boolean> => {
    if (behavior.openPanel !== false) {
      setAiPanelOpen(true);
    }
    if (!activeAccount || !operatorScopeId) {
      setDailyBriefing(null);
      emitToast({ type: 'warning', message: 'Connect an account before building a daily briefing.' });
      return false;
    }
    if (!settings.ai.dailyBriefing.enabled) {
      setDailyBriefing(null);
      emitToast({ type: 'info', message: 'Daily Briefing is disabled in AI settings.' });
      return false;
    }

    const requestToken: OperatorRequestToken = {
      scopeId: operatorScopeId,
      scopeGeneration: operatorScopeGenerationRef.current,
      requestGeneration: ++dailyBriefingRequestGenerationRef.current,
    };
    const requestIsCurrent = () => isOperatorRequestCurrent(
      requestToken,
      currentOperatorScopeRef.current,
      operatorScopeGenerationRef.current,
      dailyBriefingRequestGenerationRef.current,
    );
    const targetAccounts = activeAccount.id === 'unified' ? [...accounts] : [activeAccount];
    setDailyBriefingLoading(true);
    const start = performance.now();
    try {
      const briefingSettings = normalizeDailyBriefingSettings({ ...settings.ai.dailyBriefing, ...options });
      const requestOptions: DailyBriefingBuildOptions = {
        ...briefingSettings,
        nowIso: options.nowIso || new Date().toISOString(),
      };
      const briefings = await Promise.all(
        targetAccounts
          .filter(account => account.email)
          .map(account => withAIRequestTimeout(window.electronAPI.buildDailyBriefing(account.email, requestOptions)))
      );
      if (!requestIsCurrent()) return false;

      const briefing = activeAccount.id === 'unified'
        ? mergeDailyBriefings('unified', briefings, briefingSettings)
        : briefings[0] || null;

      setDailyBriefing(briefing);
      setSpeedProof((prev: SpeedProof) => ({
        ...prev,
        aiMs: Math.round(performance.now() - start)
      }));
      if (behavior.autoRefreshWindowKey && briefing) {
        try {
          await window.electronAPI.finalizeOperatorHomeAutoRefreshWindow(
            operatorScopeId,
            behavior.autoRefreshWindowKey,
            briefing,
          );
          if (requestIsCurrent()) setLastAutoRefreshWindow(behavior.autoRefreshWindowKey);
        } catch (error) {
          console.warn('Failed to finalize Daily Briefing refresh window:', error);
        }
      }
      if (!requestIsCurrent()) return false;
      if (!behavior.silent) {
        emitToast({
          type: briefing && briefing.items.length > 0 ? 'success' : 'info',
          message: briefing && briefing.items.length > 0
            ? `Daily briefing ready with ${briefing.items.length} item${briefing.items.length === 1 ? '' : 's'}.`
            : 'Daily briefing found no current items.',
        });
      }
      return true;
    } catch (error) {
      if (!requestIsCurrent()) return false;
      console.error('Daily briefing failed:', error);
      if (!behavior.preserveOnError) setDailyBriefing(null);
      if (!behavior.silent) emitToast({ type: 'error', message: "Couldn't build the daily briefing. Details are in Settings → Privacy & data → Diagnostics." });
      return false;
    } finally {
      if (requestIsCurrent()) setDailyBriefingLoading(false);
    }
  }, [accounts, activeAccount, operatorScopeId, setSpeedProof, settings.ai.dailyBriefing]);

  // Refresh only after the matching Gmail sync has been persisted and the
  // renderer cache reloaded. The window is finalized by runDailyBriefing only
  // after a successful local build, so failures remain retryable on the next
  // successful sync completion. Semantic search stays off on this path.
  useEffect(() => {
    if (!operatorScopeId || loadedOperatorScope !== operatorScopeId) return;
    if (!activeAccount || !settings.ai.dailyBriefing.enabled) return;
    if (activeAccount.id === 'unified' && accounts.length === 0) return;
    if (!lastSuccessfulSync || dailyBriefingLoading) return;

    const targetAccountIds = (activeAccount.id === 'unified' ? accounts : [activeAccount])
      .map(account => account.email.trim().toLowerCase())
      .filter(Boolean);
    const completedAccountIds = new Set(lastSuccessfulSync.accountIds.map(accountId => accountId.trim().toLowerCase()));
    if (targetAccountIds.length === 0 || !targetAccountIds.every(accountId => completedAccountIds.has(accountId))) return;

    const now = new Date();
    const windowKey = dailyBriefingRefreshWindowKey(now, settings.ai.dailyBriefing.defaultReminderHour);
    if (lastAutoRefreshWindow === windowKey) return;
    const attemptKey = `${operatorScopeId}:${windowKey}:${lastSuccessfulSync.revision}`;
    if (autoRefreshInFlightRef.current || lastAutoRefreshAttemptRef.current === attemptKey) return;
    autoRefreshInFlightRef.current = attemptKey;
    lastAutoRefreshAttemptRef.current = attemptKey;

    void runDailyBriefing(
        { useSemanticSearch: false, nowIso: now.toISOString() },
        { openPanel: false, silent: true, preserveOnError: true, autoRefreshWindowKey: windowKey },
      ).finally(() => {
        if (autoRefreshInFlightRef.current === attemptKey) {
          autoRefreshInFlightRef.current = null;
        }
      });
  }, [
    accounts.length,
    activeAccount,
    dailyBriefingLoading,
    lastAutoRefreshWindow,
    lastSuccessfulSync,
    loadedOperatorScope,
    operatorScopeId,
    runDailyBriefing,
    settings.ai.dailyBriefing.defaultReminderHour,
    settings.ai.dailyBriefing.enabled,
  ]);

  const dismissDailyBriefingItem = (itemOrThreadId: DailyBriefingItem | string) => {
    const threadId = typeof itemOrThreadId === 'string' ? itemOrThreadId : itemOrThreadId.threadId;
    setDailyBriefing(prev => {
      if (!prev) return null;
      const items = prev.items.filter(item => item.threadId !== threadId);
      return {
        ...prev,
        items,
        coverage: {
          ...prev.coverage,
          includedItemCount: items.length,
        },
      };
    });
  };

  // Run a retry after the failed exchange was removed and this render's
  // closures see the trimmed conversation.
  useEffect(() => {
    if (!pendingAIRetry) return;
    const retry = pendingAIRetry;
    setPendingAIRetry(null);
    void askModel(retry);
    // Only a new retry request should trigger this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAIRetry]);

  return {
    askScope: scopeKind,
    askScopeThread,
    askThread,
    askAccess,
    setAskScope,
    requestAsk,
    askRequestCount,
    askUnsentText,
    clearAskUnsentText,
    stopAIRequest,
    askHistory,
    aiPanelOpen,
    setAiPanelOpen,
    aiRequestFailure,
    retryLastAIRequest,
    aiProvider,
    setAiProvider,
    aiProviderDesc,
    aiConversations,
    activeAIConversation,
    activeAIMessages,
    agentPlan,
    setAgentPlan,
    dailyBriefing,
    setDailyBriefing,
    dailyBriefingLoading,
    aiPanelLoading,
    aiStreamingMessageId,
    aiModel,
    setAiModel,
    selectedAgentPlanItemIds,
    agentPlanQueueReadiness,
    agentPlanActionPreview,
    startNewAIConversation,
    selectAIConversation,
    sendAIMessage,
    runAIAction,
    runAIPromptShortcut,
    runDailyBriefing,
    dismissDailyBriefingItem,
    addDailyBriefingItemToAgentPlan,
    addAgentPlanItems,
    toggleAgentPlanItemSelection,
    selectAllApplicableAgentPlanItems,
    clearAgentPlanSelection,
    applySelectedAgentPlanItems,
    applyAgentPlanItem,
    rejectAgentPlanItem,
    loadAIConversations
  };
}
