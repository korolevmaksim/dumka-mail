import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import type { MailMessage } from '../../../shared/types';
import type { ThreadHeaderMessagesStatus } from '../lib/threadHeader';
import { DeferredMessageCard } from './DeferredMessageCard';
import {
  EARLIER_MESSAGE_BATCH_SIZE,
  initialCollapsedReadWindowStart,
  initialMessageWindowStart,
  revealEarlierMessageWindowStart,
} from '../lib/threadMessageWindow';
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
  /** Sentences to mark in one message. */
  marked?: { messageId: string; quotes: readonly string[] } | null;
  onQuote?: (quote: string) => void;
  onReply?: (message: MailMessage) => void;
}

export const ThreadMessageList = memo(function ThreadMessageList({
  threadKey,
  messages,
  status,
  defaultLoadImages,
  collapseReadMessages,
  focus = null,
  onFocusMissing,
  marked = null,
  onQuote,
  onReply,
}: ThreadMessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [visibleStart, setVisibleStart] = useState(() => (
    collapseReadMessages
      ? initialCollapsedReadWindowStart(messages)
      : initialMessageWindowStart(messages.length)
  ));
  const [isExpanding, setIsExpanding] = useState(false);

  useEffect(() => {
    setVisibleStart(collapseReadMessages
      ? initialCollapsedReadWindowStart(messages)
      : initialMessageWindowStart(messages.length));
    setIsExpanding(false);
  }, [messages.length, threadKey, collapseReadMessages]);

  const focusIndex = focus ? messages.findIndex(message => message.id === focus.messageId) : -1;
  // Lowered while rendering, so a reset of the window cannot hide the message that was asked for.
  const start = windowStartFor(visibleStart, focusIndex);
  const visibleMessages = useMemo(() => messages.slice(start), [messages, start]);
  const earlierCount = start;
  useFocusedMessage({ focus, ready: status === 'ready', index: focusIndex, list: listRef, onMissing: onFocusMissing });

  useOpenAtNewest(threadKey, status === 'ready' && messages.length > 0, listRef, focus !== null);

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
      <div aria-busy="true" aria-label="Loading conversation" className="flex flex-col gap-4">
        {[0, 1, 2].map(index => (
          <div
            key={index}
            className="h-32 animate-pulse rounded-[var(--control-radius)] bg-[var(--hover-row)] motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div role="status" className="py-10 text-center text-[var(--text-secondary)]">
        No cached message content is available for this conversation.
      </div>
    );
  }

  return (
    <div ref={listRef} className="reader-messages select-text" aria-busy={isExpanding}>
      {earlierCount > 0 && (
        <button
          type="button"
          onClick={revealEarlierMessages}
          title="Show earlier messages"
          className="reader-quiet reader-earlier print-hidden"
        >
          <History aria-hidden="true" />
          {isExpanding
            ? 'Rendering messages…'
            : earlierCount <= EARLIER_MESSAGE_BATCH_SIZE
              ? `${earlierCount} earlier ${earlierCount === 1 ? 'message' : 'messages'}`
              : `Show ${EARLIER_MESSAGE_BATCH_SIZE} more of ${earlierCount} earlier messages`}
          <ChevronDown aria-hidden="true" />
        </button>
      )}
      {visibleMessages.map(message => (
        <DeferredMessageCard
          key={message.id}
          message={message}
          defaultLoadImages={defaultLoadImages}
          eager={focus?.messageId === message.id}
          quotes={marked?.messageId === message.id ? marked.quotes : undefined}
          currentQuote={focus?.messageId === message.id ? focus.quote : null}
          onQuote={onQuote}
          onReply={onReply}
        />
      ))}
    </div>
  );
});
