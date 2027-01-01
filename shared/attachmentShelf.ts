import { labelMatchesSearchQuery } from './labels';
import { matchesSearchDateRange, type ParsedSearchQuery } from './search';
import type { MailMessage } from './types';

export const SHELF_THREAD_BATCH = 48;
export const SHELF_FILE_LIMIT = 48;
export const SHELF_THUMBNAIL_CHARS = 64 * 1024;
export const SHELF_PREVIEW_BYTES = 2 * 1024 * 1024;

export interface ShelfFileKey {
  accountId: string;
  threadId: string;
  messageId: string;
  index: number;
  id: string;
}

export interface ShelfFile extends ShelfFileKey {
  senderName: string;
  senderEmail: string;
  receivedAt: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  thumbnail?: string;
}

export interface ShelfCursor {
  threadIndex: number;
  receivedAt: string;
  rowId: number;
}

export interface ShelfRequest {
  accountId: string;
  threadIds: string[];
  query: string;
  /** Exact full-text and semantic hits for this account, when searching for words. */
  messageIds?: string[];
  /** Custom label names resolved to ids by the current account's label catalog. */
  labelIds?: string[];
  cursor?: ShelfCursor;
}

export interface ShelfPage {
  files: ShelfFile[];
  cursor?: ShelfCursor;
}

type Source = Pick<MailMessage, 'id' | 'senderName' | 'senderEmail' | 'receivedAt' | 'isUnread' | 'labelIds'>;

export interface SearchExcerpt extends Pick<MailMessage, 'accountId' | 'threadId' | 'snippet' | 'senderName' | 'senderEmail' | 'receivedAt'> {
  messageId: string;
}

export function matchesShelfSource(source: Source, parsed: ParsedSearchQuery, messageIds?: ReadonlySet<string>, labelIds?: readonly string[]) {
  return parsed.hasAttachment !== false && matchesSearchSource(source, parsed, messageIds, labelIds);
}

export function matchesSearchSource(
  source: Source,
  parsed: ParsedSearchQuery,
  messageIds?: ReadonlySet<string>,
  labelIds: readonly string[] = [],
): boolean {
  if (parsed.textTerms.length && !messageIds?.has(source.id)) return false;
  if (parsed.isUnread !== undefined && parsed.isUnread !== source.isUnread) return false;
  const email = source.senderEmail.toLowerCase();
  if (parsed.from && !email.includes(parsed.from) && !source.senderName.toLowerCase().includes(parsed.from)) return false;
  if (parsed.domain && !email.endsWith('@' + parsed.domain) && !email.endsWith('.' + parsed.domain)) return false;
  if (parsed.label) {
    const query = parsed.label;
    if (!source.labelIds.some(label => labelIds.includes(label) || labelMatchesSearchQuery(label, query))) return false;
  }
  // Categories, reminders and muted state belong to the conversation. Gmail
  // mailbox labels, when explicitly requested, also constrain the source.
  const mailbox = parsed.inSplit?.replace(/[\s_-]+/g, '').toUpperCase();
  if (mailbox && ['SENT', 'INBOX', 'TRASH', 'SPAM'].includes(mailbox) && !source.labelIds.includes(mailbox)) return false;
  if (mailbox === 'ALLMAIL' && source.labelIds.some(label => label === 'TRASH' || label === 'SPAM')) return false;
  return !(parsed.after || parsed.before) || matchesSearchDateRange(source.receivedAt, parsed.after, parsed.before);
}

export function rasterMime(mimeType: string): string | null {
  const mime = mimeType.split(';', 1)[0].trim().toLowerCase();
  return /^image\/(?:png|jpeg|webp|gif|avif)$/.test(mime) ? mime : null;
}

export function byRecentFile(a: ShelfFile, b: ShelfFile): number {
  return Date.parse(b.receivedAt) - Date.parse(a.receivedAt)
    || a.accountId.localeCompare(b.accountId) || a.messageId.localeCompare(b.messageId) || a.index - b.index;
}
