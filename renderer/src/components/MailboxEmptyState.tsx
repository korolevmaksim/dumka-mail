import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { MailboxEmptyCopy } from '../../../shared/mailboxEmptyCopy';
import './mailbox/harborMailbox.css';

export function MailboxEmptyState({
  icon: Icon,
  copy,
  onClearSearch,
  onRetryLoad,
}: {
  icon: LucideIcon;
  copy: MailboxEmptyCopy;
  onClearSearch: () => void;
  onRetryLoad?: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 flex-col items-center justify-center bg-[var(--panel-bg)] p-8 text-center text-[var(--text-secondary)]"
    >
      {copy.busy ? (
        <LoaderCircle aria-hidden="true" className="mb-3 h-7 w-7 animate-spin text-[var(--accent-solid)] opacity-80 motion-reduce:animate-none" />
      ) : (
        <Icon aria-hidden="true" strokeWidth={1.6} className="mb-3 h-8 w-8 text-[var(--accent-solid)] opacity-45" />
      )}
      <p className="text-[calc(15px*var(--font-scale))] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">{copy.title}</p>
      <p className="mt-1.5 max-w-[280px] text-[calc(13px*var(--font-scale))] leading-relaxed text-[var(--text-secondary)]">{copy.body}</p>
      {copy.action === 'clearSearch' && (
        <button
          type="button"
          onClick={onClearSearch}
          className="dm-harbor-btn-primary mt-4"
        >
          Clear search
        </button>
      )}
      {copy.action === 'retryLoad' && onRetryLoad && (
        <button
          type="button"
          onClick={onRetryLoad}
          className="dm-harbor-btn-primary mt-4"
        >
          Try again
        </button>
      )}
    </div>
  );
}
