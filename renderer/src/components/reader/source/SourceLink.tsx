import type { ReactNode } from 'react';
import { cx } from '../../ui';

export interface SourceHandlers {
  onSource: (messageId: string, quote: string) => void;
  /** Marks the words while the pointer or focus rests here; null clears it. */
  onPreview?: (messageId: string, quote: string | null) => void;
}

export function previewProps(messageId: string, quote: string, onPreview: SourceHandlers['onPreview']) {
  if (!onPreview) return {};
  const on = () => onPreview(messageId, quote);
  const off = () => onPreview(messageId, null);
  return { onMouseEnter: on, onMouseLeave: off, onFocus: on, onBlur: off };
}

/** Text taken from a message; pressing it shows where it is written. */
export function SourceLink({ messageId, quote, onSource, onPreview, title = 'Show where this is written', className, children }: SourceHandlers & {
  messageId: string; quote: string; title?: string; className?: string; children: ReactNode;
}) {
  return (
    <button type="button" className={cx('reader-source-link', className)} title={title}
      onClick={() => onSource(messageId, quote)} {...previewProps(messageId, quote, onPreview)}>
      {children}
    </button>
  );
}
