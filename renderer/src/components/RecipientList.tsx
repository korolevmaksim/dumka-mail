import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Recipient } from '../../../shared/types';
import {
  countHiddenRecipients,
  joinRecipientNames,
  recipientDisplayName,
  recipientFullIdentity,
  recipientsSignature,
} from '../lib/recipientList';

/**
 * Collapsible To/Cc line for the message header.
 *
 * Follows the established mail-client overflow pattern (Gmail / Apple Mail /
 * Outlook web): the collapsed list fills the available width on a single
 * line; when recipients overflow, a "+N more" expander appears; expanding
 * reveals a wrapped list with the full identity (name + address) of every
 * participant, and the line can be collapsed again. Overflow is measured
 * against the rendered width (ResizeObserver), so it stays correct at any
 * window width or font scale instead of relying on a character count.
 */
export const RecipientList = memo(function RecipientList({
  label,
  recipients,
  self,
}: {
  label: string;
  recipients: Recipient[];
  /** The account's address, shown as "me". */
  self?: string;
}) {
  const nameOf = (recipient: Recipient) => (self && recipient.email.trim().toLowerCase() === self.toLowerCase() ? 'me' : recipientDisplayName(recipient));
  const [expanded, setExpanded] = useState(false);
  const [hiddenCount, setHiddenCount] = useState(0);
  const lineRef = useRef<HTMLSpanElement>(null);
  const signature = useMemo(() => recipientsSignature(recipients), [recipients]);

  const measure = useCallback(() => {
    const el = lineRef.current;
    if (!el?.isConnected) return;
    const containerRight = el.getBoundingClientRect().right;
    let fullyVisible = 0;
    for (const child of Array.from(el.children)) {
      if (!(child instanceof HTMLElement) || !child.isConnected) break;
      if (child.getBoundingClientRect().right <= containerRight + 1) {
        fullyVisible += 1;
      } else {
        break;
      }
    }
    const nextHidden = countHiddenRecipients(recipients.length, fullyVisible);
    setHiddenCount(current => (current === nextHidden ? current : nextHidden));
  }, [recipients.length]);

  useLayoutEffect(() => {
    if (expanded) return;
    measure();
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    const el = lineRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [expanded, measure, signature]);

  useEffect(() => {
    setExpanded(false);
  }, [signature]);

  if (recipients.length === 0) return null;

  return (
    <div className="reader-recipients" data-expanded={expanded || undefined} data-email-search-skip="">
      <span className="shrink-0">{label}</span>
      {expanded ? (
        <span className="min-w-0 flex-1 leading-snug select-text [overflow-wrap:anywhere]">
          {recipients.map((recipient, index) => (
            <span key={`${recipient.email}-${index}`} title={recipient.email}>
              {recipientFullIdentity(recipient)}
              {index < recipients.length - 1 ? ', ' : ''}
            </span>
          ))}
        </span>
      ) : (
        <span
          ref={lineRef}
          className="min-w-0 flex-1 truncate"
          title={hiddenCount > 0 ? joinRecipientNames(recipients) : recipients.map(recipientFullIdentity).join(', ')}
        >
          {recipients.map((recipient, index) => (
            <span key={`${recipient.email}-${index}`}>
              {nameOf(recipient)}
              {index < recipients.length - 1 ? ', ' : ''}
            </span>
          ))}
        </span>
      )}
      {(expanded || hiddenCount > 0) && (
        <button
          type="button"
          onClick={() => setExpanded(value => !value)}
          aria-expanded={expanded}
          title={expanded ? 'Show fewer recipients' : `Show all ${recipients.length} recipients`}
          className="ui-link inline-flex shrink-0 items-center gap-0.5 print-hidden"
        >
          {expanded ? 'Show less' : `+${hiddenCount} more`}
          {expanded ? <ChevronUp aria-hidden="true" className="h-3 w-3" /> : <ChevronDown aria-hidden="true" className="h-3 w-3" />}
        </button>
      )}
    </div>
  );
});
