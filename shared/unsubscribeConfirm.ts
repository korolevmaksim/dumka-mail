// Pure pieces of the unsubscribe confirmation sheet (SPEC §6). Unsubscribing is
// an external, irreversible action: it only runs after explicit confirmation,
// and the toast's Undo only reverses the optional archive.

import { decideByRules, isDecisionRecordCurrent, senderSectionForThread } from './decision';
import type { ThreadDecisionMap } from './inboxSections';
import type { MailThread, SenderSection, UnsubscribeCandidate, UnsubscribeMethod } from './types';

/** The sender sections of an account (`getSenderSections`). */
export type SenderSectionLookup = (accountId: string) => readonly SenderSection[];

export interface UnsubscribeTarget {
  accountId: string;
  /** Thread whose message carries the reviewed List-Unsubscribe header. */
  threadId: string;
  /** The reviewed message; main re-parses exactly this one (no re-resolution). */
  sourceMessageId: string | null;
  senderName: string;
  senderEmail: string;
  method: UnsubscribeMethod;
}

export function unsubscribeTargetFromCandidate(candidate: UnsubscribeCandidate | null | undefined): UnsubscribeTarget | null {
  if (!candidate?.recommendedMethod) return null;
  return {
    accountId: candidate.accountId,
    threadId: candidate.threadId,
    sourceMessageId: candidate.messageId || null,
    senderName: candidate.senderName,
    senderEmail: candidate.senderEmail,
    method: candidate.recommendedMethod,
  };
}

export function describeUnsubscribeMethod(method: UnsubscribeMethod): string {
  if (method.kind === 'mailto') {
    return method.email ? `Email to ${method.email}` : 'Email request (mailto)';
  }
  if (method.isOneClick) return 'One-click';
  return 'Web link';
}

export function unsubscribeSheetTitle(targets: readonly UnsubscribeTarget[]): string {
  if (targets.length === 1) return `Unsubscribe from ${targets[0].senderName || targets[0].senderEmail}?`;
  return `Unsubscribe from ${targets.length} senders?`;
}

export function senderKey(accountId: string, senderEmail: string): string {
  return `${accountId.trim().toLowerCase()}:${senderEmail.trim().toLowerCase()}`;
}

/** What the confirmation sheet hands back. */
export interface UnsubscribeConfirmOptions {
  archive: boolean;
  /** The senders left checked. Absent means every reviewed sender. */
  targets?: UnsubscribeTarget[];
}

export function unsubscribeTargetKey(target: Pick<UnsubscribeTarget, 'accountId' | 'senderEmail' | 'threadId'>): string {
  return `${senderKey(target.accountId, target.senderEmail)}:${target.threadId}`;
}

/** The receiving account is named wherever mail of several accounts is mixed. */
export function showsUnsubscribeAccounts(targets: readonly Pick<UnsubscribeTarget, 'accountId'>[], mixedAccounts = false): boolean {
  return mixedAccounts || new Set(targets.map(target => target.accountId.trim().toLowerCase())).size > 1;
}

/** The reviewed senders a confirmation covers. A target that was not reviewed never joins. */
export function confirmedUnsubscribeTargets(
  reviewed: readonly UnsubscribeTarget[],
  options: Pick<UnsubscribeConfirmOptions, 'targets'>,
): UnsubscribeTarget[] {
  if (!options.targets) return [...reviewed];
  const chosen = new Set(options.targets.map(unsubscribeTargetKey));
  return reviewed.filter(target => chosen.has(unsubscribeTargetKey(target)));
}

const ARCHIVABLE_AFTER_UNSUBSCRIBE = new Set(['clear', 'unsubscribe']);

/**
 * Whether "Also archive their messages" may archive this thread: the
 * deterministic decision is `clear` or `unsubscribe` and not protected (never
 * a person, a security notice or an invitation), no current user correction
 * moved the thread to another section, and the person does not always sort
 * this sender into a section other than Clear.
 */
export function isArchivableAfterUnsubscribe(
  thread: MailThread,
  decisions?: ThreadDecisionMap | null,
  senderSections?: SenderSectionLookup | null,
): boolean {
  const rule = decideByRules(thread, { accountEmail: thread.accountId });
  if (rule.protected || !ARCHIVABLE_AFTER_UNSUBSCRIBE.has(rule.decision)) return false;
  const section = senderSections
    ? senderSectionForThread(thread, { accountEmail: thread.accountId, senderSections: senderSections(thread.accountId) })
    : null;
  if (section && section.section !== 'clear') return false;
  const user = decisions?.[thread.accountId]?.[thread.id]?.user;
  if (user) {
    const lastMessageId = thread.signals?.lastMessageId || null;
    const current = isDecisionRecordCurrent(user, lastMessageId) || (!user.lastMessageId && !lastMessageId);
    if (current && !ARCHIVABLE_AFTER_UNSUBSCRIBE.has(user.decision)) return false;
  }
  return true;
}

export interface UnsubscribeArchivePlan {
  /** Threads the archive batch may contain. */
  threads: MailThread[];
  /** Inbox threads from the same senders (or the source threads) that stay in the inbox. */
  keptInInbox: number;
}

/**
 * Inbox threads to archive for "Also archive their messages": cached inbox
 * threads from an unsubscribed sender (same account) and the source threads,
 * each only when `isArchivableAfterUnsubscribe` allows it.
 */
export function planArchiveAfterUnsubscribe(
  threads: readonly MailThread[],
  unsubscribed: readonly UnsubscribeTarget[],
  decisions?: ThreadDecisionMap | null,
  senderSections?: SenderSectionLookup | null,
): UnsubscribeArchivePlan {
  const senders = new Set(unsubscribed.map(target => senderKey(target.accountId, target.senderEmail)));
  const sourceThreads = new Set(unsubscribed.map(target => `${target.accountId.trim().toLowerCase()}:${target.threadId}`));
  const seen = new Set<string>();
  const selected: MailThread[] = [];
  let keptInInbox = 0;
  for (const thread of threads) {
    if (!thread.labelIds.some(label => label.toUpperCase() === 'INBOX')) continue;
    const key = `${thread.accountId.trim().toLowerCase()}:${thread.id}`;
    if (seen.has(key)) continue;
    if (!senders.has(senderKey(thread.accountId, thread.senderEmail)) && !sourceThreads.has(key)) continue;
    seen.add(key);
    if (isArchivableAfterUnsubscribe(thread, decisions, senderSections)) selected.push(thread);
    else keptInInbox += 1;
  }
  return { threads: selected, keptInInbox };
}

export function selectThreadsToArchiveAfterUnsubscribe(
  threads: readonly MailThread[],
  unsubscribed: readonly UnsubscribeTarget[],
  decisions?: ThreadDecisionMap | null,
): MailThread[] {
  return planArchiveAfterUnsubscribe(threads, unsubscribed, decisions).threads;
}

function senderLabel(target: UnsubscribeTarget): string {
  return target.senderName || target.senderEmail;
}

function conversations(count: number): string {
  return `${count} conversation${count === 1 ? '' : 's'}`;
}

export interface UnsubscribeOutcomeFeedback {
  tone: 'success' | 'warning' | 'error';
  message: string;
  /** Undo is offered only when something was archived; it restores only that. */
  offerUndo: boolean;
}

export function unsubscribeOutcomeFeedback(input: {
  succeeded: readonly UnsubscribeTarget[];
  failed: readonly UnsubscribeTarget[];
  archivedCount: number;
  /** Conversations from these senders left in the inbox because they may need attention. */
  keptInInbox?: number;
}): UnsubscribeOutcomeFeedback {
  const { succeeded, failed, archivedCount } = input;
  const kept = Math.max(0, input.keptInInbox || 0);
  if (succeeded.length === 0) {
    return {
      tone: 'error',
      message: failed.length === 1
        ? `Could not unsubscribe from ${senderLabel(failed[0])}.`
        : `Could not unsubscribe from ${failed.length} senders.`,
      offerUndo: false,
    };
  }
  const who = succeeded.length === 1 ? senderLabel(succeeded[0]) : `${succeeded.length} senders`;
  const archived = archivedCount > 0 ? ` ${conversations(archivedCount)} archived.` : '';
  const keptText = kept > 0
    ? ` ${conversations(kept)} that may need your attention ${kept === 1 ? 'was' : 'were'} left in the inbox.`
    : '';
  const failedText = failed.length > 0
    ? ` Could not unsubscribe from ${failed.length === 1 ? senderLabel(failed[0]) : `${failed.length} senders`}.`
    : '';
  return {
    tone: failed.length > 0 ? 'warning' : 'success',
    message: `Unsubscribed from ${who}.${archived}${keptText}${failedText}`,
    offerUndo: archivedCount > 0,
  };
}
