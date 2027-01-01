import { memo, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../../../shared/dateFormat';
import type { MailMessage } from '../../../shared/types';
import { MessageCard } from './MessageCard';

interface DeferredMessageCardProps {
  message: MailMessage;
  defaultLoadImages: boolean;
  /** Render now: someone asked to see this message. */
  eager?: boolean;
  quotes?: readonly string[];
  currentQuote?: string | null;
  onQuote?: (quote: string) => void;
  onReply?: (message: MailMessage) => void;
}

export const DeferredMessageCard = memo(function DeferredMessageCard({
  message, defaultLoadImages, eager = false, quotes, currentQuote, onQuote, onReply,
}: DeferredMessageCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    setShouldRender(false);
    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setShouldRender(true);
      observer.disconnect();
    }, { rootMargin: '600px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [message.id]);

  return (
    <div
      ref={containerRef}
      data-message-id={message.id}
      tabIndex={-1}
      role="group"
      aria-label={`Message from ${message.senderName || message.senderEmail}, ${formatDateTime(message.receivedAt)}`}
      className="reader-message"
    >
      {shouldRender || eager ? (
        <MessageCard
          msg={message}
          defaultLoadImages={defaultLoadImages}
          quotes={quotes}
          currentQuote={currentQuote}
          onQuote={onQuote}
          onReply={onReply}
        />
      ) : (
        <div className="h-28 animate-pulse rounded-[var(--control-radius)] bg-[var(--hover-row)] motion-reduce:animate-none" />
      )}
    </div>
  );
});
