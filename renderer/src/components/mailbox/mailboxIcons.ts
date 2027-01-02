import {
  Archive, ArchiveRestore, Bell, BellOff, CircleCheck, CircleDot, Clock, FilePenLine, Hourglass, Inbox, Layers,
  OctagonAlert, Send, Trash2, Users, type LucideIcon,
} from 'lucide-react';
import type { InboxGroup } from '../../../../shared/inboxGroups';
import type { MailboxView } from '../../../../shared/types';
import type { RowAction } from '../../lib/threadRowModel';

export const MAILBOX_ICONS: Record<MailboxView, typeof Inbox> = {
  inbox: Inbox,
  later: Clock,
  waiting: Hourglass,
  drafts: FilePenLine,
  sent: Send,
  allMail: Archive,
  trash: Trash2,
  spam: OctagonAlert,
  muted: BellOff,
};

export const INBOX_GROUP_ICONS: Record<InboxGroup, LucideIcon> = {
  needsYou: CircleDot,
  people: Users,
  updates: Bell,
  lowPriority: Layers,
};

export const ROW_ACTION_ICONS: Record<RowAction, LucideIcon> = {
  archive: Archive,
  toInbox: Inbox,
  unsnooze: Inbox,
  restore: ArchiveRestore,
  notSpam: Inbox,
  unmute: Bell,
  snooze: Clock,
  trash: Trash2,
  stopWaiting: CircleCheck,
};
