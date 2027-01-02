import {
  Archive, ArrowDown, ArrowDownWideNarrow, ArrowRight, ArrowUp, BellOff, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus,
  CalendarX, Clock, CloudDownload, Compass, ContactRound, Download, FolderInput, Forward, History, Keyboard, Layers, ListFilter,
  Mail, MailOpen, OctagonAlert, PanelLeft, Paperclip, RefreshCw, Reply, ReplyAll, Search, Settings, Sparkles, SquarePen, SunMoon,
  Tag, Trash2, Undo2, UserRound, Users, type LucideIcon,
} from 'lucide-react';
import { MAILBOX_VIEW_ORDER } from '../../../../../shared/mailboxNavigation';
import { MAILBOX_ICONS } from '../../mailbox/mailboxIcons';

const ICONS: Record<string, LucideIcon> = {
  ...Object.fromEntries(MAILBOX_VIEW_ORDER.map(view => [`open-mailbox-${view}`, MAILBOX_ICONS[view]])),
  'open-calendar': CalendarDays, 'search-mail': Search, 'search-for': Search, 'browse-files': Paperclip, 'toggle-files': Paperclip,
  'show-schedule': CalendarClock, 'toggle-unified-inbox': Layers, 'open-activity': History, 'open-people': ContactRound,
  'toggle-sidebar': PanelLeft, 'open-accounts': Users,
  'mark-done': Archive, 'archive-clear-section': Archive, 'mark-read': MailOpen, 'mark-unread': Mail, 'move-trash': Trash2,
  'move-spam': OctagonAlert, 'ignore-thread': BellOff, 'set-reminder': Clock, 'remind-later-section': Clock, 'move-to-section': FolderInput,
  'accept-invitation': CalendarCheck, 'decline-invitation': CalendarX, 'undo-last-action': Undo2, 'show-contact': UserRound,
  reply: Reply, 'reply-all': ReplyAll, forward: Forward, 'create-calendar-event-from-thread': CalendarPlus,
  'toggle-inbox-order': ArrowDownWideNarrow, 'next-section': ArrowDown, 'previous-section': ArrowUp,
  'cache-visible-bodies': Download, 'resume-older-mail-indexing': CloudDownload,
  'open-contacts': ContactRound, 'open-labels': Tag, 'open-rules': ListFilter, 'keyboard-shortcuts': Keyboard, 'toggle-theme': SunMoon,
  'ask-about': Sparkles,
  navigation: Compass, mail: Mail, inbox: Layers, conversations: Mail, compose: SquarePen, ai: Sparkles, sync: RefreshCw, settings: Settings,
};

export function paletteIcon(command: { id: string; group: string }): LucideIcon {
  return ICONS[command.id] ?? ICONS[command.group] ?? ArrowRight;
}

export function isAICommand(command: { id: string; group: string }): boolean {
  return command.group === 'ai' || command.id === 'ask-about';
}
