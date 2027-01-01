import { Clock, FilePenLine, Trash2 } from 'lucide-react';
import { formatDateTime } from '../../../../shared/dateFormat';
import type { Draft } from '../../../../shared/types';
import './harborMailbox.css';

function formatDraftRecipientLine(draft: Draft): string {
  const recipients = [...draft.to, ...draft.cc, ...draft.bcc]
    .map(recipient => recipient.email)
    .filter(Boolean);
  return recipients.length > 0 ? `To ${recipients.join(', ')}` : 'No recipients';
}

function formatDraftUpdatedAt(updatedAt: string): string {
  const date = new Date(updatedAt);
  if (!Number.isFinite(date.getTime())) return '';
  return formatDateTime(date);
}

function formatDraftSendAt(sendAt?: string | null): string | null {
  if (!sendAt) return null;
  const date = new Date(sendAt);
  if (!Number.isFinite(date.getTime())) return null;
  return formatDateTime(date);
}

export function DraftRow({
  draft,
  onOpen,
  onDiscard,
  onCancelSchedule,
}: {
  draft: Draft;
  onOpen: () => void;
  onDiscard: () => void;
  /** Optional handler to cancel a pending scheduled send while keeping the draft editable. */
  onCancelSchedule?: () => void;
}) {
  const subject = draft.subject.trim() || '(no subject)';
  const snippet = draft.bodyPlain.trim() || 'No body text';
  const updatedAt = formatDraftUpdatedAt(draft.updatedAt);
  const sendAt = formatDraftSendAt(draft.sendAt);
  const recipientLine = formatDraftRecipientLine(draft);
  const draftStatus = sendAt ? `Scheduled for ${sendAt}` : recipientLine;
  const draftAccessibilityLabel = [
    sendAt ? 'Scheduled draft' : 'Draft',
    `subject ${subject}`,
    draftStatus,
    updatedAt ? `last updated ${updatedAt}` : null,
    snippet ? `preview ${snippet}` : null,
  ].filter(Boolean).join(', ');

  return (
    <div
      role="listitem"
      data-draft-row={draft.id}
      className="dm-mail-row dm-harbor-row group flex w-full min-w-0 items-start gap-2.5 px-[var(--row-px)] py-3"
    >
      <button
        type="button"
        aria-label={`Open ${draftAccessibilityLabel}`}
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-[var(--control-radius)] text-left outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--control-radius)] ${
            sendAt
              ? 'bg-[var(--accent-surface)] text-[var(--accent-solid)]'
              : 'bg-[color-mix(in_srgb,var(--rail-bg)_75%,var(--panel-bg))] text-[var(--text-secondary)]'
          }`}
        >
          {sendAt ? <Clock className="h-4 w-4" /> : <FilePenLine className="h-4 w-4" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center justify-between gap-2">
            <span className="truncate text-[calc(13.5px*var(--font-scale))] font-semibold text-[var(--text-primary)]">{subject}</span>
            {updatedAt && (
              <span className="shrink-0 tabular-nums text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">{updatedAt}</span>
            )}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-[calc(12px*var(--font-scale))]">
            {sendAt ? (
              <span data-draft-scheduled className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[var(--accent-solid)]">
                Scheduled · {sendAt}
              </span>
            ) : (
              <span className="truncate text-[var(--text-secondary)]">{recipientLine}</span>
            )}
          </span>
          <span className="line-clamp-2 text-[calc(12px*var(--font-scale))] leading-snug text-[var(--text-tertiary)]">{snippet}</span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1 pt-0.5">
        {sendAt && onCancelSchedule ? (
          <button
            type="button"
            data-draft-cancel-schedule={draft.id}
            title="Cancel scheduled send and keep draft"
            aria-label={`Cancel schedule for ${subject}`}
            onClick={(event) => {
              event.stopPropagation();
              onCancelSchedule();
            }}
            className="dm-harbor-section-action cursor-pointer whitespace-nowrap"
          >
            Cancel schedule
          </button>
        ) : null}
        <button
          type="button"
          title="Discard draft"
          aria-label={`Discard draft: ${subject}`}
          onClick={(event) => {
            event.stopPropagation();
            onDiscard();
          }}
          className="dm-harbor-icon-btn cursor-pointer opacity-0 transition-opacity hover:!text-[var(--danger-solid)] group-hover:opacity-100 focus:opacity-100"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
