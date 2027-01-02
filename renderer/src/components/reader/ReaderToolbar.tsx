// The one row of actions above an open conversation. Labels collapse to icons
// when the reading area is narrow; names and tooltips stay.
import type { ReactNode } from 'react';
import {
  Archive, ArchiveRestore, ArrowLeft, Bell, Clock, Ellipsis, Inbox, Mail, MailOpen, PanelRight, Sparkles, Tag, Trash2, type LucideIcon,
} from 'lucide-react';
import { withKey } from '../../../../shared/appKeymap';
import { formatDateTime } from '../../../../shared/dateFormat';
import { hintLabel, type ActionKeyHint, type ActionKeyHints } from '../../lib/actionKeyHints';
import type { PrimaryAction } from '../../lib/threadHeader';
import { Button, IconButton } from '../ui';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';

export const PRIMARY_ACTIONS: Record<PrimaryAction, { label: string; icon: LucideIcon }> = {
  archive: { label: 'Archive', icon: Archive },
  moveToInbox: { label: 'Move to inbox', icon: Inbox },
  unsnooze: { label: 'Move to inbox', icon: Inbox },
  unmute: { label: 'Unmute', icon: Bell },
  notSpam: { label: 'Not spam', icon: Inbox },
  restore: { label: 'Restore', icon: ArchiveRestore },
};

interface ToolProps {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  testId: string;
  hint?: ActionKeyHint;
  shortcut?: string;
  ai?: boolean;
}

/** Clicks stay here: the window closes open menus on any click that reaches it. */
const own = (run: () => void) => (event: { stopPropagation: () => void }) => {
  event.stopPropagation();
  run();
};

function LabelledTool({ label, icon, onClick, testId, hint, shortcut, ai }: ToolProps) {
  return (
    <Button variant={ai ? 'aiGhost' : 'ghost'} icon={icon} onClick={own(onClick)} aria-label={label}
      aria-keyshortcuts={hint?.aria} title={withKey(label, shortcut ?? (hint && hintLabel(hint)))} data-reader-action={testId}>
      <span className="reader-tool-label">{label}</span>
    </Button>
  );
}

function IconTool({ label, icon, onClick, testId, hint, expanded, pressed }: ToolProps & { expanded?: boolean; pressed?: boolean }) {
  return (
    <IconButton icon={icon} label={label} onClick={own(onClick)} aria-keyshortcuts={hint?.aria} aria-expanded={expanded}
      aria-pressed={pressed} aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      title={withKey(label, hint && hintLabel(hint))} data-reader-action={testId} />
  );
}

export interface ReaderToolbarProps {
  /** The subject, while the title itself is scrolled out of view. */
  title: string | null;
  /** The reader took the place of the list, so leaving it goes back. */
  showBack: boolean;
  backLabel: string;
  onClose: () => void;
  primary: PrimaryAction;
  onPrimary: () => void;
  onSnooze: () => void;
  reminderAt: string | null | undefined;
  labelMenuOpen: boolean;
  onLabels: () => void;
  /** The label menu, anchored under its button. */
  children?: ReactNode;
  unread: boolean;
  onToggleRead: () => void;
  /** Absent in Trash. */
  onTrash?: () => void;
  /** Absent when AI may not read this mail. */
  onSummarize?: () => void;
  summarizeKey?: string;
  panelOpen: boolean;
  onTogglePanel: () => void;
  hints: Pick<ActionKeyHints, 'archive' | 'later' | 'trash' | 'toggleRead'>;
  moreItems: ActionMenuItem[];
}

export function ReaderToolbar(props: ReaderToolbarProps) {
  const { hints, primary, reminderAt } = props;
  const main = PRIMARY_ACTIONS[primary];
  const snoozed = reminderAt && Date.parse(reminderAt) > Date.now() ? formatDateTime(reminderAt) : '';
  return (
    <div className="ui-toolbar reader-toolbar print-hidden" role="toolbar" aria-label="Conversation actions" data-reader-actions>
      {props.showBack && <IconTool label={props.backLabel} icon={ArrowLeft} onClick={props.onClose} testId="close" />}
      <LabelledTool label={main.label} icon={main.icon} onClick={props.onPrimary}
        testId={primary === 'archive' ? 'archive' : primary} hint={primary === 'archive' ? hints.archive : undefined} />
      <Button variant="ghost" icon={Clock} onClick={own(props.onSnooze)} aria-keyshortcuts={hints.later.aria}
        aria-label={snoozed ? `Snoozed until ${snoozed}` : 'Snooze'} data-snoozed={snoozed ? '' : undefined}
        title={withKey(snoozed ? `Snoozed until ${snoozed}` : 'Snooze', hintLabel(hints.later))} data-reader-action="later">
        <span className="reader-tool-label">Snooze</span>
      </Button>
      <div className="reader-anchor">
        <IconTool label="Label" icon={Tag} onClick={props.onLabels} testId="label" expanded={props.labelMenuOpen} />
        {props.children}
      </div>
      <IconTool label={props.unread ? 'Mark read' : 'Mark unread'} icon={props.unread ? MailOpen : Mail}
        onClick={props.onToggleRead} testId="toggleRead" hint={hints.toggleRead} />
      {props.onTrash && <IconTool label="Move to Trash" icon={Trash2} onClick={props.onTrash} testId="trash" hint={hints.trash} />}
      <ActionMenu label="More actions" items={props.moreItems} testId="more" align="left" triggerClassName="ui-icon-btn">
        <Ellipsis aria-hidden="true" />
      </ActionMenu>
      <span className="reader-toolbar-title" aria-hidden="true">{props.title}</span>
      {props.onSummarize && (
        <LabelledTool label="Summarize" icon={Sparkles} ai onClick={props.onSummarize} testId="summarize" shortcut={props.summarizeKey} />
      )}
      <IconTool label="Side panel" icon={PanelRight} onClick={props.onTogglePanel} testId="panel" pressed={props.panelOpen} />
    </div>
  );
}
