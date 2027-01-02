import { htmlFragmentToPlainText } from './draftHtml';
import { decodeHtmlEntities } from './textNormalizer';
import type { Draft } from './types';

export const DRAFT_AUTOSAVE_DEBOUNCE_MS = 700;
export const DRAFT_DISCARD_UNDO_MS = 8000;
export const UNDO_SEND_WORKER_GRACE_SEC = 60;

export type DraftPersistReason = 'autosave' | 'explicit' | 'create' | 'send';
export type DraftSaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error';

export function shouldPersistDraftWrite(options: {
  keepDraftsAcrossLaunches: boolean;
  autoSaveDrafts: boolean;
  reason: DraftPersistReason;
}): boolean {
  if (options.reason === 'send') return true;
  if (!options.keepDraftsAcrossLaunches) return false;
  if (options.reason === 'autosave') return options.autoSaveDrafts;
  return true;
}

export function findReusableThreadDraft(
  drafts: readonly Draft[],
  accountId: string,
  threadId: string,
): Draft | null {
  const matches = drafts.filter(draft => (
    draft.accountId === accountId
    && draft.threadId === threadId
    && !draft.sendAt
  ));
  if (matches.length === 0) return null;
  return [...matches].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
}

export function visibleDrafts(drafts: readonly Draft[], discardedIds: ReadonlySet<string>): Draft[] {
  return drafts.filter(draft => !discardedIds.has(draft.id));
}

export function undoSendScheduledAt(delaySec: number, now = new Date()): string {
  return new Date(now.getTime() + Math.max(0, delaySec) * 1000).toISOString();
}

export function undoSendWorkerScheduledAt(delaySec: number, now = new Date()): string {
  return undoSendScheduledAt(delaySec + UNDO_SEND_WORKER_GRACE_SEC, now);
}

export function draftSaveStatusLabel(status: DraftSaveStatus): string | null {
  switch (status) {
    case 'idle':
      return null;
    case 'unsaved':
      return 'Not saved';
    case 'error':
      return 'Save failed';
    case 'saving':
      return 'Saving…';
    case 'saved':
      return 'Saved';
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

function comparableText(value: string | null | undefined): string {
  return (value || '').replace(/[\s\u00a0\u200b\ufeff]+/g, ' ').trim();
}

/** Elements that only hold or style text; an editor adds these on its own. */
const TEXT_TAGS = new Set(['p', 'div', 'br', 'span', 'font', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'html', 'body']);

/** What a body holds besides text: images, links, tables and the like. */
function nonTextContent(html: string | null | undefined): string[] {
  const found: string[] = [];
  for (const [, name, attributes] of (html || '').matchAll(/<([a-z][a-z0-9-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    const tag = name.toLowerCase();
    if (TEXT_TAGS.has(tag)) continue;
    const target = /(?:^|\s)(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes);
    found.push(`${tag} ${decodeHtmlEntities(target?.[1] ?? target?.[2] ?? target?.[3] ?? '').trim()}`);
  }
  return found;
}

function addsNonTextContent(html: string | null | undefined, blankHtml: string | null | undefined): boolean {
  const allowed = nonTextContent(blankHtml);
  return nonTextContent(html).some(item => {
    const index = allowed.indexOf(item);
    if (index < 0) return true;
    allowed.splice(index, 1);
    return false;
  });
}

/**
 * A new message nobody put anything into: no recipients, subject, files,
 * images or text beyond the signature it started with. `blankBodies` and
 * `blankHtml` are the body a fresh draft of its account starts with.
 */
export function isEmptyNewDraft(draft: Draft, blankBodies: readonly string[], blankHtml: string | null = null): boolean {
  if (draft.threadId || draft.sendAt || draft.rfcMessageId) return false;
  if (draft.to.length > 0 || draft.cc.length > 0 || draft.bcc.length > 0) return false;
  if (draft.subject.trim() || (draft.attachments || []).length > 0) return false;
  const blank = blankBodies.map(comparableText);
  const isBlank = (value: string) => {
    const text = comparableText(value);
    return !text || blank.includes(text);
  };
  return isBlank(draft.bodyPlain) && isBlank(htmlFragmentToPlainText(draft.bodyHtml || ''))
    && !addsNonTextContent(draft.bodyHtml, blankHtml);
}
