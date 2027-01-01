import React from 'react';
import type { AccountTag } from '../../../../shared/accountTags';
import { Check, ChevronDown, ChevronRight, Paperclip, ShieldCheck } from 'lucide-react';
import { listTimestamp, listTimestampCompact } from '../../../../shared/dateFormat';
import { formatLaterChip, laterTimeFor } from '../../../../shared/inboxSections';
import { threadRowSender } from '../../../../shared/threadCounterparty';
import { threadNeedsInviteAnswer } from '../../../../shared/inviteRsvp';
import type { Decision, MailThread, ThreadDecision, ThreadDecisionSource } from '../../../../shared/types';
import type { HarborRowLayout, ThreadRowLayout } from '../../lib/inboxListItems';
import { decisionAttribution, type AttributionBadgeLabel } from './decisionAttribution';
import { HarborWave } from './HarborWave';
import './harborMailbox.css';

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="dm-harbor-kbd">{children}</kbd>;
}

export function KeyHint({ keys }: { keys: readonly string[] }) {
  if (keys.length === 0) return null;
  return (
    <span aria-hidden="true" className="inline-flex items-center gap-0.5">
      {keys.map((key, index) => <Kbd key={`${key}-${index}`}>{key}</Kbd>)}
    </span>
  );
}

/** Truthful attribution mark (`AI`, `Rule`, or `You`) for a sorted inbox conversation. */
export function DecisionSourceBadge({
  source,
  label,
  tooltip,
  compact = false,
}: {
  source: ThreadDecisionSource;
  label: AttributionBadgeLabel;
  tooltip: string;
  compact?: boolean;
}) {
  return (
    <span
      data-decision-source={source}
      title={tooltip}
      className={`dm-decision-badge ${compact ? 'dm-decision-badge--pill' : ''}`}
    >
      {label}
    </span>
  );
}

/** Invitation answers on Event rows (Yes / No chips, `Y` / `N`). */
export interface RowRsvp {
  /** null while the account's calendar access is being read. */
  calendarConnected: boolean | null;
  busy: boolean;
  onAnswer: (answer: 'accepted' | 'declined') => void;
  onConnectCalendar: () => void;
}

function stopRowKeys(event: React.KeyboardEvent) {
  // The row opens on Enter / Space; a chip handles its own activation.
  if (event.metaKey || event.ctrlKey || event.altKey) return; // ⌘↩ still reaches the reply dock
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
}

const CHIP_CLASS = 'inline-flex shrink-0 items-center gap-1 rounded-[var(--control-radius)] border px-1.5 py-px text-[calc(11.5px*var(--font-scale))] font-semibold leading-[18px] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] disabled:cursor-wait disabled:opacity-60';

function RsvpChips({ rsvp, subject }: { rsvp: RowRsvp; subject: string }) {
  if (rsvp.calendarConnected === false) {
    return (
      <button
        type="button"
        data-rsvp-chip="connect"
        title="Connect Google Calendar to answer invitations"
        onClick={(event) => { event.stopPropagation(); rsvp.onConnectCalendar(); }}
        onKeyDown={stopRowKeys}
        className={`${CHIP_CLASS} border-[var(--strong-border)] bg-[var(--panel-bg)] text-[var(--text-primary)] hover:bg-[var(--hover-row)]`}
      >
        Connect Calendar
      </button>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1" role="group" aria-label={`Answer invitation: ${subject}`}>
      <button
        type="button"
        data-rsvp-chip="yes"
        disabled={rsvp.busy}
        aria-keyshortcuts="Y"
        title="Accept and archive (Y)"
        onClick={(event) => { event.stopPropagation(); rsvp.onAnswer('accepted'); }}
        onKeyDown={stopRowKeys}
        className={`${CHIP_CLASS} border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent-solid)] hover:brightness-95`}
      >
        Yes <Kbd>Y</Kbd>
      </button>
      <button
        type="button"
        data-rsvp-chip="no"
        disabled={rsvp.busy}
        aria-keyshortcuts="N"
        title="Decline and archive (N)"
        onClick={(event) => { event.stopPropagation(); rsvp.onAnswer('declined'); }}
        onKeyDown={stopRowKeys}
        className={`${CHIP_CLASS} border-[var(--strong-border)] bg-[var(--panel-bg)] text-[var(--text-primary)] hover:bg-[var(--hover-row)]`}
      >
        No <Kbd>N</Kbd>
      </button>
    </span>
  );
}

/** Which account a row belongs to, shown only in lists that mix accounts. Text first; the dot is a visual aid. */
export function AccountTagChip({ tag }: { tag: AccountTag }) {
  return (
    <span
      data-account-tag
      title={tag.email}
      className="inline-flex max-w-[112px] shrink-0 items-center gap-1 rounded-[var(--control-radius)] border border-[var(--border)] bg-[var(--panel-bg)] px-1.5 py-px text-[calc(11px*var(--font-scale))] leading-[16px] text-[var(--text-secondary)]"
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
      {/* A narrow row (a conversation is open beside the list) keeps the subject readable: a short code instead of the label. */}
      <span className="truncate @max-[560px]/row:hidden">{tag.label}</span>
      <span aria-hidden="true" className="hidden font-medium @max-[560px]/row:inline">{tag.short}</span>
    </span>
  );
}

export interface SectionAction {
  label: string;
  keys: readonly string[];
  ariaKeyShortcuts?: string;
  onRun: () => void;
  busy?: boolean;
}

function ActionButton({ action }: { action: SectionAction }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        action.onRun();
      }}
      disabled={action.busy}
      aria-keyshortcuts={action.ariaKeyShortcuts}
      className="dm-harbor-section-action cursor-pointer"
    >
      <span>{action.busy ? 'Preparing…' : action.label}</span>
      <KeyHint keys={action.keys} />
    </button>
  );
}

export function SectionHeaderRow({
  decision,
  label,
  count,
  height,
  action,
  collapsible,
  onCollapse,
  includedCount,
  why,
}: {
  decision: Decision;
  label: string;
  count: number;
  height: number;
  action?: SectionAction;
  collapsible?: boolean;
  onCollapse?: () => void;
  /** How many of `count` the group action covers, when that is fewer (mail that arrived after the group was opened stays out). */
  includedCount?: number;
  /** Optional "Why?" disclosure button shown on the first section header. */
  why?: { open: boolean; onToggle: () => void };
}) {
  const headingId = `section-heading-${decision}`;
  const partial = includedCount !== undefined && includedCount < count;
  return (
    <div
      role="listitem"
      aria-labelledby={headingId}
      data-section-header={decision}
      style={{ height }}
      className="dm-section-header dm-harbor-section-header flex shrink-0 items-center gap-2 overflow-hidden px-[var(--row-px)]"
    >
      {collapsible ? (
        <button
          type="button"
          onClick={onCollapse}
          aria-expanded="true"
          aria-label={`Collapse ${label}`}
          title={`Collapse ${label}`}
          className="-ml-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--control-radius)] text-[var(--text-secondary)] hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : null}
      <h3
        id={headingId}
        className="flex min-w-0 items-baseline gap-2 text-[calc(13px*var(--font-scale))] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
      >
        <span className="truncate">{label}</span>
        <span
          className="shrink-0 text-[calc(12px*var(--font-scale))] font-normal tabular-nums text-[var(--text-tertiary)]"
          aria-label={partial
            ? `${includedCount} of ${count} conversations are in this group action; ${count - includedCount!} joined later`
            : `${count} ${count === 1 ? 'conversation' : 'conversations'}`}
          title={partial ? `${count - includedCount!} joined after you opened this group and ${count - includedCount! === 1 ? 'is' : 'are'} not included` : undefined}
        >
          {partial ? `${includedCount} of ${count}` : count}
        </span>
      </h3>
      <span className="flex-1" />
      <div className="flex shrink-0 items-center gap-1">
        {why ? (
          <button
            type="button"
            data-section-why
            aria-expanded={why.open}
            title="How inbox sorting and attribution work"
            onClick={(event) => {
              event.stopPropagation();
              why.onToggle();
            }}
            className={`dm-harbor-section-action cursor-pointer ${why.open ? 'bg-[var(--accent-surface)]' : ''}`}
          >
            <HarborWave className="h-3.5 w-4" />
            <span>Why?</span>
          </button>
        ) : null}
        {action ? <ActionButton action={action} /> : null}
      </div>
    </div>
  );
}

export function CollapsedGroupRow({
  decision,
  label,
  count,
  summary,
  height,
  isFocused,
  action,
  onExpand,
}: {
  decision: Decision;
  label: string;
  count: number;
  summary: string;
  height: number;
  isFocused: boolean;
  action?: SectionAction;
  onExpand: () => void;
}) {
  const conversations = `${count} ${count === 1 ? 'conversation' : 'conversations'}`;
  return (
    // The row is a list item; the expand control is a real button inside it,
    // so its expanded state and Enter / Space belong to that button, and the
    // group action button next to it activates on its own keys.
    <div
      role="listitem"
      data-group-row={decision}
      data-section-header={decision}
      data-focused={isFocused ? 'true' : undefined}
      onClick={onExpand}
      style={{ height }}
      className={`dm-collapsed-group dm-harbor-section-header relative flex shrink-0 cursor-pointer items-center gap-2 overflow-hidden px-[var(--row-px)] transition-colors ${
        isFocused ? '!bg-[var(--focus-row)]' : 'hover:bg-[var(--hover-row)]'
      }`}
    >
      {isFocused && <span aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-[2px] bg-[var(--accent-solid)]" />}
      <button
        type="button"
        data-group-expand={decision}
        aria-expanded={false}
        aria-label={`${label}, ${conversations}: ${summary}. Open the group.`}
        onClick={(event) => {
          event.stopPropagation();
          onExpand();
        }}
        className="-ml-1 flex min-w-0 flex-1 cursor-pointer items-center gap-2 self-stretch rounded-[var(--control-radius)] pl-1 text-left outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)]"
      >
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
        <span className="shrink-0 text-[calc(13px*var(--font-scale))] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">{label}</span>
        <span className="shrink-0 tabular-nums text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">{count}</span>
        <span className="min-w-0 flex-1 truncate text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">{summary}</span>
      </button>
      {action ? <ActionButton action={action} /> : null}
    </div>
  );
}

export function LateDividerRow({ count, height }: { count: number; height: number }) {
  return (
    <div
      role="listitem"
      style={{ height }}
      className="flex shrink-0 items-center border-b border-[var(--border)] bg-[var(--inset-surface)] px-[var(--row-px)] text-[calc(11.5px*var(--font-scale))] font-medium text-[var(--text-secondary)]"
    >
      Arrived after you opened this group ({count}) — not included
    </div>
  );
}

export function SearchHeaderRow({ label, height }: { label: string; height: number }) {
  return (
    <div
      role="presentation"
      style={{ height }}
      className="dm-harbor-section-header flex shrink-0 items-center px-[var(--row-px)] text-[calc(12px*var(--font-scale))] font-semibold tracking-[-0.01em] text-[var(--text-secondary)]"
    >
      {label}
    </div>
  );
}

interface SectionThreadRowProps {
  thread: MailThread;
  section: Decision;
  decision: ThreadDecision;
  layout: Exclude<ThreadRowLayout, 'flat'> | Exclude<HarborRowLayout, 'flat'>;
  height: number;
  isFocused: boolean;
  isOpened: boolean;
  isSelected: boolean;
  isSelectionModeActive: boolean;
  positionInSet: number;
  setSize: number;
  /** Rows of an opened Clear / Unsubscribe group. */
  group?: { inBatch: boolean; checked: boolean };
  onOpen: () => void;
  onToggleSelect: (event: React.MouseEvent) => void;
  onToggleChecked?: (checked: boolean) => void;
  onContextMenu: (event: React.MouseEvent) => void;
  /** Display name of the thread's account, so the row names the other party. */
  accountName?: string;
  /** Set in lists that mix accounts (unified inbox): which account this conversation is in. */
  accountTag?: AccountTag;
  /** Present on rows whose invitation still needs an answer. */
  rsvp?: RowRsvp;
  /** The section header already names one time for every Later row, so a narrow row need not repeat it. */
  laterTimeInHeader?: boolean;
}

// Not memoised: the list re-renders on every store change and passes fresh
// callbacks per row, so React.memo would only add a props comparison.
export function SectionThreadRow({
  thread,
  section,
  decision,
  layout,
  height,
  isFocused,
  isOpened,
  isSelected,
  isSelectionModeActive,
  positionInSet,
  setSize,
  group,
  onOpen,
  onToggleSelect,
  onToggleChecked,
  onContextMenu,
  accountName,
  accountTag,
  rsvp,
  laterTimeInHeader = false,
}: SectionThreadRowProps) {
  const sender = threadRowSender(thread, { email: thread.accountId, displayName: accountName });
  const subject = thread.subject.trim() || '(no subject)';
  const timestamp = listTimestamp(thread.lastMessageAt);
  const timestampCompact = listTimestampCompact(thread.lastMessageAt);
  const attribution = decisionAttribution(decision);
  const laterChip = section === 'later' ? formatLaterChip(laterTimeFor(decision)) : null;
  const hasRsvpChips = Boolean(rsvp && threadNeedsInviteAnswer(thread));
  const showProtectedTag = Boolean(group && !group.inBatch && decision.protected);
  const accessibilityLabel = [
    thread.isUnread ? 'Unread' : null,
    isOpened ? 'currently open' : null,
    isSelected ? 'selected' : null,
    group && group.inBatch ? (group.checked ? 'included in the group action' : 'excluded from the group action') : null,
    group && !group.inBatch ? 'not part of the group action' : null,
    accountTag ? `account ${accountTag.email}` : null,
    `from ${sender}`,
    `subject ${subject}`,
    attribution.srLabel,
    hasRsvpChips ? 'invitation needs an answer, Y accepts, N declines' : null,
    laterChip ? `suggested for ${laterChip}` : null,
    thread.hasAttachments ? 'has attachments' : null,
    timestamp ? `last message ${timestamp}` : null,
  ].filter(Boolean).join(', ');

  const leading = group ? (
    group.inBatch ? (
      <span className="dm-row-lead">
        <input
          type="checkbox"
          checked={group.checked}
          aria-label={`${group.checked ? 'Exclude' : 'Include'} ${sender}: ${subject}`}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => onToggleChecked?.(event.target.checked)}
          className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--accent-fill)]"
        />
      </span>
    ) : (
      <span aria-hidden="true" className="dm-row-lead" />
    )
  ) : (
    <span className="dm-row-lead">
      <span
        aria-hidden="true"
        className={`dm-row-lead-dot ${thread.isUnread ? 'bg-[var(--accent)]' : 'bg-transparent'}`}
      />
      <button
        type="button"
        aria-label={`${isSelected ? 'Deselect' : 'Select'} thread: ${subject}`}
        aria-pressed={isSelected}
        onClick={(event) => {
          event.stopPropagation();
          onToggleSelect(event);
        }}
        onKeyDown={stopRowKeys}
        className="dm-row-lead-check"
      >
        {isSelected && <Check aria-hidden="true" className="h-3 w-3 stroke-[3px]" />}
      </button>
    </span>
  );

  // In a narrow list (a conversation is open beside it) the chips would cut the
  // subject down to a few letters. There they show on the hovered row and on
  // the focused row that is not the open conversation: the open one answers
  // from its invitation card. `Y` / `N` work on the focused row either way.
  const eventChips = rsvp && hasRsvpChips ? (
    <span className={isOpened
      ? 'contents @max-[560px]/row:hidden'
      : isFocused ? 'contents' : 'contents @max-[560px]/row:hidden @max-[560px]/row:group-hover/row:contents'}
    >
      <RsvpChips rsvp={rsvp} subject={subject} />
    </span>
  ) : null;
  const accountChip = accountTag ? <AccountTagChip tag={accountTag} /> : null;
  const laterBadge = laterChip ? (
    <span
      className={`shrink-0 rounded-[var(--control-radius)] border border-[color-mix(in_srgb,var(--accent-solid)_45%,var(--border))] bg-[var(--accent-surface)] px-1.5 py-px text-[calc(11px*var(--font-scale))] font-medium text-[var(--accent-solid)] ${laterTimeInHeader ? '@max-[560px]/row:hidden' : ''}`}
    >
      {laterChip}
    </span>
  ) : null;
  const protectedTag = showProtectedTag ? (
    <span
      data-protected-row
      title="Protected from bulk archive actions"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-[4px] bg-[var(--accent-surface)] px-1.5 py-px text-[calc(10.5px*var(--font-scale))] font-medium text-[var(--accent-solid)]"
    >
      <ShieldCheck aria-hidden="true" className="h-3 w-3 shrink-0" />
      <span className="@max-[420px]/row:hidden">Protected</span>
    </span>
  ) : null;

  return (
    <div
      data-thread-row
      data-section={section}
      data-focused={!isOpened && !isSelected && isFocused ? 'true' : undefined}
      data-selected={isSelected ? 'true' : undefined}
      data-selecting={isSelectionModeActive ? 'true' : undefined}
      tabIndex={0}
      role="listitem"
      aria-current={isOpened ? 'true' : undefined}
      aria-label={accessibilityLabel}
      aria-posinset={positionInSet}
      aria-setsize={setSize}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) {
          onToggleSelect(event);
          return;
        }
        onOpen();
      }}
      onContextMenu={onContextMenu}
      onKeyDown={(event) => {
        // Only keys on the row itself: Space on the include checkbox toggles it,
        // Enter on a chip or the selection button activates that control.
        if (event.target !== event.currentTarget) return;
        // ⌘↩ / ⌘⇧↩ belong to the reply dock (send), not to the row.
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          // The row opens itself; keep the global handler from opening the focused thread too.
          event.stopPropagation();
          onOpen();
        }
      }}
      style={{ height }}
      className="dm-mail-row dm-harbor-row group/row @container/row flex shrink-0 cursor-pointer select-none flex-col justify-center gap-0.5 overflow-hidden px-[var(--row-px)] outline-none"
    >
      {layout === 'stacked' ? (
        <>
          {/* Line 1: leading dot/checkbox + sender + attachment + timestamp */}
          <div className="flex min-w-0 items-center gap-2">
            {leading}
            <span className={`min-w-0 flex-1 truncate text-[calc(14px*var(--font-scale))] leading-[1.3] text-[var(--text-primary)] ${thread.isUnread ? 'font-semibold' : 'font-medium'}`}>
              {sender}
            </span>
            {accountChip}
            {thread.hasAttachments && <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />}
            <span title={timestamp} className="shrink-0 whitespace-nowrap text-[calc(12px*var(--font-scale))] tabular-nums text-[var(--text-tertiary)]">
              {timestampCompact}
            </span>
          </div>
          {/* Line 2: distinct subject line + inline invitation/later chips */}
          <div className="flex min-w-0 items-center gap-2 pl-[26px]">
            <span className={`min-w-0 flex-1 truncate text-[calc(13px*var(--font-scale))] leading-[1.32] ${thread.isUnread ? 'font-semibold text-[var(--text-primary)]' : 'font-normal text-[var(--text-primary)]'}`}>
              {subject}
            </span>
            {eventChips}
            {laterBadge}
          </div>
          {/* Line 3: truthful attribution (AI / Rule / You) + reason */}
          <div className="flex min-w-0 items-center gap-1.5 pl-[26px]">
            <DecisionSourceBadge
              source={attribution.source}
              label={attribution.badge}
              tooltip={attribution.tooltip}
            />
            <span
              title={attribution.tooltip}
              className="min-w-0 flex-1 truncate text-[calc(12.5px*var(--font-scale))] leading-[1.3] text-[var(--text-secondary)]"
            >
              {attribution.reason}
            </span>
            {protectedTag}
          </div>
        </>
      ) : layout === 'twoLine' ? (
        <>
          <div className="flex min-w-0 items-center gap-2">
            {leading}
            <span className={`max-w-[38%] shrink-0 truncate text-[calc(13px*var(--font-scale))] leading-[1.3] text-[var(--text-primary)] ${thread.isUnread ? 'font-semibold' : 'font-medium'}`}>
              {sender}
            </span>
            <span className={`min-w-0 flex-1 truncate text-[calc(13px*var(--font-scale))] leading-[1.3] ${thread.isUnread ? 'font-semibold text-[var(--text-primary)]' : 'font-normal text-[var(--text-secondary)]'}`}>
              {subject}
            </span>
            {thread.hasAttachments && <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />}
            {eventChips}
            {laterBadge}
            {accountChip}
            <span title={timestamp} className="shrink-0 whitespace-nowrap text-[calc(12px*var(--font-scale))] tabular-nums text-[var(--text-tertiary)]">
              <span className="@max-[560px]/row:hidden">{timestamp}</span>
              <span aria-hidden="true" className="hidden @max-[560px]/row:inline">{timestampCompact}</span>
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1.5 pl-[26px]">
            <DecisionSourceBadge
              source={attribution.source}
              label={attribution.badge}
              tooltip={attribution.tooltip}
            />
            <span
              title={attribution.tooltip}
              className="min-w-0 flex-1 truncate text-[calc(12px*var(--font-scale))] leading-[1.25] text-[var(--text-secondary)]"
            >
              {attribution.reason}
            </span>
            {protectedTag}
          </div>
        </>
      ) : (
        <div className="flex min-w-0 items-center gap-2">
          {leading}
          <span className={`w-[30%] max-w-[190px] shrink-0 truncate text-[calc(13px*var(--font-scale))] leading-[1.3] text-[var(--text-primary)] ${thread.isUnread ? 'font-semibold' : 'font-medium'}`}>
            {sender}
          </span>
          <span className="min-w-0 flex-1 truncate text-[calc(13px*var(--font-scale))] leading-[1.3]">
            <span className={thread.isUnread ? 'font-semibold text-[var(--text-primary)]' : 'font-normal text-[var(--text-secondary)]'}>{subject}</span>
            {attribution.hasExplicitReason ? (
              <span title={attribution.tooltip} className="text-[var(--text-tertiary)] @max-[480px]/row:hidden"> · {attribution.reason}</span>
            ) : null}
          </span>
          {protectedTag}
          <DecisionSourceBadge
            source={attribution.source}
            label={attribution.badge}
            tooltip={attribution.tooltip}
            compact
          />
          {thread.hasAttachments && <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />}
          {eventChips}
          {laterBadge}
          {accountChip}
          <span title={timestamp} className="shrink-0 whitespace-nowrap text-[calc(12px*var(--font-scale))] tabular-nums text-[var(--text-tertiary)]">
            <span className="@max-[560px]/row:hidden">{timestamp}</span>
            <span aria-hidden="true" className="hidden @max-[560px]/row:inline">{timestampCompact}</span>
          </span>
        </div>
      )}
    </div>
  );
}
