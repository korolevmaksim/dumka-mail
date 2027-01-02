import type { KeyboardEvent, MouseEvent } from 'react';
import { AlarmClock, Calendar, Check, Clock, Paperclip, ShieldAlert, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';
import type { AccountTag } from '../../../shared/accountTags';
import { threadEntryKey } from '../../../shared/inboxSections';
import { listTimestamp, listTimestampCompact } from '../../../shared/dateFormat';
import { threadRowSender } from '../../../shared/threadCounterparty';
import type { Decision, MailThread } from '../../../shared/types';
import {
  ROW_ACTION_LABELS, highlightParts, isAutomatedSender, rowAvatarSeed, rowPreview, rowTags,
  type RowAction, type RowContext, type RowTagKind,
} from '../lib/threadRowModel';
import { ROW_ACTION_ICONS } from './mailbox/mailboxIcons';
import { Avatar, IconButton, Tag } from './ui';
import './mailbox/mailbox.css';

const TAG_ICONS: Partial<Record<RowTagKind, LucideIcon>> = {
  invite: Calendar, security: ShieldAlert, snoozed: Clock, suggested: AlarmClock,
  related: Sparkles, protected: ShieldCheck,
};

/** Invitation answers on a row whose event time is shown. */
export interface RowRsvp {
  busy: boolean;
  yesTitle: string;
  noTitle: string;
  onAnswer: (answer: 'accepted' | 'declined') => void;
}

export interface RowLabelMark { name: string; color: string; title: string }

interface ThreadRowProps {
  thread: MailThread;
  context: RowContext;
  height?: number;
  section?: Decision;
  isFocused: boolean;
  isOpened: boolean;
  showAvatars: boolean;
  avatarSize?: number;
  isSelected: boolean;
  isSelectionModeActive: boolean;
  /** Display name of the thread's account, so the row names the other party, not the account. */
  accountName?: string;
  /** Set in lists that mix accounts: which account this conversation is in. */
  accountTag?: AccountTag;
  label?: RowLabelMark | null;
  terms?: readonly string[];
  positionInSet?: number;
  setSize?: number;
  /** Present while the row's group is under review. */
  review?: { inBatch: boolean; checked: boolean };
  rsvp?: RowRsvp;
  actions?: readonly RowAction[];
  actionTitle?: (action: RowAction) => string;
  onAction?: (action: RowAction) => void;
  onClick: () => void;
  onToggleSelect: (event: MouseEvent) => void;
  onToggleChecked?: (checked: boolean) => void;
  onContextMenu: (event: { clientX: number; clientY: number }) => void;
}

const NO_TERMS: readonly string[] = [];

function stopRowKeys(event: KeyboardEvent) {
  // A control inside the row handles its own activation; ⌘↩ still reaches the reply dock.
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
}

function Marked({ text, terms }: { text: string; terms: readonly string[] }) {
  if (terms.length === 0) return <>{text}</>;
  return <>{highlightParts(text, terms).map((part, index) => (part.hit ? <mark key={index}>{part.text}</mark> : part.text))}</>;
}

/** Which account a row belongs to. Text first; the dot only helps the eye. */
export function AccountMark({ tag }: { tag: AccountTag }) {
  return (
    <span data-account-tag className="ml-acc" title={tag.email}>
      <i style={{ background: tag.color }} />
      <span className="ml-acc-long">{tag.label}</span>
      <span className="ml-acc-short" aria-hidden="true">{tag.short}</span>
    </span>
  );
}

// Not memoised: the list passes fresh callbacks per row on every store change.
export function ThreadRow({
  thread, context, height, section, isFocused, isOpened, showAvatars, avatarSize = 28, isSelected, isSelectionModeActive,
  accountName, accountTag, label, terms = NO_TERMS, positionInSet, setSize, review, rsvp, actions, actionTitle,
  onAction, onClick, onToggleSelect, onToggleChecked, onContextMenu,
}: ThreadRowProps) {
  const sender = threadRowSender(thread, { email: thread.accountId, displayName: accountName });
  const subject = thread.subject.trim() || '(no subject)';
  const preview = rowPreview(thread, context);
  const tags = rowTags(thread, context);
  const timestamp = listTimestamp(thread.lastMessageAt);
  const outgoing = (context.view === 'sent' || context.view === 'waiting') && thread.signals?.fromUser;
  const answers = rsvp && context.inviteAt ? rsvp : null;
  const accessibilityLabel = [
    thread.isUnread ? 'Unread' : null,
    isOpened ? 'currently open' : null,
    isSelected ? 'selected' : null,
    review ? (!review.inBatch ? 'not part of the group action' : review.checked ? 'included in the group action' : 'excluded from the group action') : null,
    accountTag ? `account ${accountTag.email}` : null,
    `${outgoing ? 'to' : 'from'} ${sender}`,
    `subject ${subject}`,
    label ? `label ${label.title}` : null,
    preview.text ? `${preview.byAI ? 'AI reason' : 'preview'} ${preview.text}` : null,
    ...tags.map(tag => (tag.kind === 'waiting' ? `waiting ${tag.text}` : tag.title)),
    answers ? 'invitation needs an answer' : null,
    thread.hasAttachments ? 'has attachments' : null,
    timestamp ? `last message ${timestamp}` : null,
  ].filter(Boolean).join(', ');

  const stop = (run: () => void) => (event: MouseEvent) => { event.stopPropagation(); run(); };

  return (
    <div
      data-thread-row
      data-thread-key={threadEntryKey(thread)}
      data-section={section}
      data-unread={thread.isUnread || undefined}
      data-focused={!isOpened && !isSelected && isFocused ? 'true' : undefined}
      data-selected={isSelected ? 'true' : undefined}
      data-selecting={isSelectionModeActive ? 'true' : undefined}
      data-excluded={review?.inBatch && !review.checked ? 'true' : undefined}
      tabIndex={0}
      role="listitem"
      aria-current={isOpened ? 'true' : undefined}
      aria-label={accessibilityLabel}
      aria-posinset={positionInSet}
      aria-setsize={setSize}
      style={{ height }}
      className="ml-row"
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) onToggleSelect(event);
        else onClick();
      }}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onContextMenu(event); }}
      onKeyDown={event => {
        // Only keys on the row itself; ⌘↩ / ⌘⇧↩ belong to the reply dock.
        if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onContextMenu({ clientX: rect.left + 48, clientY: rect.top + rect.height / 2 });
          return;
        }
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        // The row opens itself; keep the global handler from opening the focused thread too.
        event.stopPropagation();
        onClick();
      }}
    >
      <span aria-hidden="true" className="ml-dot" />
      <span className="ml-lead" data-review={review ? 'true' : undefined}>
        {review ? (review.inBatch && (
          <button type="button" role="checkbox" className="ml-check" aria-checked={review.checked} data-review-check
            aria-label={`Include ${sender}: ${subject}`} title={review.checked ? 'Keep in inbox' : 'Archive with the others'}
            onClick={stop(() => onToggleChecked?.(!review.checked))} onKeyDown={stopRowKeys}>
            {review.checked && <Check aria-hidden="true" />}
          </button>
        )) : (
          <>
            {showAvatars && <Avatar name={sender} seed={rowAvatarSeed(thread, sender)} size={avatarSize} automated={!outgoing && isAutomatedSender(thread, context.decision)} />}
            <button type="button" className="ml-check" aria-pressed={isSelected} data-select-check
              aria-label={`${isSelected ? 'Deselect' : 'Select'} conversation: ${subject}`}
              title={isSelected ? 'Deselect' : 'Select'}
              onClick={event => { event.stopPropagation(); onToggleSelect(event); }} onKeyDown={stopRowKeys}>
              {isSelected && <Check aria-hidden="true" />}
            </button>
          </>
        )}
      </span>
      <div className="ml-body">
        <div className="ml-l">
          <span className="ml-name">{outgoing && <span className="ml-to">To </span>}{sender}</span>
          {accountTag && <AccountMark tag={accountTag} />}
          <span className="ml-grow" />
          <time className="ml-time" dateTime={thread.lastMessageAt} title={timestamp}>{listTimestampCompact(thread.lastMessageAt)}</time>
        </div>
        <div className="ml-l">
          <span className="ml-sub"><Marked text={subject} terms={terms} /></span>
          {thread.hasAttachments && <Paperclip aria-hidden="true" className="ml-clip" />}
        </div>
        <div className="ml-l ml-l3">
          <span className="ml-prev" data-decision-source={preview.byAI ? 'model' : undefined} title={preview.byAI ? `AI: ${preview.text}` : undefined}>
            {preview.byAI && <Sparkles aria-hidden="true" />}
            <Marked text={preview.text} terms={terms} />
          </span>
          {label && <span className="ml-label" title={label.title} data-row-label><i style={{ background: label.color }} /><span>{label.name}</span></span>}
          {tags.map(tag => (
            <span key={tag.kind} className="contents" data-row-tag={tag.kind}
              data-semantic-match={tag.kind === 'related' || undefined} data-protected-row={tag.kind === 'protected' || undefined}>
              <Tag tone={tag.tone} icon={TAG_ICONS[tag.kind]} title={tag.title}>{tag.text}</Tag>
            </span>
          ))}
          {answers && (
            <span className="ml-rsvp" role="group" aria-label={`Answer invitation: ${subject}`}>
              <button type="button" className="ui-link" data-rsvp-chip="yes" disabled={answers.busy} title={answers.yesTitle}
                onClick={stop(() => answers.onAnswer('accepted'))} onKeyDown={stopRowKeys}>Yes</button>
              <button type="button" className="ui-link" data-rsvp-chip="no" disabled={answers.busy} title={answers.noTitle}
                onClick={stop(() => answers.onAnswer('declined'))} onKeyDown={stopRowKeys}>No</button>
            </span>
          )}
        </div>
      </div>
      {actions && actions.length > 0 && !isSelectionModeActive && (
        <div className="ml-acts" onClick={event => event.stopPropagation()} onKeyDown={stopRowKeys}>
          {actions.map(action => (
            <IconButton key={action} icon={ROW_ACTION_ICONS[action]} label={ROW_ACTION_LABELS[action]}
              title={actionTitle?.(action)} data-row-action={action} tabIndex={-1} onClick={() => onAction?.(action)} />
          ))}
        </div>
      )}
    </div>
  );
}
