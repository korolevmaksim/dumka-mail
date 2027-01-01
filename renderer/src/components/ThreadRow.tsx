import React from 'react';
import type { AccountTag } from '../../../shared/accountTags';
import { AccountTagChip } from './mailbox/SectionRows';
import { Paperclip, Clock, Check, Sparkles } from 'lucide-react';
import { MailThread } from '../../../shared/types';
import { primaryRowLabel } from '../../../shared/labels';
import { normalizePreview } from '../../../shared/textNormalizer';
import { listTimestamp, listTimestampCompact } from '../../../shared/dateFormat';
import { nameInitials, threadRowSender } from '../../../shared/threadCounterparty';
import './mailbox/harborMailbox.css';

function avatarColor(s: string): string {
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = s.charCodeAt(i) + ((hash << 5) - hash);
  return `hsl(${Math.abs(hash) % 360}, 44%, 44%)`;
}

interface ThreadRowProps {
  thread: MailThread;
  isFocused: boolean;
  isOpened: boolean;
  showAvatars: boolean;
  isSelected: boolean;
  isSelectionModeActive: boolean;
  isSemanticMatch?: boolean;
  /** Display name of the thread's account, so the row names the other party, not the account. */
  accountName?: string;
  /** Set in lists that mix accounts: which account this conversation is in. */
  accountTag?: AccountTag;
  positionInSet?: number;
  setSize?: number;
  onClick: () => void;
  onToggleSelect: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

// Harbor flat row (Search, Sent, Later, Waiting, All mail, Trash, Spam, Muted):
// clean 3-line hierarchy, left unread dot / avatar swapping to selection checkbox on hover,
// 3px accent bar on the opened row, compact timestamps on narrow widths.
function ThreadRow({
  thread,
  isFocused,
  isOpened,
  showAvatars,
  isSelected,
  isSelectionModeActive,
  isSemanticMatch,
  accountName,
  accountTag,
  positionInSet,
  setSize,
  onClick,
  onToggleSelect,
  onContextMenu,
}: ThreadRowProps) {
  // Same counterparty rule as the inbox rows: the other party, never the account itself.
  const senderText = threadRowSender(thread, { email: thread.accountId, displayName: accountName });
  const initials = nameInitials(senderText);
  const label = primaryRowLabel(thread);
  const preview = normalizePreview(thread.snippet);

  const subject = thread.subject.trim() || '(no subject)';
  const timestamp = listTimestamp(thread.lastMessageAt);
  const timestampCompact = listTimestampCompact(thread.lastMessageAt);
  const accessibilityLabel = [
    thread.isUnread ? 'Unread thread' : 'Read thread',
    isOpened ? 'currently open' : null,
    isSelected ? 'selected' : null,
    accountTag ? `account ${accountTag.email}` : null,
    `from ${senderText}`,
    `subject ${subject}`,
    label ? `label ${label.name}` : null,
    preview ? `preview ${preview}` : null,
    isSemanticMatch ? 'AI semantic match' : null,
    thread.hasAttachments ? 'has attachments' : null,
    thread.reminderAt ? 'has reminder' : null,
    timestamp ? `last message ${timestamp}` : null,
  ].filter(Boolean).join(', ');
  const selectLabel = `${isSelected ? 'Deselect' : 'Select'} thread: ${subject}`;

  const renderSelectionButton = () => (
    <button
      type="button"
      aria-label={selectLabel}
      aria-pressed={isSelected}
      onClick={(e) => {
        e.stopPropagation();
        onToggleSelect(e);
      }}
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      }}
      className="dm-row-lead-check"
    >
      {isSelected && <Check aria-hidden="true" className="h-3 w-3 stroke-[3px]" />}
    </button>
  );

  return (
    <div
      data-thread-row
      data-focused={!isOpened && !isSelected && isFocused ? 'true' : undefined}
      data-selected={isSelected ? 'true' : undefined}
      data-selecting={isSelectionModeActive ? 'true' : undefined}
      tabIndex={0}
      role="listitem"
      aria-current={isOpened ? 'true' : undefined}
      aria-label={accessibilityLabel}
      aria-posinset={positionInSet}
      aria-setsize={setSize}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) {
          onToggleSelect(e);
          return;
        }
        onClick();
      }}
      onContextMenu={onContextMenu}
      onKeyDown={(e) => {
        // Only the row itself: a nested control (selection button) activates natively.
        if (e.target !== e.currentTarget) return;
        // ⌘↩ / ⌘⇧↩ belong to the reply dock (send), not to the row.
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className="dm-mail-row dm-harbor-row @container/row flex min-h-[var(--thread-row-h)] shrink-0 cursor-pointer select-none items-start gap-2.5 px-[var(--row-px)] py-2.5 outline-none"
    >
      {/* Avatar (with unread badge) or unread dot, swapping smoothly to selection checkbox on hover/select */}
      {showAvatars ? (
        <div className="dm-row-avatar-lead mt-0.5">
          <div
            aria-hidden="true"
            className="dm-row-avatar-circle relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[calc(11px*var(--font-scale))] font-semibold text-white transition-opacity"
            style={{ backgroundColor: avatarColor(thread.senderEmail || senderText) }}
          >
            {initials}
            {thread.isUnread && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--panel-bg)] bg-[var(--accent)]" />
            )}
          </div>
          {renderSelectionButton()}
        </div>
      ) : (
        <div className="dm-row-lead mt-0.5">
          <span aria-hidden="true" className={`dm-row-lead-dot ${thread.isUnread ? 'bg-[var(--accent)]' : 'bg-transparent'}`} />
          {renderSelectionButton()}
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* Line 1: sender + attachment/reminder glyphs + timestamp */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className={`truncate text-[calc(13.5px*var(--font-scale))] leading-[1.3] text-[var(--text-primary)] ${thread.isUnread ? 'font-semibold' : 'font-medium'}`}>
            {senderText}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {accountTag && <AccountTagChip tag={accountTag} />}
            {thread.hasAttachments && <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />}
            {thread.reminderAt && <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--accent-solid)]" />}
            <span title={timestamp} className="shrink-0 whitespace-nowrap text-[calc(12px*var(--font-scale))] tabular-nums text-[var(--text-tertiary)]">
              <span className="@max-[420px]/row:hidden">{timestamp}</span>
              <span aria-hidden="true" className="hidden @max-[420px]/row:inline">{timestampCompact}</span>
            </span>
          </span>
        </div>

        {/* Line 2: label pill + subject */}
        <div className="flex min-w-0 items-center gap-1.5">
          {label && (
            <span
              className="max-w-[92px] shrink-0 truncate rounded-[4px] px-1.5 py-px text-[calc(11px*var(--font-scale))] font-medium leading-[15px]"
              style={{ color: label.color, backgroundColor: `color-mix(in srgb, ${label.color} 15%, transparent)` }}
            >
              {label.name}
            </span>
          )}
          <span className={`truncate text-[calc(13px*var(--font-scale))] leading-[1.32] ${thread.isUnread ? 'font-semibold text-[var(--text-primary)]' : 'font-normal text-[var(--text-secondary)]'}`}>
            {subject}
          </span>
        </div>

        {/* Line 3: preview + semantic match badge */}
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-[calc(12px*var(--font-scale))] leading-[1.35] text-[var(--text-secondary)]">{preview}</span>
          {isSemanticMatch && (
            <span
              data-semantic-match
              title="Matched by AI semantic search"
              aria-label="AI match"
              className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[color-mix(in_srgb,var(--ai-solid)_10%,transparent)] px-1.5 py-px text-[calc(11px*var(--font-scale))] font-semibold text-[var(--ai-solid)]"
            >
              <Sparkles aria-hidden="true" className="h-3 w-3" />
              <span>AI</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

const MemoThreadRow = React.memo(ThreadRow);
export { MemoThreadRow as ThreadRow };
