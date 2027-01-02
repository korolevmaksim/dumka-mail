import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ShieldCheck, Square } from 'lucide-react';
import { isAIProviderUnavailable } from '../../../../shared/aiErrors';
import type { MailboxSearchSource, MailThread } from '../../../../shared/types';
import { messagesOfThread } from '../../lib/askDumka';
import { useAppStore } from '../../stores/AppStore';
import { revealThread } from '../panel/panelNavigation';
import { IconButton } from '../ui';
import { AskMessages, StreamingAnswer } from './ask/AskMessages';
import { AskPlan } from './ask/AskPlan';
import { AskScope } from './ask/AskScope';
import { AskStarters } from './ask/AskStarters';
import { askViewOf, openAskPermissions } from './ask/askView';
import { ModelControls } from './ask/ModelControls';
import '../panel/panel.css';
import './ask/ask.css';

const AI_INPUT_MAX_LINES = 5;

/** Unsent text survives a look at another tab of the panel. */
let keptInput = '';

function fallbackThreadFromSource(source: MailboxSearchSource): MailThread {
  return {
    id: source.threadId,
    accountId: source.accountId,
    subject: source.subject,
    snippet: source.snippet,
    lastMessageAt: source.lastMessageAt || source.receivedAt || new Date(0).toISOString(),
    senderNames: [source.sender],
    senderEmail: source.senderEmail || source.sender,
    labelIds: [],
    hasAttachments: false,
    isUnread: false,
  };
}

/** Ask Dumka, shown in the side panel. */
export function AICopilotPanel({ autoFocus = true }: { autoFocus?: boolean }) {
  const store = useAppStore();
  const view = askViewOf(store);
  const { access, thread } = view;
  const [aiInput, setInput] = useState(keptInput);
  const setAiInput = useCallback((text: string) => { keptInput = text; setInput(text); }, []);
  const aiMessagesRef = useRef<HTMLDivElement>(null);
  const aiInputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const noProvider = isAIProviderUnavailable(store.aiProviderDesc) || store.aiProvider === 'disabled';
  const canAsk = access.status === 'ready' && store.aiProvider !== 'disabled';

  const focusInput = useCallback(() => {
    window.setTimeout(() => {
      const input = aiInputRef.current;
      if (input && !input.disabled) input.focus();
      else panelRef.current?.querySelector<HTMLElement>('[data-ask-primary]')?.focus();
    }, 0);
  }, []);

  // Opening the panel is a request to ask something: put the cursor in the
  // question field, or on the one thing that makes asking possible.
  const focusOnMount = useRef(autoFocus);
  useEffect(() => {
    if (focusOnMount.current) focusInput();
    focusOnMount.current = true;
  }, [store.askRequestCount, focusInput]);

  const { askUnsentText, clearAskUnsentText } = store;
  useEffect(() => {
    if (askUnsentText === null) return;
    setAiInput(askUnsentText);
    clearAskUnsentText();
  }, [askUnsentText, clearAskUnsentText, setAiInput]);

  const submitAIInput = () => {
    if (!aiInput.trim() || store.aiPanelLoading || !canAsk) return;
    // Nothing would be sent yet: keep what was typed.
    if (thread && messagesOfThread(thread, store.openedThreadMessages).length === 0) return;
    void store.sendAIMessage(aiInput);
    setAiInput('');
  };

  const stop = () => {
    const question = store.stopAIRequest();
    if (question && !aiInput.trim()) setAiInput(question);
    focusInput();
  };

  const openMailboxSource = (source: MailboxSearchSource) => {
    const target = store.threads.find(item => item.accountId === source.accountId && item.id === source.threadId)
      || fallbackThreadFromSource(source);
    // The answer this source came from stays beside it.
    if (!thread) store.setAskScope('mailbox', target);
    void revealThread(store, target, source.messageId);
  };

  // Follow the conversation, including a streaming answer (the streaming
  // bubble calls `scrollMessagesToEnd` as it grows).
  const lastMessage = store.activeAIMessages[store.activeAIMessages.length - 1];
  const scrollMessagesToEnd = useCallback(() => {
    const container = aiMessagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, []);
  useEffect(() => {
    // The suggestions start at their top; only a conversation is followed.
    if (store.activeAIMessages.length > 0) scrollMessagesToEnd();
  }, [store.activeAIMessages.length, lastMessage?.text, scrollMessagesToEnd]);
  const committedMessageIds = useMemo(
    () => new Set(store.activeAIMessages.map(message => message.id)),
    [store.activeAIMessages],
  );

  useLayoutEffect(() => {
    const input = aiInputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    const styles = window.getComputedStyle(input);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 18;
    const padding = (Number.parseFloat(styles.paddingTop) || 0) + (Number.parseFloat(styles.paddingBottom) || 0);
    const maxHeight = lineHeight * AI_INPUT_MAX_LINES + padding;
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [aiInput]);

  const from = access.accountIds.length === 1 ? access.accountIds[0] : `${access.accountIds.length} accounts`;
  const privacy = access.status !== 'ready' ? 'No mail is shared with AI'
    : noProvider ? 'Nothing is sent until AI is set up'
      : `${thread ? 'Only this conversation' : 'Only relevant excerpts'} from ${from}`;

  return (
    <div ref={panelRef} data-ask-dumka-panel role="region" aria-label="Ask Dumka" className="ask-panel">
      <AskScope view={view} onFocusInput={focusInput} />

      <div ref={aiMessagesRef} className="ask-messages" role="log" aria-label="Questions and answers" data-chat-scroll>
        {!thread && <AskPlan />}
        {store.activeAIMessages.length === 0 && !store.aiPanelLoading && (
          <AskStarters view={view} noProvider={noProvider} onAsked={focusInput}
            onFill={text => { setAiInput(text); focusInput(); }} />
        )}
        <AskMessages onOpenSource={openMailboxSource} />
        <StreamingAnswer messageId={store.aiStreamingMessageId} committedIds={committedMessageIds}
          loading={store.aiPanelLoading} onGrow={scrollMessagesToEnd} />
      </div>

      <div className="ask-foot">
        <form className="ask-form" data-off={!canAsk || undefined} onSubmit={event => { event.preventDefault(); submitAIInput(); }}>
          {/* Stays enabled while an answer is on its way: a disabled field drops
              the focus to the page, where the next letters are mail shortcuts. */}
          <textarea ref={aiInputRef} aria-label={thread ? 'Ask about this conversation' : 'Ask about your mail'}
            disabled={!canAsk} rows={1} placeholder={canAsk ? 'Ask Dumka…' : 'Asking is off'} value={aiInput}
            onChange={event => setAiInput(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              submitAIInput();
            }} />
          {store.aiPanelLoading
            ? <IconButton key="stop" icon={Square} label="Stop answering" className="ask-send" onClick={stop} />
            : <IconButton key="send" type="submit" icon={ArrowUp} label="Send question" className="ask-send" disabled={!canAsk || !aiInput.trim()} />}
        </form>
        <ModelControls />
        <button type="button" className="ask-privacy" title={`${access.accountIds.join(', ') || 'No account'} · Review AI permissions`}
          onClick={() => openAskPermissions(store, access.status === 'ready' ? access.accountIds : access.blocked)}>
          <span><ShieldCheck aria-hidden="true" />{privacy}</span>
        </button>
      </div>
    </div>
  );
}
