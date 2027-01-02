// Everything the toolbar's More menu offers.
import {
  Archive, Bell, BellOff, CalendarCheck, CalendarClock, CalendarPlus, CalendarX, Clock, FileCode, FolderInput, Forward, Languages,
  Link2, MailMinus, MessageSquare, OctagonAlert, Printer, Reply, ReplyAll, X,
} from 'lucide-react';
import { hintLabel, type ActionKeyHints } from '../../lib/actionKeyHints';
import type { ActionMenuItem } from './ActionMenu';

export interface ReaderMenuInput {
  hints: ActionKeyHints;
  hasMessage: boolean;
  reply: (all: boolean) => void;
  forward: () => void;
  move?: () => void;
  createEvent: () => void;
  blockTime: () => void;
  invite?: { connected: boolean | null; busy: boolean; connect: () => void; answer: (status: 'accepted' | 'tentative' | 'declined') => void };
  ask?: () => void;
  translate?: () => void;
  muted: boolean;
  toggleMute: () => void;
  alwaysArchive?: () => void;
  unsubscribe?: () => void;
  spam?: () => void;
  print: () => void;
  original: () => void;
  closeLabel: string;
  close: () => void;
}

export function readerMenu(input: ReaderMenuInput): ActionMenuItem[] {
  const { hints, invite } = input;
  const off = !input.hasMessage;
  const groups: ActionMenuItem[][] = [
    [
      { id: 'reply', label: 'Reply', shortcut: hintLabel(hints.reply), icon: Reply, disabled: off, onSelect: () => input.reply(false) },
      { id: 'replyAll', label: 'Reply all', shortcut: hintLabel(hints.replyAll), icon: ReplyAll, disabled: off, onSelect: () => input.reply(true) },
      { id: 'forward', label: 'Forward', shortcut: hintLabel(hints.forward), icon: Forward, disabled: off, onSelect: input.forward },
    ],
    !invite ? [] : invite.connected === false
      ? [{ id: 'connectCalendar', label: 'Connect calendar to answer', icon: Link2, onSelect: invite.connect }]
      : [
        { id: 'acceptInvite', label: 'Accept invitation', shortcut: hintLabel(hints.acceptInvite), icon: CalendarCheck, disabled: invite.busy, onSelect: () => invite.answer('accepted') },
        { id: 'maybeInvite', label: 'Maybe', icon: CalendarClock, disabled: invite.busy, onSelect: () => invite.answer('tentative') },
        { id: 'declineInvite', label: 'Decline invitation', shortcut: hintLabel(hints.declineInvite), icon: CalendarX, disabled: invite.busy, onSelect: () => invite.answer('declined') },
      ],
    [
      ...(input.move ? [{ id: 'moveToSection', label: 'Move to group…', shortcut: hintLabel(hints.moveToSection), icon: FolderInput, onSelect: input.move }] : []),
      { id: 'calendarEvent', label: 'Create event…', icon: CalendarPlus, onSelect: input.createEvent },
      { id: 'planTime', label: 'Block time…', icon: Clock, disabled: off, onSelect: input.blockTime },
    ],
    [
      ...(input.ask ? [{ id: 'ask', label: 'Ask Dumka about this', icon: MessageSquare, tone: 'ai' as const, onSelect: input.ask }] : []),
      ...(input.translate ? [{ id: 'translate', label: 'Translate with AI', icon: Languages, tone: 'ai' as const, onSelect: input.translate }] : []),
    ],
    [
      input.muted
        ? { id: 'unmute', label: 'Unmute', icon: Bell, onSelect: input.toggleMute }
        : { id: 'mute', label: 'Mute', shortcut: hintLabel(hints.mute), icon: BellOff, onSelect: input.toggleMute },
      ...(input.alwaysArchive ? [{ id: 'senderRule', label: 'Always archive this sender…', icon: Archive, onSelect: input.alwaysArchive }] : []),
      ...(input.unsubscribe ? [{ id: 'unsubscribe', label: 'Unsubscribe…', icon: MailMinus, onSelect: input.unsubscribe }] : []),
      ...(input.spam ? [{ id: 'spam', label: 'Report spam', shortcut: hintLabel(hints.spam), icon: OctagonAlert, onSelect: input.spam }] : []),
    ],
    [
      { id: 'print', label: 'Print', icon: Printer, onSelect: input.print },
      { id: 'showOriginal', label: 'Show original', icon: FileCode, disabled: off, onSelect: input.original },
      { id: 'close', label: input.closeLabel, shortcut: 'Esc', icon: X, onSelect: input.close },
    ],
  ];
  return groups.filter(group => group.length > 0)
    .flatMap((group, index) => group.map((item, position) => (index > 0 && position === 0 ? { ...item, separatorBefore: true } : item)));
}
