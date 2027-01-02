// Pure rules behind the mailbox list's filters, group moves and selection.
import { SENDER_SECTION_REASON, decideWithSenderSections, type DecisionEntry, type DecisionSection } from '../../../shared/decision';
import { INBOX_GROUP_KEY, INBOX_GROUP_LABELS, groupOfKey, inboxGroupOf, type InboxGroup, type InboxPlacement } from '../../../shared/inboxGroups';
import { threadEntryKey } from '../../../shared/inboxSections';
import { senderSectionChoice, senderSectionOffer } from '../../../shared/senderSections';
import type { Decision, MailThread, SenderSection, SenderSectionTarget, ThreadDecision } from '../../../shared/types';

// --- Filters ---------------------------------------------------------------------

export interface ListFilter {
  unread: boolean;
  files: boolean;
}

export const NO_LIST_FILTER: ListFilter = { unread: false, files: false };

export function isFiltering(filter: ListFilter): boolean {
  return filter.unread || filter.files;
}

/** `keptUnread`: conversations opened while filtering stay listed after they were read. */
export function applyListFilter(threads: MailThread[], filter: ListFilter, keptUnread?: ReadonlySet<string>): MailThread[] {
  if (!isFiltering(filter)) return threads;
  return threads.filter(thread => (!filter.files || thread.hasAttachments)
    && (!filter.unread || thread.isUnread || Boolean(keptUnread?.has(threadEntryKey(thread)))));
}

export function entriesOf(sections: readonly DecisionSection[], decision: Decision): DecisionEntry[] {
  return sections.find(section => section.decision === decision)?.entries || [];
}

/** The key a group's view state is stored under, for any decision shown in it. */
export function groupKeyFor(decision: Decision): Decision {
  return INBOX_GROUP_KEY[groupOfKey(decision)];
}

// --- Moving to a group -------------------------------------------------------------

/** The group a conversation lands in after the person moved it to `decision`. */
export function groupAfterMove(
  thread: MailThread,
  decision: Decision,
  sections: readonly SenderSection[],
  now: number = Date.now(),
): InboxGroup {
  const rule = decideWithSenderSections(thread, { accountEmail: thread.accountId, senderSections: sections });
  return inboxGroupOf(thread, { decision, reason: '', source: 'user', protected: rule.protected, laterAt: null }, now);
}

/**
 * The decision a standing choice for the sender is derived from. A move to
 * People may be stored as `read` for the one conversation; for the sender it
 * always means "this is a person".
 */
function standingDecision(decision: Decision, group: InboxGroup): Decision {
  return group === 'people' ? 'people' : decision;
}

export function standingChoiceForMove(thread: MailThread, decision: Decision, group: InboxGroup): SenderSectionTarget | null {
  return senderSectionChoice(thread, thread.accountId, standingDecision(decision, group));
}

export function standingOfferForMove(
  thread: MailThread,
  decision: Decision,
  group: InboxGroup,
  sections: readonly SenderSection[],
): SenderSectionTarget | null {
  return senderSectionOffer(thread, thread.accountId, standingDecision(decision, group), sections);
}

export function movedMessage(group: InboxGroup): string {
  return `Moved to ${INBOX_GROUP_LABELS[group]}.`;
}

// --- Selection ---------------------------------------------------------------------

/**
 * The selection after a click on `id`. With `range`, every listed row between
 * the anchor and `id` takes the state `id` is about to take.
 */
export function nextSelection(
  selected: ReadonlySet<string>,
  order: readonly string[],
  id: string,
  anchor: string | null,
  range: boolean,
): Set<string> {
  const next = new Set(selected);
  const select = !selected.has(id);
  const from = range && anchor ? order.indexOf(anchor) : -1;
  const to = order.indexOf(id);
  const ids = from !== -1 && to !== -1 ? order.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
  for (const each of ids) {
    if (select) next.add(each);
    else next.delete(each);
  }
  return next;
}

/** Heading and explanation of why a conversation is where it is. */
export function placementExplanation(decision: Pick<ThreadDecision, 'source' | 'reason'>, placement: InboxPlacement): { title: string; body: string } {
  const sentence = placement.reason && !/[.!?…]$/.test(placement.reason) ? `${placement.reason}.` : placement.reason;
  switch (decision.source) {
    case 'model': return { title: 'Sorted by AI', body: sentence };
    case 'rule': return { title: 'Sorted by rules', body: sentence };
    case 'user':
      if (decision.reason === SENDER_SECTION_REASON) return { title: 'Your choice for this sender', body: 'You always sort mail from this sender here.' };
      return { title: 'You moved this here', body: decision.reason.trim() ? sentence : 'Your choice applies until a new message arrives.' };
    default: { const never: never = decision.source; return never; }
  }
}

/** What a standing choice for `group` really does, when that differs from the group's name. */
export function standingNote(group: InboxGroup, sender: string): string | null {
  if (group === 'needsYou') return `Mail from ${sender} will be treated as from a person. Only requests go to Needs you.`;
  return null;
}
