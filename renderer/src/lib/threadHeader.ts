import { SENDER_SECTION_REASON } from '../../../shared/decision';
import type { InboxPlacement } from '../../../shared/inboxGroups';
import { hasFutureReminder, threadHasLabel } from '../../../shared/mailboxView';
import type { AttachmentMetadata, MailboxView, MailMessage, MailThread, ThreadDecision } from '../../../shared/types';
import { messageCounterparty } from '../../../shared/threadCounterparty';

export type ThreadHeaderMessagesStatus = 'idle' | 'loading' | 'ready';

export interface ThreadHeaderIdentity {
  senderName: string;
  senderEmail: string;
  source: 'message' | 'thread-fallback';
}

interface ThreadHeaderIdentityOptions {
  messagesKey?: string | null;
  status?: ThreadHeaderMessagesStatus;
}

function threadMessagesKey(thread: Pick<MailThread, 'accountId' | 'id'>): string {
  return `${thread.accountId}:${thread.id}`;
}

export function resolveThreadHeaderIdentity(
  thread: MailThread,
  messages: MailMessage[],
  options: ThreadHeaderIdentityOptions = {},
): ThreadHeaderIdentity | null {
  const expectedKey = threadMessagesKey(thread);
  const messagesKey = options.messagesKey ?? expectedKey;
  const status = options.status ?? 'ready';

  if (status !== 'ready' || messagesKey !== expectedKey) {
    return null;
  }

  const threadMessages = messages.filter(message => (
    message.threadId === thread.id && message.accountId === thread.accountId
  ));

  // The other party: the first sender, or the latest sender who is not the
  // account when the account started the thread.
  const counterparty = messageCounterparty(threadMessages, thread.accountId);
  if (counterparty) {
    return {
      senderName: counterparty.name,
      senderEmail: counterparty.email,
      source: 'message',
    };
  }

  return {
    senderName: (thread.senderNames[0] || thread.senderEmail).trim(),
    senderEmail: thread.senderEmail,
    source: 'thread-fallback',
  };
}

/** The few words beside the group: who put the conversation there, or the rule's reason. */
export function placementSource(decision: Pick<ThreadDecision, 'source' | 'reason'>, placement: Pick<InboxPlacement, 'reason'>): string {
  switch (decision.source) {
    case 'model': return 'Sorted by AI';
    case 'user': return decision.reason === SENDER_SECTION_REASON ? decision.reason : 'Moved by you';
    case 'rule': return placement.reason;
    default: { const never: never = decision.source; return never; }
  }
}

export function placementDetail(decision: Pick<ThreadDecision, 'source' | 'reason' | 'protected'>, placement: Pick<InboxPlacement, 'reason'>): string {
  const source = placementSource(decision, placement);
  const parts = [source, placement.reason !== source && placement.reason !== 'Moved here by you' ? placement.reason : ''];
  if (decision.protected) parts.push('Protected from bulk actions');
  return parts.filter(Boolean).join(' · ');
}

export type PrimaryAction = 'archive' | 'moveToInbox' | 'unsnooze' | 'unmute' | 'notSpam' | 'restore';

/** The first button of the toolbar: out of the inbox, or back into it. */
export function primaryAction(thread: Pick<MailThread, 'labelIds' | 'reminderAt'>, view: MailboxView, now: Date = new Date()): PrimaryAction {
  if (view === 'trash' || threadHasLabel(thread, 'TRASH')) return 'restore';
  if (view === 'spam' || threadHasLabel(thread, 'SPAM')) return 'notSpam';
  if (view === 'muted') return 'unmute';
  const inInbox = threadHasLabel(thread, 'INBOX');
  if (view === 'later' && inInbox && hasFutureReminder(thread, now)) return 'unsnooze';
  return inInbox ? 'archive' : 'moveToInbox';
}

const NO_REPLY = /(?:^|[._+-])(?:no[._-]?reply|do[._-]?not[._-]?reply|donotreply|mailer[._-]?daemon|postmaster|bounces?)(?:$|[._+-])/i;

/** An address that says nobody reads what is sent to it. */
export function isNoReplyAddress(email: string): boolean {
  return NO_REPLY.test(email.trim().split('@')[0] || '');
}

/** Images drawn inside the body and calendar parts are not files the reader counts. */
export function isInlineImage(attachment: AttachmentMetadata, html: string): boolean {
  if (!html || !/cid:/i.test(html)) return false;
  if (!(attachment.mimeType || '').toLowerCase().startsWith('image/')) return false;
  return attachment.isInline === true || Boolean(attachment.contentId) || attachment.filename.toLowerCase() === 'inline';
}

export function listedAttachments(message: Pick<MailMessage, 'attachments' | 'bodyHtml'>): AttachmentMetadata[] {
  return (message.attachments || []).filter(attachment => !isInlineImage(attachment, message.bodyHtml || ''));
}
