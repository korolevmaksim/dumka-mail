import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MailMessage } from '../../../shared/types';
import { EMAIL_BODY_READY_EVENT } from '../lib/emailSearchHighlights';
import type { ThreadHeaderMessagesStatus } from '../lib/threadHeader';
import {
  EARLIER_MESSAGE_BATCH_SIZE,
  initialCollapsedReadWindowStart,
  initiallyExpanded,
  initialMessageWindowStart,
  revealEarlierMessageWindowStart,
} from '../lib/threadMessageWindow';
import { DeferredMessageCard } from './DeferredMessageCard';
import type { MessageActions } from './MessageCard';
import { READER_PANE_ID, useFocusedMessage, useOpenAtNewest, windowStartFor, type SourceFocus } from './reader/source/sourceFocus';

interface ThreadMessageListProps {
  threadKey: string;
  messages: MailMessage[];
  status: ThreadHeaderMessagesStatus;
  defaultLoadImages: boolean;
  collapseReadMessages: boolean;
  /** A message, or words in it, that someone asked to see. */
  focus?: SourceFocus | null;
  onFocusMissing?: () => void;
  /** Words to mark in one message. */
  marked?: { messageId: string; quotes: readonly string[] } | null;
  /** Words marked while the pointer rests on what refers to them. */
  preview?: { messageId: string; quote: string } | null;
  onQuote?: (quote: string) => void;
  onReply?: (message: MailMessage) => void;
  actions?: MessageActions;
  automated?: boolean;
  /** Open at the top, where a summary or overview is shown. */
  keepTop?: boolean;
  /** Find in the conversation is active: every rendered message opens. */
  expandAll?: boolean;
}

export const ThreadMessageList = memo(function ThreadMessageList({
  threadKey, messages, status, defaultLoadImages, collapseReadMessages, focus = null, onFocusMissing,
  marked = null, preview = null, onQuote, onReply, actions, automated, keepTop = false, expandAll = false,
}: ThreadMessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const initialStart = () => (collapseReadMessages ? initialCollapsedReadWindowStart(messages) : initialMessageWindowStart(messages.length));
  const [visibleStart, setVisibleStart] = useState(initialStart);
  const [expanded, setExpanded] = useState(() => initiallyExpanded(messages));
  const [isExpanding, setIsExpanding] = useState(false);

  useEffect(() => {
    setVisibleStart(initialStart());
    setExpanded(initiallyExpanded(messages));
    setIsExpanding(false);
    // Only a different set of messages resets what is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, threadKey, collapseReadMessages]);

  const expand = useCallback((id: string) => setExpanded(current => (current.has(id) ? current : new Set(current).add(id))), []);
  const collapse = useCallback((id: string) => setExpanded(current => {
    const next = new Set(current);
    next.delete(id);
    return next;
  }), []);
  const [dismissed, setDismissed] = useState(0);
  useEffect(() => { if (focus) expand(focus.messageId); }, [expand, focus, messages.length]);

  useEffect(() => {
    // Find counts matches in what is rendered.
    if (expandAll) window.dispatchEvent(new Event(EMAIL_BODY_READY_EVENT));
  }, [expandAll, visibleStart]);

  const focusIndex = focus ? messages.findIndex(message => message.id === focus.messageId) : -1;
  // Lowered while rendering, so a reset of the window cannot hide the message that was asked for.
  const start = windowStartFor(visibleStart, focusIndex);
  const visibleMessages = useMemo(() => messages.slice(start), [messages, start]);
  const earlierCount = start;
  useFocusedMessage({ focus, ready: status === 'ready', index: focusIndex, list: listRef, onMissing: onFocusMissing });
  useOpenAtNewest(threadKey, status === 'ready' && messages.length > 0, listRef, focus !== null || keepTop);

  const nonce = focus?.nonce ?? 0;
  const fold = useCallback((id: string) => { setDismissed(nonce); collapse(id); }, [collapse, nonce]);

  const revealEarlierMessages = () => {
    const reader = document.getElementById(READER_PANE_ID);
    const previousHeight = reader?.scrollHeight || 0;
    const previousTop = reader?.scrollTop || 0;
    setIsExpanding(true);
    setVisibleStart(revealEarlierMessageWindowStart(start));
    globalThis.requestAnimationFrame(() => {
      globalThis.requestAnimationFrame(() => {
        // From the top of the page the revealed messages appear right where the button was.
        if (reader && previousTop > 80) {
          reader.scrollTop = previousTop + Math.max(0, reader.scrollHeight - previousHeight);
        }
        setIsExpanding(false);
      });
    });
  };

  if (status === 'loading' || (status !== 'ready' && messages.length === 0)) {
    return (
      <div aria-busy="true" aria-label="Loading conversation" className="reader-loading">
        <div><i /><b /></div><b /><b /><b />
      </div>
    );
  }

  if (messages.length === 0) {
    return <div role="status" className="reader-nothing">No cached message content is available for this conversation.</div>;
  }

  const newestId = messages[messages.length - 1].id;
  return (
    <div ref={listRef} className="reader-messages select-text" aria-busy={isExpanding}>
      {earlierCount > 0 && (
        <button type="button" onClick={revealEarlierMessages} title="Show earlier messages" className="reader-earlier print-hidden" data-email-search-skip="">
          <span aria-hidden="true"><i>{earlierCount}</i></span>
          {earlierCount <= EARLIER_MESSAGE_BATCH_SIZE
            ? `Show ${earlierCount} earlier ${earlierCount === 1 ? 'message' : 'messages'}`
            : `Show ${EARLIER_MESSAGE_BATCH_SIZE} of ${earlierCount} earlier messages`}
        </button>
      )}
      {visibleMessages.map(message => {
        const focused = focus?.messageId === message.id;
        const newest = message.id === newestId;
        const open = newest || expandAll || expanded.has(message.id) || (focused && dismissed !== nonce);
        return (
          <DeferredMessageCard
            key={message.id}
            message={message}
            defaultLoadImages={defaultLoadImages}
            eager={focused || expandAll}
            flash={focused && !focus.quote ? focus.nonce : undefined}
            collapsed={!open}
            onExpand={expand}
            onCollapse={newest || expandAll ? undefined : fold}
            newest={newest}
            automated={automated}
            quotes={marked?.messageId === message.id ? marked.quotes : undefined}
            currentQuote={preview?.messageId === message.id ? preview.quote : focused ? focus.quote : null}
            onQuote={onQuote}
            onReply={onReply}
            actions={actions}
          />
        );
      })}
    </div>
  );
});
