// What one conversation row says and offers. Pure.
import { isAutomatedThread } from '../../../shared/decision';
import { isSecurityDecision } from '../../../shared/inboxGroups';
import { formatLaterChip, laterTimeFor } from '../../../shared/inboxSections';
import { hasFutureReminder, threadHasLabel } from '../../../shared/mailboxView';
import { normalizePreview } from '../../../shared/textNormalizer';
import type { ActionKind, MailboxView, MailThread, ThreadDecision } from '../../../shared/types';
import type { WaitingInfo } from './waiting';

export type RowTagKind = 'invite' | 'security' | 'snoozed' | 'suggested' | 'draft' | 'waiting' | 'related' | 'protected';

export interface RowTag {
  kind: RowTagKind;
  text: string;
  title: string;
  tone: 'neutral' | 'accent' | 'info' | 'warning' | 'danger' | 'ai';
}

export interface RowContext {
  view: MailboxView;
  decision?: ThreadDecision | null;
  hasDraft?: boolean;
  related?: boolean;
  waiting?: WaitingInfo | null;
  /** When the invited event starts, if known. */
  inviteAt?: Date | null;
  inviteAllDay?: boolean;
  /** The matched message's text in search results. */
  excerpt?: string;
  /** The row is under review and left out because it is protected. */
  keptOut?: boolean;
}

export interface RowPreview { text: string; byAI: boolean }

export function rowPreview(thread: MailThread, context: RowContext): RowPreview {
  const { decision } = context;
  const reason = decision?.source === 'model' ? decision.reason.trim() : '';
  if (reason) return { text: reason, byAI: true };
  return { text: normalizePreview(context.excerpt || thread.snippet || ''), byAI: false };
}

/** Square avatar: the sender is a service. A sender the person calls a person stays round. */
export function isAutomatedSender(thread: MailThread, decision?: ThreadDecision | null): boolean {
  if (decision && (decision.decision === 'people' || decision.decision === 'reply')) return false;
  if (decision && !decision.protected && decision.decision !== 'event') return true;
  return isAutomatedThread(thread);
}

/** The address behind the name on the row, so one person keeps one colour. */
export function rowAvatarSeed(thread: MailThread, name: string): string {
  const own = thread.accountId.trim().toLowerCase();
  const sender = (thread.senderEmail || '').trim().toLowerCase();
  if (sender && sender !== own) return sender;
  const other = thread.to?.find(person => person.email && person.email.trim().toLowerCase() !== own
    && ((person.name || '').trim() === name || person.email.trim() === name));
  return other?.email.trim().toLowerCase() || name;
}

const MAX_TAGS = 2;
const LONG_WAIT_DAYS = 5;

/** Only what sets this conversation apart. */
export function rowTags(thread: MailThread, context: RowContext, now: Date = new Date()): RowTag[] {
  const { decision, waiting } = context;
  const tags: RowTag[] = [];
  if (context.keptOut) {
    tags.push({ kind: 'protected', text: 'Protected', title: 'Never archived together with a group', tone: 'accent' });
  }
  if (waiting) {
    tags.push({
      kind: 'waiting', text: waiting.label, tone: waiting.days >= LONG_WAIT_DAYS ? 'warning' : 'neutral',
      title: waiting.remindAt ? `No reply yet. Comes back ${formatLaterChip(new Date(waiting.remindAt), now)}` : 'No reply yet',
    });
  } else if (thread.reminderAt && hasFutureReminder(thread, now)) {
    const when = formatLaterChip(new Date(thread.reminderAt), now);
    tags.push({ kind: 'snoozed', text: when, title: `Snoozed until ${when}`, tone: 'neutral' });
  }
  if (decision) {
    if (decision.decision === 'event' || thread.signals?.inviteNeedsAnswer) {
      const at = context.inviteAt;
      const when = at ? (context.inviteAllDay ? formatLaterChip(at, now).replace(/,? \d\d:\d\d$/, '') : formatLaterChip(at, now)) : '';
      tags.push({ kind: 'invite', text: when || 'Invitation', title: when ? `Invitation for ${when}` : 'Calendar invitation', tone: 'info' });
    } else if (isSecurityDecision(thread, decision)) {
      tags.push({ kind: 'security', text: 'Security', title: 'Security notice', tone: 'danger' });
    } else if (decision.decision === 'later') {
      const when = formatLaterChip(laterTimeFor(decision, now), now);
      tags.push({ kind: 'suggested', text: when, title: `Can wait. Suggested snooze until ${when}`, tone: 'neutral' });
    }
  }
  if (context.hasDraft) tags.push({ kind: 'draft', text: 'Draft', title: 'You have an unsent reply', tone: 'warning' });
  if (context.related) tags.push({ kind: 'related', text: 'Related', title: 'Found by meaning, without your exact words', tone: 'ai' });
  return tags.slice(0, MAX_TAGS);
}

// --- Actions -----------------------------------------------------------------------

export type RowAction = 'archive' | 'toInbox' | 'unsnooze' | 'restore' | 'notSpam' | 'unmute' | 'snooze' | 'trash' | 'stopWaiting';

export const ROW_ACTION_LABELS: Record<RowAction, string> = {
  archive: 'Archive',
  toInbox: 'Move to inbox',
  unsnooze: 'Move to inbox',
  restore: 'Restore from Trash',
  notSpam: 'Not spam',
  unmute: 'Unmute',
  snooze: 'Snooze',
  trash: 'Move to Trash',
  stopWaiting: 'Stop waiting',
};

export const ROW_ACTION_KIND: Partial<Record<RowAction, ActionKind>> = {
  archive: 'markDone',
  toInbox: 'restoreInbox',
  restore: 'restoreFromTrash',
  notSpam: 'restoreFromSpam',
  trash: 'moveToTrash',
};

/** The main move for a conversation, from where it is. */
export function primaryRowAction(thread: MailThread, view: MailboxView, now: Date = new Date()): RowAction {
  if (threadHasLabel(thread, 'TRASH')) return 'restore';
  if (threadHasLabel(thread, 'SPAM')) return 'notSpam';
  if (view === 'muted') return 'unmute';
  const inInbox = threadHasLabel(thread, 'INBOX');
  if (inInbox && hasFutureReminder(thread, now)) return 'unsnooze';
  return inInbox ? 'archive' : 'toInbox';
}

export function canSnooze(thread: MailThread): boolean {
  return !threadHasLabel(thread, 'TRASH') && !threadHasLabel(thread, 'SPAM');
}

export function rowActions(thread: MailThread, view: MailboxView, waiting?: WaitingInfo | null, now: Date = new Date()): RowAction[] {
  if (view === 'waiting') return waiting ? ['stopWaiting'] : [];
  const actions: RowAction[] = [primaryRowAction(thread, view, now)];
  if (canSnooze(thread) && view !== 'muted') actions.push('snooze');
  if (!threadHasLabel(thread, 'TRASH')) actions.push('trash');
  return actions;
}

/** Splits `text` around the searched words. */
export function highlightParts(text: string, terms: readonly string[]): Array<{ text: string; hit: boolean }> {
  const words = terms.map(term => term.trim()).filter(term => term.length > 1).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (words.length === 0 || !text) return [{ text, hit: false }];
  return text.split(new RegExp(`(${words.join('|')})`, 'gi'))
    .map((part, index) => ({ text: part, hit: index % 2 === 1 }))
    .filter(part => part.text);
}
