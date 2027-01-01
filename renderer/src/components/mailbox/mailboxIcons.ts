import { BellOff, FileText, Inbox, OctagonAlert, Send, Clock, Hourglass, Archive, Trash2 } from 'lucide-react';
import type { MailboxView } from '../../../../shared/types';

export const MAILBOX_ICONS: Record<MailboxView, typeof Inbox> = {
  inbox: Inbox,
  later: Clock,
  waiting: Hourglass,
  drafts: FileText,
  sent: Send,
  allMail: Archive,
  trash: Trash2,
  spam: OctagonAlert,
  muted: BellOff,
};
