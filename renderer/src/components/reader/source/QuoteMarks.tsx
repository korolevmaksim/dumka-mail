// Marks quoted words in a message. Plain text is split into real elements;
// formatted mail is never changed, its marks are drawn over it from the outside.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { EMAIL_BODY_READY_EVENT } from '../../../lib/emailSearchHighlights';
import { hasQuote, quoteRange, segmentQuotes } from './quoteLocator';

interface MarkProps {
  quotes: readonly string[];
  /** The one that was asked for last. */
  current: string | null;
}

interface MarkedTextProps extends MarkProps {
  text: string;
  /** Opens the question a marked sentence belongs to. */
  onQuote?: (quote: string) => void;
}

export function MarkedText({ text, quotes, current, onQuote }: MarkedTextProps) {
  const all = useMemo(() => (current && !quotes.includes(current) ? [current, ...quotes] : quotes), [current, quotes]);
  const segments = useMemo(() => segmentQuotes(text, all), [all, text]);
  return (
    <>
      {segments.map((segment, index) => {
        const quote = all[segment.quote];
        if (quote === undefined) return segment.text;
        const opens = onQuote && quotes.includes(quote);
        const open = () => {
          // Selecting the words to copy them is not a click on the question.
          if (!window.getSelection()?.toString()) onQuote?.(quote);
        };
        return (
          <span
            key={index}
            className="reader-quote"
            data-quote-current={quote === current ? '' : undefined}
            {...(opens ? {
              role: 'button',
              tabIndex: 0,
              title: 'Show in the overview above',
              onClick: open,
              onKeyDown: (event: KeyboardEvent) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onQuote(quote);
              },
            } : {})}
          >
            {segment.text}
          </span>
        );
      })}
    </>
  );
}

interface Box { left: number; top: number; width: number; height: number; current: boolean }

interface QuoteOverlayProps extends MarkProps {
  children: ReactNode;
}

/** Wraps a rendered mail body. Nothing inside it is touched. */
export function QuoteOverlay({ quotes, current, children }: QuoteOverlayProps) {
  const root = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const element = root.current;
    const all = current && !quotes.includes(current) ? [current, ...quotes] : quotes;
    if (!element || all.length === 0) {
      setBoxes([]);
      setMissing(false);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const origin = element.getBoundingClientRect();
      const iframe = element.querySelector('iframe');
      const body = iframe ? iframe.contentDocument?.body : element.querySelector('pre');
      if (!body) return;
      const inner = iframe?.getBoundingClientRect();
      const shiftLeft = (inner?.left ?? 0) - origin.left;
      const shiftTop = (inner?.top ?? 0) - origin.top;
      let currentFound = false;
      const next = all.flatMap(quote => {
        const range = quoteRange(body, quote);
        if (!range) return [];
        const found = Array.from(range.getClientRects(), rect => ({
          left: rect.left + shiftLeft, top: rect.top + shiftTop, width: rect.width, height: rect.height, current: quote === current,
        })).filter(box => box.width > 1 && box.height > 1);
        if (quote === current && found.length > 0) currentFound = true;
        return found;
      });
      setBoxes(previous => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
      // Before the mail has rendered there is nothing to find yet.
      setMissing(Boolean(current) && !currentFound && Boolean(body.textContent?.trim()));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    schedule();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(element);
    window.addEventListener(EMAIL_BODY_READY_EVENT, schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener(EMAIL_BODY_READY_EVENT, schedule);
    };
  }, [children, current, quotes]);

  return (
    <>
      <div ref={root} className="reader-quote-layer">
        {children}
        {boxes.map((box, index) => (
          <span
            key={index}
            aria-hidden="true"
            className="reader-quote-box print-hidden"
            data-quote-current={box.current ? '' : undefined}
            style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
          />
        ))}
      </div>
      {missing && <QuoteMissing />}
    </>
  );
}

export function QuoteMissing() {
  return (
    <p role="status" className="ui-meta print-hidden">
      The exact words could not be marked in this message. They may be in a part that is not shown.
    </p>
  );
}

/** For plain text, where the answer is known while rendering. */
export function isQuoteMissing(text: string, current: string | null): boolean {
  return current !== null && !hasQuote(text, current);
}
