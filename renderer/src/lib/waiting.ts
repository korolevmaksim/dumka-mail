// What the list and the reader say and do about a conversation in Waiting.
import { hasFutureReminder, waitingThreadKey } from '../../../shared/mailboxView';
import type { FollowUpRadarItem, FollowUpRadarResult, MailThread } from '../../../shared/types';
import { emitToast } from './toastBus';

export interface WaitingInfo {
  item: FollowUpRadarItem | null;
  /** Whole days since the account's last message. */
  days: number;
  /** "3 days", "1 day", "Today". */
  label: string;
  /** Set when a reminder will bring the conversation back. */
  remindAt: string | null;
}

export function waitingInfo(thread: MailThread, radar: FollowUpRadarResult | null | undefined, now: Date = new Date()): WaitingInfo | null {
  const key = waitingThreadKey(thread.accountId, thread.id);
  const answered = thread.signals ? !thread.signals.fromUser : false;
  const item = answered ? null : radar?.items.find(entry => waitingThreadKey(entry.accountId, entry.threadId) === key) || null;
  const remindAt = hasFutureReminder(thread, now) && thread.signals?.fromUser ? thread.reminderAt || null : null;
  if (!item && !remindAt) return null;
  const since = Date.parse(item?.lastSentAt || thread.lastMessageAt);
  const days = Number.isFinite(since) ? Math.max(0, Math.floor((now.getTime() - since) / 86400000)) : 0;
  return { item, days, remindAt, label: days === 0 ? 'Today' : days === 1 ? '1 day' : `${days} days` };
}

interface WaitingActions {
  dismissFollowUpRadarItem: (item: FollowUpRadarItem) => Promise<void>;
  clearThreadReminder: (thread: MailThread) => Promise<void>;
}

export async function stopWaiting(actions: WaitingActions, thread: MailThread, info: WaitingInfo): Promise<void> {
  try {
    if (info.item) await actions.dismissFollowUpRadarItem(info.item);
    if (info.remindAt) await actions.clearThreadReminder(thread);
    else emitToast({ type: 'success', message: 'Removed from Waiting.' });
  } catch (error) {
    console.error('Could not stop waiting:', error);
    emitToast({ type: 'error', message: 'Could not remove it from Waiting.' });
  }
}
