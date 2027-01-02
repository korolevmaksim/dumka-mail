import { useEffect } from 'react';
import { Clock, Mail, Reply, RotateCw, TriangleAlert } from 'lucide-react';
import { hasAutomatedLocalPart } from '../../../../../shared/decision';
import { listTimestampCompact } from '../../../../../shared/dateFormat';
import { findReusableThreadDraft } from '../../../../../shared/draftLifecycle';
import { compileMarkdownToHtmlFragment } from '../../../../../shared/markdown';
import type { AIChatMessage, MailboxSearchSource } from '../../../../../shared/types';
import { answerNote, messagesOfThread } from '../../../lib/askDumka';
import { requestMessageJump } from '../../../lib/messageJump';
import { useAppStore } from '../../../stores/AppStore';
import { useChatStream } from '../../../stores/chatStreamStore';
import { uncoverWorkspace } from '../../panel/panelNavigation';
import { Avatar, Banner, Button } from '../../ui';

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
    return loading ? (
      <div role="status" className="ask-thinking">
        <span className="sr-only">Reading…</span><i /><i /><i />
      </div>
    ) : null;
  }
  return (
    <article aria-busy="true" aria-label="Dumka" data-author="assistant">
      <MessageText role="assistant" text={stream.text} />
    </article>
  );
}

const MATCH_LABELS: Record<MailboxSearchSource['sourceKind'], string> = {
  fts: 'Same words',
  semantic: 'Similar meaning',
  hybrid: 'Same words and meaning',
};

function Sources({ sources, onOpen }: { sources: MailboxSearchSource[]; onOpen: (source: MailboxSearchSource) => void }) {
  const several = new Set(sources.map(source => source.accountId)).size > 1;
  return (
    <div className="ask-sources" role="group" aria-label="Messages AI was shown">
      <h4 className="ui-label">Messages AI was shown</h4>
      {sources.map(source => {
        const sender = source.sender || source.senderEmail || '';
        return (
          <button key={`${source.accountId}:${source.threadId}:${source.messageId || ''}`} type="button" className="sp-item"
            onClick={() => onOpen(source)} title={source.whyMatched || MATCH_LABELS[source.sourceKind]}>
            <Avatar name={sender} seed={source.senderEmail || sender} size={24} automated={hasAutomatedLocalPart(source.senderEmail || '')} />
            <span className="sp-item-text">
              <b>{source.subject || '(no subject)'}</b>
              <small>{[sender, listTimestampCompact(source.receivedAt || source.lastMessageAt || ''), several ? source.accountId : null].filter(Boolean).join(' · ')}</small>
              {source.snippet && <q>{source.snippet}</q>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** From an answer about the open conversation to the editor, or back to the message it came from. */
function ThreadHandoff({ message }: { message: AIChatMessage }) {
  const store = useAppStore();
  const thread = store.askThread;
  const latest = messagesOfThread(thread, store.openedThreadMessages).at(-1);
  const note = answerNote(message);
  if (!thread || !latest || !note?.lastMessageId) return null;

  if (note.isReply) {
    const active = store.activeDraft;
    const existing = (active?.accountId === thread.accountId && active.threadId === thread.id)
      || Boolean(findReusableThreadDraft(store.draftsList, thread.accountId, thread.id));
    return (
      <Button size="sm" variant="primary" icon={Reply} className="self-start" onClick={() => {
        uncoverWorkspace(store);
        // A reply the person already has is opened as it is, never replaced.
        if (existing) store.startReply(latest);
        else store.startReplyWithBody(latest, message.text);
      }}>
        {existing ? 'Open your saved reply' : 'Edit this reply'}
      </Button>
    );
  }
  return (
    <Button size="sm" variant="ghost" icon={Mail} className="ask-handoff" onClick={() => {
      requestMessageJump({ accountId: thread.accountId, threadId: thread.id, messageId: note.lastMessageId ?? latest.id });
      uncoverWorkspace(store);
    }}>
      Go to the message
    </Button>
  );
}

export function AskMessages({ onOpenSource }: { onOpenSource: (source: MailboxSearchSource) => void }) {
  const store = useAppStore();
  const messages = store.activeAIMessages;
  const lastAnswer = messages.findLast(message => message.role === 'assistant');
  const basis = answerNote(lastAnswer)?.lastMessageId;
  const latest = messagesOfThread(store.askThread, store.openedThreadMessages).at(-1);
  return <>
    {messages.map(message => {
      if (message.role === 'system') {
        return (
          <article key={message.id} data-author="system" aria-label="Not answered">
            <Banner tone="warning" icon={TriangleAlert} actions={store.aiRequestFailure?.messageId === message.id && (
              <Button size="sm" icon={RotateCw} onClick={() => store.retryLastAIRequest()} disabled={store.aiPanelLoading}>Retry</Button>
            )}>
              <MessageText role="system" text={message.text} />
            </Banner>
          </article>
        );
      }
      const isReply = message.role === 'assistant' && answerNote(message)?.isReply;
      return (
        <article key={message.id} data-author={message.role} data-reply={isReply || undefined}
          aria-label={message.role === 'user' ? 'You' : 'Dumka'}>
          <MessageText role={message.role} text={message.text} />
          {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
            <Sources sources={message.sources} onOpen={onOpenSource} />
          )}
          {message === lastAnswer && <ThreadHandoff message={message} />}
        </article>
      );
    })}
    {basis && latest && latest.id !== basis && (
      <Banner tone="warning" icon={Clock} role="status">A newer message arrived after this answer. Ask again to include it.</Banner>
    )}
  </>;
}
