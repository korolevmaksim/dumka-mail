import { getSenderRules, resolveAccountSettings, type AccountSettingsSource } from '../../../shared/accountSettings';
import { formatDateTime } from '../../../shared/dateFormat';
import { parseMailActionPayload } from '../../../shared/mailActionFeedback';
import { threadHasLabel } from '../../../shared/mailboxView';
import { SCHEDULED_SEND_CANCELLED } from '../../../shared/scheduledSend';
import { senderRuleStatus } from '../../../shared/senderRules';
import type { ActionKind, CalendarEvent, Draft, MailActionLog, MailLabelDefinition, MailThread } from '../../../shared/types';

/** [done, intended] in plain words. */
const WORDING: Record<ActionKind, readonly [string, string]> = {
  markDone: ['Archived', 'Archive'],
  restoreInbox: ['Moved to Inbox', 'Move to Inbox'],
  markRead: ['Marked as read', 'Mark as read'],
  markUnread: ['Marked as unread', 'Mark as unread'],
  moveToTrash: ['Moved to Trash', 'Move to Trash'],
  restoreFromTrash: ['Restored from Trash', 'Restore from Trash'],
  reportSpam: ['Reported as spam', 'Report as spam'],
  restoreFromSpam: ['Moved out of Spam', 'Move out of Spam'],
  muteThread: ['Muted', 'Mute'],
  unmuteThread: ['Unmuted', 'Unmute'],
  applyLabel: ['Label added', 'Add label'],
  removeLabel: ['Label removed', 'Remove label'],
  moveToLabel: ['Moved to a label', 'Move to a label'],
  autoMarkRead: ['Snoozed', 'Snooze'],
  send: ['Sent', 'Send'],
  sendDraft: ['Sent', 'Send'],
  setReminder: ['Snoozed', 'Snooze'],
  clearReminder: ['Snooze removed', 'Remove snooze'],
  calendarRSVP: ['Answered an invitation', 'Answer an invitation'],
  unsubscribeSender: ['Unsubscribed', 'Unsubscribe'],
  addCalendarEvent: ['Added to calendar', 'Add to calendar'],
  createCalendarEvent: ['Event created', 'Create event'],
  updateCalendarEvent: ['Event updated', 'Update event'],
  deleteCalendarEvent: ['Event deleted', 'Delete event'],
  applyAIDraftPreview: ['Used an AI draft', 'Use an AI draft'],
  insertSnippet: ['Inserted a snippet', 'Insert a snippet'],
  forwardThread: ['Forwarded', 'Forward'],
  autoReply: ['Auto-reply sent', 'Send auto-reply'],
  ruleShadowMatch: ['Rule would have applied (test run)', 'Test a rule'],
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

function actorOf(payload: Record<string, unknown>): string {
  const origin = record(payload.provenance).origin;
  if (payload.undo === true) return 'Undo';
  if (origin === 'senderRule') return 'Sender rule';
  if (origin === 'aiAssistant') return 'AI suggestion';
  if (payload.source === 'mailRule' || payload.source === 'mailRuleShadow') return text(payload.ruleTitle) ? `Rule “${text(payload.ruleTitle)}”` : 'Mail rule';
  return payload.auto === true ? 'Automatic' : '';
}

export function describeActivity(entry: MailActionLog, now: number) {
  const payload = parseMailActionPayload(entry.payloadJson);
  const actor = actorOf(payload);
  const pending = entry.status === 'pending_sync';
  const deferred = pending && entry.kind === 'send' && typeof payload.sendAt === 'string'
    && Date.parse(payload.sendAt) > now;
  const status = deferred ? payload.undoSend === true ? 'Undo window' : 'Scheduled'
    : pending ? 'Waiting for Gmail' : entry.status === 'completed' ? 'Completed'
    : entry.status === 'failed' ? 'Stopped' : entry.status === 'queued' ? 'Queued' : 'In progress';
  const wording = WORDING[entry.kind];
  return {
    actor, status, waiting: pending && !deferred,
    date: deferred ? String(payload.sendAt) : entry.createdAt,
    title: wording ? wording[entry.status === 'completed' ? 0 : 1] : 'Mail action',
  };
}

export type ActivityOwner = 'auto' | 'you';

/** The person called off a scheduled send: not a failure. */
export function isCancelledSend(entry: MailActionLog): boolean {
  return entry.status === 'failed' && entry.failureMessage === SCHEDULED_SEND_CANCELLED;
}

/** Who an entry belongs to. An AI suggestion the person approved is theirs. */
export function activityOwner(entry: MailActionLog): ActivityOwner {
  const payload = parseMailActionPayload(entry.payloadJson);
  if (payload.undo === true) return 'you';
  return payload.auto === true || payload.source === 'mailRule' || payload.source === 'mailRuleShadow'
    || record(payload.provenance).origin === 'senderRule' || entry.kind === 'ruleShadowMatch' || entry.kind === 'autoReply'
    ? 'auto' : 'you';
}

/** Marking a conversation read because it was opened is noise unless it got stuck. */
export function isNotableActivity(entry: MailActionLog): boolean {
  return !(entry.kind === 'markRead' && entry.status === 'completed' && parseMailActionPayload(entry.payloadJson).auto === true);
}

export const activityKey = (accountId: string, threadId: string) => `${accountId.toLowerCase()}:${threadId}`;

export interface ActivitySources {
  threads: ReadonlyMap<string, MailThread>;
  drafts: readonly Draft[];
  events: readonly CalendarEvent[];
  labels: readonly MailLabelDefinition[];
}

export interface ActivitySubject {
  subject: string;
  thread: MailThread | null;
  /** Extra words for the action: the snooze time, the label, the answer. */
  detail: string;
}

const ANSWERS: Record<string, string> = { accepted: 'Yes', declined: 'No', tentative: 'Maybe' };
/** Gmail's clock and this Mac's may differ a little. */
const SEND_SLACK_MS = 5 * 60 * 1000;

export function activitySubject(entry: MailActionLog, sources: ActivitySources, now: Date = new Date()): ActivitySubject {
  const payload = parseMailActionPayload(entry.payloadJson);
  const isSend = entry.kind === 'send' || entry.kind === 'sendDraft';
  const draft = entry.draftId ? sources.drafts.find(item => item.id === entry.draftId) : undefined;
  let thread = entry.threadId ? sources.threads.get(activityKey(entry.accountId, entry.threadId)) ?? null : null;
  if (isSend && thread) {
    // A new message is logged with whatever conversation was open at the time.
    const plausible = draft ? draft.threadId === thread.id
      : threadHasLabel(thread, 'SENT') && Date.parse(thread.lastMessageAt) >= Date.parse(entry.createdAt) - SEND_SLACK_MS;
    if (!plausible) thread = null;
  }
  const eventId = text(payload.eventId);
  const uid = text(payload.uid);
  const event = eventId || uid
    ? sources.events.find(item => item.accountId === entry.accountId && (item.id === eventId || (uid && item.iCalUID === uid)))
    : undefined;
  const subject = text(payload.subject) || text(payload.threadSubject) || text(draft?.subject) || text(thread?.subject)
    || text(payload.summary) || text(record(payload.input).summary) || text(record(payload.previousEvent).summary)
    || text(record(payload.proposalValidationItem).subject) || text(event?.summary) || text(payload.senderEmail)
    || (thread || draft ? '(no subject)' : '');

  let detail = '';
  const labelId = text(payload.labelId);
  if (entry.kind === 'setReminder' || entry.kind === 'autoMarkRead') {
    const until = formatDateTime(text(payload.reminderAt), now);
    if (until) detail = `until ${until}`;
  } else if (labelId && (entry.kind === 'applyLabel' || entry.kind === 'removeLabel' || entry.kind === 'moveToLabel')) {
    detail = text(payload.labelName) || sources.labels.find(label => label.id === labelId && label.accountId === entry.accountId)?.name || '';
  } else if (entry.kind === 'calendarRSVP') {
    detail = ANSWERS[text(payload.responseStatus)] || '';
  } else if (isSend && draft?.to.length) {
    const [first, ...rest] = draft.to;
    detail = `to ${first.name || first.email}${rest.length ? ` and ${rest.length} more` : ''}`;
  }
  return { subject, thread, detail };
}

/** What Dumka may do on its own in one account. */
export function describePermissions(settings: AccountSettingsSource, accountId: string, options: { hasAI: boolean; drafts: boolean }): string {
  const policy = resolveAccountSettings(settings, accountId);
  const access = policy.modelMayReadMail.value;
  const sorting = access && policy.backgroundSorting.value;
  const ai = !access ? 'AI has no access. Sorted on this Mac.'
    : !options.hasAI ? 'AI is allowed but not set up. Sorted on this Mac.'
      : !sorting ? 'AI reads mail only when you ask.'
        : options.drafts ? 'AI sorts new mail and prepares drafts.' : 'AI sorts new mail and answers when asked.';
  const autonomy = policy.agentAutonomy.value;
  const rules = getSenderRules(settings, accountId);
  const active = rules.filter(rule => senderRuleStatus(rule, autonomy) === 'active').length;
  const automation = active > 0 ? `${active} ${active === 1 ? 'rule' : 'rules'} active.`
    : autonomy === 'prepareAndRules' ? 'No automatic rules yet.' : 'No automatic archiving.';
  return `${ai} ${automation}`;
}
