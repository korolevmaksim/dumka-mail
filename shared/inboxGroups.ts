// The four groups the inbox shows. They are a presentation of the decision
// engine's eight decisions (`shared/decision.ts`): stored decisions, sender
// rules, notifications and the safety of group actions keep using decisions.
import { isOwnDomainSender, isSecurityNotice, type DecisionEntry, type DecisionSection, type DecisionThread } from './decision';
import { isExplicitColdPitch } from './replyIntent';
import type { Decision, MailThread, ThreadDecision } from './types';

export type InboxGroup = 'needsYou' | 'people' | 'updates' | 'lowPriority';

export const INBOX_GROUPS: readonly InboxGroup[] = ['needsYou', 'people', 'updates', 'lowPriority'];

export const INBOX_GROUP_LABELS: Record<InboxGroup, string> = {
  needsYou: 'Needs you',
  people: 'People',
  updates: 'Updates',
  lowPriority: 'Low priority',
};

export const INBOX_GROUP_HINTS: Record<InboxGroup, string> = {
  needsYou: 'Requests, invitations and recent security notices',
  people: 'Mail from people',
  updates: 'Notifications, receipts and announcements',
  lowPriority: 'Newsletters and promotions',
};

/** The decision that stands for a group where one key per group is needed. */
export const INBOX_GROUP_KEY: Record<InboxGroup, Decision> = {
  needsYou: 'reply',
  people: 'people',
  updates: 'automated',
  lowPriority: 'clear',
};

export function groupOfKey(key: Decision): InboxGroup {
  switch (key) {
    case 'reply': case 'event': return 'needsYou';
    case 'people': return 'people';
    case 'read': case 'automated': case 'later': return 'updates';
    case 'clear': case 'unsubscribe': return 'lowPriority';
    default: { const never: never = key; return never; }
  }
}

/** Rows shown before "Show more". `null` shows every row. */
export const INBOX_GROUP_CAP: Record<InboxGroup, number | null> = {
  needsYou: 12, people: 6, updates: 5, lowPriority: null,
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** A security notice older than this is history, not something to act on. */
export const SECURITY_FRESH_MS = DAY_MS;
/** Local request detection only promotes recent mail, so an old archive does not fill the top group. */
export const REQUEST_FRESH_MS = 14 * DAY_MS;
/** An invitation whose calendar data could not be read stops asking for attention after this. */
export const UNKNOWN_INVITE_FRESH_MS = 14 * DAY_MS;
export const INVITE_FRESH_MS = 45 * DAY_MS;

export type GroupThread = DecisionThread & Pick<MailThread, 'snippet' | 'lastMessageAt'> & Partial<Pick<MailThread, 'accountId' | 'to' | 'cc'>>;

// --- Local request detection ---------------------------------------------------

const LINK = /(?:https?:\/\/|www\.)\S+/gi;
const QUOTED = /\s(?:On .{5,120} wrote:|-{2,}\s*(?:Original|Forwarded) message|From:\s).*$/i;
const DIRECT_ASK = new RegExp([
  String.raw`\b(?:can|could|would|will) (?:you|we)\b`,
  String.raw`\b(?:are|were) you (?:free|available|able|ok|okay|around|joining|coming|in)\b`,
  String.raw`\b(?:do|did|have) you (?:have|want|need|think|know|agree|approve|get|see|receive|mind|prefer)\b`,
  String.raw`\b(?:what|when|where|which|how) (?:do|would|can|could|should|are|is|will) (?:you|we|i)\b`,
  String.raw`\b(?:shall|should) (?:we|i)\b`,
  String.raw`\b(?:i|we)(?: still| also| just)? need (?:you|your|\w+(?: \w+)? from you)\b`,
  String.raw`\bneed your\b`,
  String.raw`\b(?:let me know|let us know) (?:if (?:this|that|it|\w+day) works|what|when|whether|which|by|your)\b`,
  String.raw`\b(?:please|kindly|pls) (?:confirm|review|approve|sign|send|reply|respond|advise|check|share|provide|let|fill|complete|update|call)\b`,
  String.raw`\b(?:any (?:update|news|thoughts|feedback)|your (?:thoughts|approval|sign-?off|input|feedback))\b`,
  String.raw`\b(?:waiting|awaiting) (?:for )?(?:your|on you)\b`,
  String.raw`(?:можешь|можете|сможешь|сможете|подскажи|подскажите|подтверди|подтвердите|согласуй|согласуйте|пришли|пришлите|посмотри|посмотрите|ответь|ответьте|дай знать|дайте знать|сообщи|сообщите|что думаешь|что думаете|как считаешь)`,
  String.raw`(?:czy możesz|czy możecie|proszę o|daj znać|potwierdź|prześlij)`,
  String.raw`\b(?:kannst du|können sie|könnten sie|könntest du|bitte (?:bestätig|schick|prüf|gib))`,
].join('|'), 'iu');
const NOT_AN_ASK = /\b(?:let (?:me|us) know if you (?:have any|need any|have questions)|feel free|don['’]t hesitate|no (?:need|action) (?:to|needed|required)|for your information|fyi\b|unsubscribe|out of (?:the )?office|automatic reply)\b/i;
const COLD = /\b(?:quick question|following up on my (?:last|previous)|bumping this|15[- ]min(?:ute)? (?:call|chat)|book a demo|free trial|grow your|i came across|i noticed (?:that )?your|reaching out because|hope this (?:email|message) finds you well.{0,200}(?:we help|our (?:platform|solution|agency|services)))\b/i;

function decodeSnippet(text: string): string {
  return text.replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');
}

/** True when a short piece of mail text asks its reader for something. Conservative: a bare question mark is not enough. */
export function asksForResponse(text: string): boolean {
  const clean = decodeSnippet(text || '').slice(0, 600).replace(LINK, ' ').replace(QUOTED, '').replace(/\s+/g, ' ').trim();
  if (clean.length < 6) return false;
  const sentences = clean.split(/(?<=[.!?])\s+/);
  return sentences.some(sentence => DIRECT_ASK.test(sentence) && !NOT_AN_ASK.test(sentence));
}

function address(value: string | undefined): string {
  return (value || '').trim().toLowerCase();
}

/** The account only appears in Cc. */
function onlyCopied(thread: GroupThread): boolean {
  const me = address(thread.accountId);
  if (!me || !thread.cc?.some(person => address(person.email) === me)) return false;
  return !thread.to?.some(person => address(person.email) === me);
}

export function looksLikeRequest(thread: GroupThread): boolean {
  const signals = thread.signals;
  if (signals?.fromUser || signals?.isBulk || signals?.isAutoSubmitted || signals?.hasListUnsubscribe || signals?.listId) return false;
  if (onlyCopied(thread)) return false;
  const text = `${thread.subject || ''}. ${decodeSnippet(thread.snippet || '')}`;
  const internal = isOwnDomainSender(thread.senderEmail || '', thread.accountId || '');
  const ongoing = thread.labelIds.some(label => String(label).toUpperCase() === 'SENT');
  if (!internal && !ongoing && (COLD.test(text) || isExplicitColdPitch({ subject: thread.subject, excerpt: text, accountHasReplied: false }))) return false;
  return asksForResponse(thread.snippet || '') || asksForResponse(thread.subject || '');
}

// --- Mapping ---------------------------------------------------------------------

function ageOf(thread: GroupThread, now: number): number {
  const at = Date.parse(thread.lastMessageAt);
  return Number.isFinite(at) ? now - at : Number.POSITIVE_INFINITY;
}

export function isSecurityDecision(thread: DecisionThread, decision: ThreadDecision): boolean {
  return decision.source === 'rule' && decision.decision === 'read' && decision.protected && isSecurityNotice(thread);
}

export interface InboxPlacement {
  group: InboxGroup;
  /** Why the conversation is in this group, in plain words. */
  reason: string;
}

export function placeInInbox(thread: GroupThread, decision: ThreadDecision, now: number = Date.now()): InboxPlacement {
  const { source, reason } = decision;
  const byUser = source === 'user';
  const said = (fallback: string) => (byUser ? reason || 'Moved here by you' : reason || fallback);
  switch (decision.decision) {
    case 'reply':
      return { group: 'needsYou', reason: said('Waiting for your reply') };
    case 'event': {
      if (byUser) return { group: 'needsYou', reason: said('') };
      const known = thread.signals?.inviteNeedsAnswer === true;
      const fresh = ageOf(thread, now) <= (known ? INVITE_FRESH_MS : UNKNOWN_INVITE_FRESH_MS);
      return fresh
        ? { group: 'needsYou', reason: said('Invitation waiting for your answer') }
        : { group: 'updates', reason: 'Older calendar invitation' };
    }
    case 'people':
      if (source === 'rule' && ageOf(thread, now) <= REQUEST_FRESH_MS && looksLikeRequest(thread)) {
        return { group: 'needsYou', reason: 'Looks like a question or request for you' };
      }
      return { group: 'people', reason: said('Mail from a person') };
    case 'read':
      if (isSecurityDecision(thread, decision)) {
        return ageOf(thread, now) <= SECURITY_FRESH_MS
          ? { group: 'needsYou', reason: 'Security notice from the last day' }
          : { group: 'updates', reason: 'Older security notice' };
      }
      return decision.protected
        ? { group: 'people', reason: said('Mail from a person') }
        : { group: 'updates', reason: said('Worth reading') };
    case 'automated':
      return { group: 'updates', reason: said('Automated notification') };
    case 'later':
      return { group: decision.protected ? 'people' : 'updates', reason: said('Can wait') };
    case 'clear':
      return { group: 'lowPriority', reason: said('Routine mail') };
    case 'unsubscribe':
      return { group: 'lowPriority', reason: said('Mailing list you may not need') };
    default: {
      const never: never = decision.decision;
      return never;
    }
  }
}

export function inboxGroupOf(thread: GroupThread, decision: ThreadDecision, now: number = Date.now()): InboxGroup {
  return placeInInbox(thread, decision, now).group;
}

/**
 * The decision stored when the person moves a conversation to `group`.
 * Mail from a person moved to People is stored as `read`, so local request
 * detection does not pull it back.
 */
export function decisionForGroup(group: InboxGroup, current?: Pick<ThreadDecision, 'protected'> | null): Decision {
  switch (group) {
    case 'needsYou': return 'reply';
    case 'people': return current?.protected ? 'read' : 'people';
    case 'updates': return 'automated';
    case 'lowPriority': return 'clear';
    default: { const never: never = group; return never; }
  }
}

/** Group name for a stored decision shown without its conversation (sender rules, settings). */
export function groupLabelForDecision(decision: Decision): string {
  return INBOX_GROUP_LABELS[groupOfKey(decision)];
}

export interface InboxGroupSection<T extends GroupThread = MailThread> {
  group: InboxGroup;
  entries: DecisionEntry<T>[];
}

/** Regroups decision sections; newest first inside a group, mail that can wait last. */
export function groupIntoInbox<T extends GroupThread>(sections: readonly DecisionSection<T>[], now: number = Date.now()): InboxGroupSection<T>[] {
  const buckets = new Map<InboxGroup, DecisionEntry<T>[]>(INBOX_GROUPS.map(group => [group, []]));
  for (const section of sections) {
    for (const entry of section.entries) buckets.get(inboxGroupOf(entry.thread, entry.decision, now))?.push(entry);
  }
  const time = (entry: DecisionEntry<T>) => Date.parse(entry.thread.lastMessageAt) || 0;
  const waits = (entry: DecisionEntry<T>) => (entry.decision.decision === 'later' ? 1 : 0);
  return INBOX_GROUPS
    .map(group => ({ group, entries: (buckets.get(group) || []).sort((a, b) => waits(a) - waits(b) || time(b) - time(a)) }))
    .filter(section => section.entries.length > 0);
}
