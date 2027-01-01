// The flat row above an open conversation. Labels collapse to icons when the
// reading area is narrow; names and tooltips stay.
import type { ReactNode } from 'react';
import { Archive, ArrowLeft, CalendarPlus, Clock, MoreHorizontal, Trash2, X, type LucideIcon } from 'lucide-react';
import { formatLaterChip } from '../../../../shared/inboxSections';
import { hintLabel, type ActionKeyHint } from '../../lib/actionKeyHints';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';

interface ToolButtonProps {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  testId: string;
  /** Shown beside the icon while there is room. */
  text?: string;
  hint?: ActionKeyHint;
  disabled?: boolean;
  disabledReason?: string;
  /** Toggle-like state, also said in the label. */
  pressed?: boolean;
}

function ToolButton({ label, icon: Icon, onClick, testId, text, hint, disabled, disabledReason, pressed }: ToolButtonProps) {
  const keys = hint ? hintLabel(hint) : '';
  return (
    <button
      type="button"
      onClick={event => {
        event.stopPropagation();
        onClick();
      }}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={hint?.aria}
      title={disabled && disabledReason ? disabledReason : keys ? `${label} (${keys})` : label}
      data-reader-action={testId}
      className="reader-tool"
    >
      <Icon aria-hidden="true" />
      {text && <span>{text}</span>}
    </button>
  );
}

export interface ReaderToolbarProps {
  /** The subject, while the title itself is scrolled out of view. */
  title: string | null;
  /** The reader took the place of the list, so leaving it goes back. */
  showBack: boolean;
  backLabel: string;
  onClose: () => void;
  onArchive: () => void;
  canArchive: boolean;
  onLater: () => void;
  reminderAt: string | null | undefined;
  onCalendarEvent: () => void;
  /** Absent in Trash, where More offers Restore. */
  onTrash?: () => void;
  hints: Record<'archive' | 'later' | 'trash', ActionKeyHint>;
  moreItems: ActionMenuItem[];
  /** Popovers anchored to the right edge (label menu). */
  children?: ReactNode;
}

export function ReaderToolbar({
  title, showBack, backLabel, onClose, onArchive, canArchive, onLater, reminderAt, onCalendarEvent, onTrash, hints, moreItems, children,
}: ReaderToolbarProps) {
  const reminder = reminderAt ? new Date(reminderAt) : null;
  const reminderText = reminder && Number.isFinite(reminder.getTime()) ? formatLaterChip(reminder) : null;
  return (
    <div className="reader-toolbar print-hidden" role="toolbar" aria-label="Conversation actions" data-reader-actions>
      <ToolButton label={showBack ? backLabel : 'Close conversation'} icon={showBack ? ArrowLeft : X} onClick={onClose} testId="close" />
      <ToolButton
        label="Archive" text="Archive" icon={Archive} onClick={onArchive} testId="archive" hint={hints.archive}
        disabled={!canArchive} disabledReason="This conversation is not in the inbox"
      />
      <ToolButton
        label={reminderText ? `Later · ${reminderText}` : 'Later'} text={reminderText ? `Later · ${reminderText}` : 'Later'}
        icon={Clock} onClick={onLater} testId="later" hint={hints.later} pressed={Boolean(reminderAt)}
      />
      <ToolButton label="Create a linked calendar event" icon={CalendarPlus} onClick={onCalendarEvent} testId="calendar" />
      {onTrash && <ToolButton label="Move to Trash" icon={Trash2} onClick={onTrash} testId="trash" hint={hints.trash} />}
      <span className="reader-toolbar-title" aria-hidden="true" title={title ?? undefined}>{title}</span>
      <div className="reader-toolbar-end">
        <ActionMenu label="Conversation tools" triggerTitle="Reply, print, labels and more" items={moreItems} testId="more" triggerClassName="reader-tool">
          <span>Thread</span>
          <MoreHorizontal aria-hidden="true" />
        </ActionMenu>
        {children}
      </div>
    </div>
  );
}
