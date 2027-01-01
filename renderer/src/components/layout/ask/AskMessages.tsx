import { useEffect } from 'react';
import { ArrowRight, ArrowUpRight, Mail } from 'lucide-react';
import { compileMarkdownToHtmlFragment } from '../../../../../shared/markdown';
import { findReusableThreadDraft } from '../../../../../shared/draftLifecycle';
import type { AIChatMessage, MailboxSearchSource } from '../../../../../shared/types';
import { answerNote, messagesOfThread } from '../../../lib/askDumka';
import { requestMessageJump } from '../../../lib/messageJump';
import { useAppStore } from '../../../stores/AppStore';
import { useChatStream } from '../../../stores/chatStreamStore';
import { Wave } from '../HarborArt';

function MessageText({ role, text }: { role: string; text: string }) {
  return role === 'assistant'
    ? <div className="ai-markdown select-text" dangerouslySetInnerHTML={{ __html: compileMarkdownToHtmlFragment(text) }} />
    : <p className="whitespace-pre-wrap select-text">{text}</p>;
}

/**
 * The answer while it streams. Subscribes to the chat stream store on its
 * own, so a delta re-renders only this bubble (once per animation frame),
 * not the panel or anything else reading the global store.
 */
export function StreamingAnswer({ messageId, committedIds, loading, onGrow }: {
  messageId: string | null;
  committedIds: ReadonlySet<string>;
  loading: boolean;
  onGrow: () => void;
}) {
  const stream = useChatStream();
  const visible = Boolean(messageId && stream.messageId === messageId && stream.text && !committedIds.has(messageId));
  useEffect(() => {
    if (visible) onGrow();
  }, [visible, stream.text, onGrow]);
  if (!visible) {
    return loading ? <p role="status" className="ask-thinking"><Wave />Reading…</p> : null;
  }
  return (
    <article aria-busy="true" data-author="assistant">
      <span>Dumka</span>
      <MessageText role="assistant" text={stream.text} />
    </article>
  );
}

const MATCH_LABELS: Record<MailboxSearchSource['sourceKind'], string> = {
  fts: 'Same words',
  semantic: 'Similar meaning',
  hybrid: 'Same words and meaning',
};

function sourceDate(value?: string | null): string {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date) : '';
}

function Sources({ sources, onOpen }: { sources: MailboxSearchSource[]; onOpen: (source: MailboxSearchSource) => void }) {
  const several = new Set(sources.map(source => source.accountId)).size > 1;
  return (
    <div className="ask-sources" role="group" aria-label="Messages the model was shown">
      <h4>Messages the model was shown</h4>
      {sources.map(source => (
        <button
          key={`${source.accountId}:${source.threadId}:${source.messageId || ''}`}
          type="button"
          onClick={() => onOpen(source)}
          title={source.whyMatched || MATCH_LABELS[source.sourceKind]}
        >
          <span>
            <b>{source.subject || '(no subject)'}</b>
            <small>{[source.sender, sourceDate(source.receivedAt || source.lastMessageAt), several ? source.accountId : null].filter(Boolean).join(' · ')}</small>
            {source.snippet && <q>{source.snippet}</q>}
          </span>
          <ArrowUpRight aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** From an answer about the open conversation to the editor, or back to the message it came from. */
function ThreadHandoff({ message }: { message: AIChatMessage }) {
  const store = useAppStore();
  const thread = store.openedThread;
  const latest = messagesOfThread(thread, store.openedThreadMessages).at(-1);
  const note = answerNote(message);
  if (!thread || !latest || !note?.lastMessageId) return null;

  if (note.isReply) {
    const active = store.activeDraft;
    const existing = (active?.accountId === thread.accountId && active.threadId === thread.id)
      || Boolean(findReusableThreadDraft(store.draftsList, thread.accountId, thread.id));
    return (
      <button type="button" className="ask-link" onClick={() => {
        store.setAiPanelOpen(false);
        // A reply the person already has is opened as it is, never replaced.
        if (existing) store.startReply(latest);
        else store.startReplyWithBody(latest, message.text);
      }}>
        {existing ? 'Open your saved reply' : 'Edit this reply'}<ArrowRight aria-hidden="true" />
      </button>
    );
  }
  return (
    <button type="button" className="ask-link" onClick={() => {
      requestMessageJump({ accountId: thread.accountId, threadId: thread.id, messageId: note.lastMessageId ?? latest.id });
      store.setAiPanelOpen(false);
    }}>
      <Mail aria-hidden="true" />Return to the message
    </button>
  );
}

export function AskMessages({ onOpenSource }: { onOpenSource: (source: MailboxSearchSource) => void }) {
  const store = useAppStore();
  const messages = store.activeAIMessages;
  const lastAnswer = messages.findLast(message => message.role === 'assistant');
  const basis = answerNote(lastAnswer)?.lastMessageId;
  const latest = messagesOfThread(store.openedThread, store.openedThreadMessages).at(-1);
  return <>
    {messages.map(message => (
      <article key={message.id} data-author={message.role}>
        <span>{message.role === 'user' ? 'You' : message.role === 'system' ? 'Not answered' : 'Dumka'}</span>
        <MessageText role={message.role} text={message.text} />
        {message.role === 'system' && store.aiRequestFailure?.messageId === message.id && (
          <button type="button" className="ask-retry" onClick={() => store.retryLastAIRequest()} disabled={store.aiPanelLoading}>Retry</button>
        )}
        {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
          <Sources sources={message.sources} onOpen={onOpenSource} />
        )}
        {message === lastAnswer && <ThreadHandoff message={message} />}
      </article>
    ))}
    {basis && latest && latest.id !== basis && (
      <p role="status" className="ask-outdated">A newer message arrived after this answer. Ask again to include it.</p>
    )}
  </>;
}
