import { memo, useEffect, useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { formatDateTime, formatFullDateTime, listTimestampCompact } from '../../../shared/dateFormat';
import type { MailMessage } from '../../../shared/types';
import { listedAttachments } from '../lib/threadHeader';
import { MessageCard, type MessageCardProps } from './MessageCard';
import { sentByAccount } from './reader/reply/requests';
import { Avatar } from './ui';

interface DeferredMessageCardProps extends Omit<MessageCardProps, 'msg'> {
  message: MailMessage;
  /** Render now: someone asked to see this message. */
  eager?: boolean;
  /** Changes each time this whole message is jumped to. */
  flash?: number;
  /** Shown as one line; pressing it opens the message. */
  collapsed?: boolean;
  onExpand?: (messageId: string) => void;
}

function preview(message: MailMessage): string {
  const text = message.snippet || (message.bodyPlain || '').slice(0, 400);
  const line = text.replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  return line.replace(/\s+On\s.{3,160}?\swrote:.*$/, '') || line;
}

export const DeferredMessageCard = memo(function DeferredMessageCard({
  message, eager = false, flash, collapsed = false, onExpand, ...card
}: DeferredMessageCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    if (collapsed) return;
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
  }, [collapsed, message.id]);

  useEffect(() => {
    const element = containerRef.current;
    if (!flash || !element) return;
    element.removeAttribute('data-flash');
    void element.offsetWidth;
    element.setAttribute('data-flash', '');
    const timer = setTimeout(() => element.removeAttribute('data-flash'), 1800);
    return () => { clearTimeout(timer); element.removeAttribute('data-flash'); };
  }, [flash]);

  const name = message.senderName || message.senderEmail;
  const mine = sentByAccount(message, message.accountId);

  return (
    <div
      ref={containerRef}
      data-message-id={message.id}
      data-collapsed={collapsed || undefined}
      tabIndex={-1}
      role="group"
      aria-label={`Message from ${name}, ${formatDateTime(message.receivedAt)}`}
      className="reader-message"
    >
      {collapsed ? (
        <button type="button" className="reader-folded" aria-expanded="false" data-unread={message.isUnread || undefined}
          data-email-search-skip="" onClick={() => { setShouldRender(true); onExpand?.(message.id); }}>
          <Avatar name={name} seed={message.senderEmail} size={26} automated={card.automated && !mine} />
          <strong>{mine ? 'You' : name}</strong>
          <span className="reader-folded-text">{preview(message)}</span>
          {listedAttachments(message).length > 0 && <Paperclip aria-label="Has attachments" />}
          <time className="ui-meta" dateTime={message.receivedAt} title={formatFullDateTime(message.receivedAt)}>{listTimestampCompact(message.receivedAt)}</time>
        </button>
      ) : shouldRender || eager ? (
        <MessageCard msg={message} {...card} />
      ) : (
        <div className="reader-placeholder" />
      )}
    </div>
  );
});
