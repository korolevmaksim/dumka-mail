// Reading area for an open conversation: one toolbar, a scrolling column with
// the subject, banners, overview and messages, and the reply dock below.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { useAppStore } from '../../stores/AppStore';
import { useAgentPrep } from '../../stores/useAgentPrep';
import { useInviteRsvp } from '../../hooks/useInviteRsvp';
import { ThreadMessageList } from '../ThreadMessageList';
import { AgenticThreadPanel } from '../AgenticThreadPanel';
import { ThreadLabelMoveMenu } from '../ThreadLabelMoveMenu';
import { UnsubscribeConfirmSheet } from '../UnsubscribeConfirmSheet';
import type { MessageActions } from '../MessageCard';
import { goToSearch } from '../shell/navigation';
import { RawMessageModal } from './RawMessageModal';
import { FindBar } from './FindBar';
import { SUMMARY_ID, ThreadSummary, useInlineSummary } from './ThreadSummary';
import { ThreadHeader, threadTitle } from './ThreadHeader';
import { ReaderToolbar } from './ReaderToolbar';
import { ReaderBanners } from './ReaderBanners';
import { readerMenu } from './readerMenu';
import { ReplyDock, shortName } from './ReplyDock';
import { BRIEF_ID, Brief } from './Brief';
import { FOLLOW_UP_TEXT, replyWith } from './reply/answers';
import { useQuickReply } from './reply/useQuickReply';
import { READER_PANE_ID, scrollPaneTo, type SourceFocus } from './source/sourceFocus';
import { actionKeyHints, hintLabel } from '../../lib/actionKeyHints';
import { activeReplyDock } from '../../lib/replyDockBridge';
import { canDraftOnRequest, unloadedMessageId } from '../../lib/replyDockState';
import { useMessageJump } from '../../lib/messageJump';
import { closeSideTab, onShellRequest, requestShell, showContact, showSchedule, useShellState } from '../../lib/shellState';
import { listedAttachments, primaryAction } from '../../lib/threadHeader';
import { emitToast } from '../../lib/toastBus';
import { waitingInfo } from '../../lib/waiting';
import { messageCounterparty } from '../../../../shared/threadCounterparty';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { shortKey } from '../../../../shared/appKeymap';
import { isCalendarInviteAttachment } from '../../../../shared/calendar';
import { isAutomatedThread } from '../../../../shared/decision';
import { placeInInbox } from '../../../../shared/inboxGroups';
import { resolveInboxDecision } from '../../../../shared/inboxSections';
import { threadNeedsInviteAnswer } from '../../../../shared/inviteRsvp';
import { buildLabelTree, flattenLabelTree, labelDefinitionsForAccount, labelSearchQuery, userLabelsOfThread } from '../../../../shared/labels';
import { DUMKA_MUTED_LABEL_NAME, hasFutureReminder, threadHasLabel } from '../../../../shared/mailboxView';
import { unsubscribeTargetFromCandidate, type UnsubscribeTarget } from '../../../../shared/unsubscribeConfirm';
import type { MailMessage, MailThread } from '../../../../shared/types';
import './reader.css';

export function readerMaxWidth(option?: string): string {
  switch (option) {
    case 'full': return '100%';
    case 'wide': return '1000px';
    case 'narrow': return '600px';
    case 'standard':
    default:
      return '720px';
  }
}

export interface ThreadFindState {
  open: boolean;
  query: string;
  matchesCount: number;
  activeIndex: number;
  setQuery: (query: string) => void;
  next: () => void;
  prev: () => void;
  close: () => void;
}

interface ThreadReaderProps {
  thread: MailThread;
  readerReplacesList: boolean;
  find: ThreadFindState;
  onOpenReminder: (thread: MailThread) => void;
  onOpenMoveToSection: (thread: MailThread) => void;
}

const NO_MESSAGES: MailMessage[] = [];

export function ThreadReader({ thread, readerReplacesList, find, onOpenReminder, onOpenMoveToSection }: ThreadReaderProps) {
  const store = useAppStore();
  const storeRef = useRef(store);
  storeRef.current = store;
  const rsvp = useInviteRsvp();
  const agent = useAgentPrep();
  const sideTab = useShellState(state => state.sideTab);
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [unsubscribeTargets, setUnsubscribeTargets] = useState<UnsubscribeTarget[] | null>(null);
  const [unsubscribing, setUnsubscribing] = useState(false);
  const [rawMessageId, setRawMessageId] = useState<string | null>(null);
  const [focus, setFocus] = useState<SourceFocus | null>(null);
  const [preview, setPreview] = useState<{ messageId: string; quote: string } | null>(null);
  const [planning, setPlanning] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [titleVisible, setTitleVisible] = useState(true);
  const nonceRef = useRef(0);

  const threadKey = `${thread.accountId}:${thread.id}`;
  const messagesReady = store.openedThreadMessagesStatus === 'ready' && store.openedThreadMessagesKey === threadKey;
  const messages = useMemo(
    () => (messagesReady
      ? store.openedThreadMessages.filter(message => message.threadId === thread.id && message.accountId === thread.accountId)
      : NO_MESSAGES),
    [messagesReady, store.openedThreadMessages, thread.accountId, thread.id],
  );
  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const decision = store.decisionOfThread(thread) ?? resolveInboxDecision(
    thread,
    { accountEmail: thread.accountId, senderSections: store.senderSectionsFor(thread.accountId) },
    store.threadDecisions[thread.accountId]?.[thread.id],
  );

  const flow = useQuickReply(thread, lastMessage, decision.decision);
  const summary = useInlineSummary(thread, messages.length);

  const showSource = useCallback((messageId: string, quote: string | null) => {
    nonceRef.current += 1;
    setPreview(null);
    setFocus({ messageId, quote, nonce: nonceRef.current });
  }, []);
  const previewSource = useCallback((messageId: string, quote: string | null) => setPreview(quote ? { messageId, quote } : null), []);
  // Kept until the messages are loaded, then shown once.
  useMessageJump(thread.accountId, thread.id, messageId => showSource(messageId, null));
  const reportMissing = useCallback(() => {
    emitToast({ type: 'info', message: 'That message is not in this conversation on this computer.' });
  }, []);

  const revealElement = useCallback((id: string) => {
    requestAnimationFrame(() => {
      const element = document.getElementById(id);
      if (!element) return;
      scrollPaneTo(element);
      element.focus({ preventScroll: true });
    });
  }, []);
  const showBrief = useCallback(() => revealElement(BRIEF_ID), [revealElement]);

  const { deadline } = flow.requests;
  const marked = useMemo(() => {
    if (!lastMessage) return null;
    const quotes = [...(deadline ? [deadline.phrase] : []), ...flow.slots.map(slot => slot.phrase)];
    return quotes.length > 0 ? { messageId: lastMessage.id, quotes } : null;
  }, [deadline, flow.slots, lastMessage]);

  const showSummary = () => {
    if (!summary.show()) return false;
    revealElement(SUMMARY_ID);
    return true;
  };
  const showSummaryRef = useRef(showSummary);
  showSummaryRef.current = showSummary;
  useEffect(() => onShellRequest(request => (request.type === 'summarize' ? showSummaryRef.current() : false)), []);

  useEffect(() => {
    if (!labelMenuOpen) return;
    const close = () => setLabelMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [labelMenuOpen]);

  const userLabelNodes = useMemo(
    () => (labelMenuOpen ? flattenLabelTree(buildLabelTree(
      labelDefinitionsForAccount(store.labelDefinitions, thread.accountId).filter(label => label.type !== 'system'),
    )) : []),
    [labelMenuOpen, store.labelDefinitions, thread.accountId],
  );
  const labels = useMemo(() => userLabelsOfThread(thread, store.labelDefinitions, DUMKA_MUTED_LABEL_NAME), [store.labelDefinitions, thread]);
  const files = useMemo(() => {
    let count = 0;
    let newest: string | null = null;
    for (const message of messages) {
      const here = listedAttachments(message).filter(file => !isCalendarInviteAttachment(file)).length;
      if (here > 0) newest = message.id;
      count += here;
    }
    return { count, newest };
  }, [messages]);

  const inInbox = threadHasLabel(thread, 'INBOX');
  const needsAnswer = threadNeedsInviteAnswer(thread);
  const calendarConnected = needsAnswer ? rsvp.calendarConnected(thread.accountId) : null;
  const candidate = store.threadAgentInsights?.unsubscribeCandidate;
  const unsubscribeTarget = candidate?.threadId === thread.id && candidate.accountId === thread.accountId ? unsubscribeTargetFromCandidate(candidate) : null;
  const aiAllowed = store.aiProvider !== 'disabled'
    && canDraftOnRequest(agent.modelStatus, resolveAccountSetting(store.settings, thread.accountId, 'modelMayReadMail').value);

  const reply = (replyAll = false) => {
    if (!lastMessage) return;
    if (!replyAll && activeReplyDock()?.reply()) return;
    store.startReply(lastMessage, replyAll);
  };
  const replyRef = useRef(reply);
  replyRef.current = reply;
  const lastMessageRef = useRef(lastMessage);
  lastMessageRef.current = lastMessage;
  /** The newest message goes through the dock, like `R`. */
  const replyTo = useCallback((message: MailMessage) => {
    if (message.id === lastMessageRef.current?.id) replyRef.current(false);
    else storeRef.current.startReply(message);
  }, []);
  const canTranslate = aiAllowed && Boolean(store.settings.ai.translationEnabled);
  const actions = useMemo<MessageActions>(() => ({
    replyAll: message => storeRef.current.startReply(message, true),
    forward: message => storeRef.current.startForward(message),
    translate: canTranslate ? () => void storeRef.current.runAIAction('translate') : undefined,
  }), [canTranslate]);

  const runLabelAction = (kind: 'moveToLabel' | 'applyLabel' | 'removeLabel', labelId: string) => {
    setLabelMenuOpen(false);
    if (kind === 'removeLabel') {
      void store.executeMailAction('removeLabel', thread.id, null, undefined, JSON.stringify({ labelId }));
      return;
    }
    void store.moveThreadToLabel(labelId, thread.id, kind === 'moveToLabel');
  };

  const primary = primaryAction(thread, store.mailboxView);
  const archive = () => void store.executeMailAction('markDone', thread.id);
  const runPrimary = () => {
    switch (primary) {
      case 'archive': return archive();
      case 'moveToInbox': return void store.executeMailAction('restoreInbox', thread.id);
      case 'unsnooze': return void store.clearThreadReminder(thread).catch((error: unknown) => {
        console.error('Could not end the snooze:', error);
        emitToast({ type: 'error', message: 'Could not move it to the inbox.' });
      });
      case 'unmute': return void store.unmuteThread(thread.id);
      case 'notSpam': return void store.executeMailAction('restoreFromSpam', thread.id);
      case 'restore': return void store.executeMailAction('restoreFromTrash', thread.id);
      default: { const never: never = primary; return never; }
    }
  };

  const print = () => {
    // Collapsed messages belong on paper too.
    flushSync(() => setPrinting(true));
    window.setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 400);
  };

  const hints = useMemo(() => actionKeyHints(store.settings.shortcuts), [store.settings.shortcuts]);
  const canMove = store.mailboxView === 'inbox' && inInbox;
  const move = canMove ? () => onOpenMoveToSection(thread) : undefined;
  const backLabel = store.returnWorkspaceView === 'calendar' ? 'Back to calendar' : store.returnWorkspaceView === 'today' ? 'Back to Today' : 'Back to list';
  const close = () => void store.closeOpenedThread();
  const muted = store.mailboxView === 'muted';
  const moreItems = readerMenu({
    hints,
    hasMessage: Boolean(lastMessage),
    reply,
    forward: () => { if (lastMessage) store.startForward(lastMessage); },
    move,
    createEvent: () => store.startCalendarEventFromThread(thread),
    blockTime: () => { setPlanning(true); revealElement(BRIEF_ID); },
    invite: needsAnswer ? {
      connected: calendarConnected,
      busy: rsvp.isBusy(thread),
      connect: () => rsvp.connectCalendar(thread.accountId),
      answer: status => void rsvp.answer(thread, status, status === 'tentative' ? { archive: false } : undefined),
    } : undefined,
    ask: aiAllowed ? () => { requestShell({ type: 'ask', scope: 'thread' }); } : undefined,
    translate: actions.translate,
    muted,
    toggleMute: () => void (muted ? store.unmuteThread(thread.id) : store.muteThread(thread.id)),
    alwaysArchive: store.senderRuleMenuState(thread) === 'available' ? () => store.requestSenderRule(thread) : undefined,
    unsubscribe: unsubscribeTarget ? () => setUnsubscribeTargets([unsubscribeTarget]) : undefined,
    spam: primary === 'notSpam' ? undefined : () => void store.executeMailAction('reportSpam', thread.id),
    print,
    original: () => setRawMessageId(lastMessage?.id ?? null),
    closeLabel: store.returnWorkspaceView ? backLabel : 'Close conversation',
    close,
  });

  const waiting = primary === 'restore' || primary === 'notSpam' ? null : waitingInfo(thread, store.followUpRadar);
  const awaited = flow.recipients.to[0];
  const hasDraft = flow.draftOpen || Boolean(flow.savedDraft);
  const followUpWithAI = aiAllowed && !hasDraft && !flow.unsafe;
  const followUp = () => {
    if (flow.openExisting()) return;
    if (unloadedMessageId(thread.signals?.lastMessageId, messages, agent.getAgentDraft(thread))) {
      void store.openThread(thread);
      emitToast({ type: 'info', message: 'This conversation has a new message. Read it before following up.' });
      return;
    }
    if (followUpWithAI && activeReplyDock()?.draft()) return;
    flow.fill(replyWith(awaited?.name || '', FOLLOW_UP_TEXT));
  };

  const panelOpen = Boolean(sideTab) || store.aiPanelOpen;
  const togglePanel = () => {
    if (!panelOpen) {
      const other = messageCounterparty(messages, thread.accountId);
      // A note to self has nobody to show.
      if (other && other.email.toLowerCase() === thread.accountId.toLowerCase()) showSchedule();
      else showContact();
    } else {
      closeSideTab();
      if (store.aiPanelOpen) store.setAiPanelOpen(false);
    }
  };

  const rawMessage = rawMessageId ? messages.find(message => message.id === rawMessageId) || null : null;
  const style = { '--reader-max-width': readerMaxWidth(store.settings.appearance.readerMaxWidth) } as CSSProperties;
  const keepTop = summary.eligible || Boolean(deadline) || flow.slots.length > 0;

  return (
    <div className="dm-thread-reader reader-page" data-thread-reader style={style}>
      {find.open && (
        <FindBar id="thread-search-input" label="Find in conversation" className="reader-find-main" query={find.query}
          count={find.matchesCount} index={find.activeIndex} onQuery={find.setQuery} onNext={find.next} onPrev={find.prev} onClose={find.close} />
      )}

      <ReaderToolbar
        title={titleVisible ? null : threadTitle(thread.subject)}
        showBack={readerReplacesList || Boolean(store.returnWorkspaceView)}
        backLabel={backLabel}
        onClose={close}
        primary={primary}
        onPrimary={runPrimary}
        onSnooze={() => onOpenReminder(thread)}
        reminderAt={thread.reminderAt}
        labelMenuOpen={labelMenuOpen}
        onLabels={() => setLabelMenuOpen(open => !open)}
        unread={thread.isUnread}
        onToggleRead={() => void store.executeMailAction(thread.isUnread ? 'markRead' : 'markUnread', thread.id)}
        onTrash={primary === 'restore' ? undefined : () => void store.executeMailAction('moveToTrash', thread.id)}
        onSummarize={aiAllowed || summary.eligible ? () => { if (!showSummary()) void store.runAIAction('summarize'); } : undefined}
        summarizeKey={shortKey('summarize', store.settings.shortcuts)}
        panelOpen={panelOpen}
        onTogglePanel={togglePanel}
        hints={hints}
        moreItems={moreItems}
      >
        {labelMenuOpen && (
          <ThreadLabelMoveMenu
            nodes={userLabelNodes}
            onSyncLabels={() => void store.syncLabels(thread.accountId)}
            onMove={(labelId) => runLabelAction('moveToLabel', labelId)}
            onApply={(labelId) => runLabelAction('applyLabel', labelId)}
            onRemove={(labelId) => runLabelAction('removeLabel', labelId)}
            onClose={() => setLabelMenuOpen(false)}
            currentLabelIds={thread.labelIds}
            className="absolute left-0 top-9"
          />
        )}
      </ReaderToolbar>

      <div id={READER_PANE_ID} className="reader-pane">
        <div className="reader-column">
          <ThreadHeader
            subject={thread.subject}
            onVisibleChange={setTitleVisible}
            placement={move ? { placement: placeInInbox(thread, decision), decision, onMove: move, moveKey: hintLabel(hints.moveToSection) } : null}
            snoozedUntil={!waiting && hasFutureReminder(thread) ? thread.reminderAt : null}
            labels={labels}
            onLabel={label => goToSearch(store, labelSearchQuery(label))}
            attachments={files.count}
            onAttachments={() => { if (files.newest) showSource(files.newest, null); }}
          />
          <AgenticThreadPanel />
          <ReaderBanners
            thread={thread}
            decision={decision}
            waiting={waiting}
            waitingFor={awaited ? shortName(awaited) : waiting?.item?.recipientLine || ''}
            followUpWithAI={followUpWithAI}
            followUpBusy={followUpWithAI && agent.getAgentDraft(thread).status === 'loading'}
            onFollowUp={lastMessage && (!flow.unsafe || hasDraft) ? followUp : undefined}
            unsubscribe={unsubscribeTarget}
            onUnsubscribe={target => setUnsubscribeTargets([target])}
            onArchive={archive}
          />
          <Brief
            thread={thread}
            messages={messages}
            decision={decision.decision}
            flow={flow}
            summary={summary.visible ? <ThreadSummary state={summary} messages={messages} onSource={id => showSource(id, null)} /> : null}
            planning={planning}
            onPlanningChange={setPlanning}
            onSource={showSource}
            onPreview={previewSource}
          />
          <ThreadMessageList
            threadKey={threadKey}
            messages={store.openedThreadMessages}
            status={store.openedThreadMessagesStatus}
            defaultLoadImages={store.settings.privacy.loadRemoteImages}
            collapseReadMessages={store.settings.inbox.collapseReadThreads}
            focus={messagesReady ? focus : null}
            onFocusMissing={reportMissing}
            marked={marked}
            preview={preview}
            onQuote={showBrief}
            onReply={replyTo}
            actions={actions}
            automated={!decision.protected && isAutomatedThread(thread)}
            keepTop={keepTop}
            expandAll={printing || (find.open && find.query.trim().length > 0)}
          />
        </div>
      </div>

      <ReplyDock
        thread={thread}
        messages={messages}
        decision={decision.decision}
        flow={flow}
        onArchive={primary === 'archive' ? archive : undefined}
        hideReplies={needsAnswer || Boolean(waiting)}
      />

      {rawMessage && (
        <RawMessageModal accountId={rawMessage.accountId} messageId={rawMessage.id} msg={rawMessage} onClose={() => setRawMessageId(null)} />
      )}
      {unsubscribeTargets && (
        <UnsubscribeConfirmSheet
          targets={unsubscribeTargets}
          showAccounts={store.activeAccount?.id === 'unified'}
          busy={unsubscribing}
          onConfirm={(options) => {
            setUnsubscribing(true);
            void store.unsubscribeSenders(unsubscribeTargets, options).finally(() => {
              setUnsubscribing(false);
              setUnsubscribeTargets(null);
            });
          }}
          onCancel={() => setUnsubscribeTargets(null)}
        />
      )}
    </div>
  );
}
