import { fileExtension, previewKind, type AttachmentPreviewKind } from './attachments';
import { labelMatchesSearchQuery } from './labels';
import { matchesSearchDateRange, type ParsedSearchQuery } from './search';
import type { AttachmentMetadata, MailMessage } from './types';

export const SHELF_THREAD_BATCH = 48;
export const SHELF_FILE_LIMIT = 48;
export const SHELF_THUMBNAIL_CHARS = 64 * 1024;
export const SHELF_PREVIEW_BYTES = 2 * 1024 * 1024;
/** How many files the full browser lists. */
export const SHELF_BROWSER_LIMIT = 240;
/** An embedded image smaller than this is a logo, an icon or a tracking pixel. */
export const SHELF_SMALL_INLINE_BYTES = 20_000;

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
  /** Files wanted; `SHELF_FILE_LIMIT` when absent, never more than `SHELF_BROWSER_LIMIT`. */
  limit?: number;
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

/** The number of files a request may collect. */
export function shelfLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isInteger(limit) || limit < 1) return SHELF_FILE_LIMIT;
  return Math.min(limit, SHELF_BROWSER_LIMIT);
}

export function shelfFileId(file: ShelfFileKey): string {
  return JSON.stringify([file.accountId, file.threadId, file.messageId, file.index]);
}

// --- What belongs on the shelf ---------------------------------------------------

type ShelfPart = Pick<AttachmentMetadata, 'filename' | 'mimeType' | 'sizeBytes' | 'isInline' | 'contentId'>;

const CALENDAR_MIME = new Set(['text/calendar', 'application/ics', 'text/x-vcalendar']);
const CALENDAR_EXT = new Set(['ics', 'ical', 'ifb', 'vcs']);
/** Names mail clients give the pictures of a signature. */
const SIGNATURE_NAME = /^(?:image\d{3}|outlook-[a-z0-9]+|~wrd\d+|att\d{5}|spacer|pixel|blank|logo|signature|icon)(?:\.[a-z0-9]+)?$/i;
const SIGNATURE_BYTES = 60_000;

/**
 * `show`, `hide`, or `unlessEmbedded`: Gmail and Apple Mail mark ordinary
 * pictures as inline too, so a larger one is a file unless the body shows it.
 */
export function shelfPartPlacement(part: ShelfPart): 'show' | 'hide' | 'unlessEmbedded' {
  const mime = part.mimeType.split(';', 1)[0].trim().toLowerCase();
  const name = part.filename.trim();
  if (CALENDAR_MIME.has(mime) || CALENDAR_EXT.has(fileExtension(name))) return 'hide';
  if (!mime.startsWith('image/')) return 'show';
  if (part.sizeBytes < SIGNATURE_BYTES && SIGNATURE_NAME.test(name)) return 'hide';
  if (!part.isInline && !part.contentId) return 'show';
  if (part.sizeBytes < SHELF_SMALL_INLINE_BYTES || !name || name.toLowerCase() === 'inline') return 'hide';
  return part.contentId ? 'unlessEmbedded' : 'show';
}

// --- Preview ---------------------------------------------------------------------

export type ShelfPreviewKind = 'image' | 'text';

const TEXT_PREVIEW = /^(?:text\/(?:plain|csv|calendar|markdown)|application\/json)(?:;|$)/i;

/** Only raster images and inert text are shown in the app. */
export function shelfPreviewKind(file: Pick<ShelfFile, 'mimeType' | 'sizeBytes'>): ShelfPreviewKind | null {
  if (!(file.sizeBytes > 0 && file.sizeBytes <= SHELF_PREVIEW_BYTES)) return null;
  if (rasterMime(file.mimeType)) return 'image';
  return TEXT_PREVIEW.test(file.mimeType) ? 'text' : null;
}

// --- Browsing --------------------------------------------------------------------

export type ShelfFileType = 'pdf' | 'image' | 'document' | 'sheet' | 'slides' | 'media' | 'archive' | 'other';

export const SHELF_FILE_TYPES: readonly ShelfFileType[] = ['pdf', 'image', 'document', 'sheet', 'slides', 'media', 'archive', 'other'];

export const SHELF_FILE_TYPE_LABELS: Record<ShelfFileType, string> = {
  pdf: 'PDFs', image: 'Images', document: 'Docs', sheet: 'Sheets', slides: 'Slides',
  media: 'Media', archive: 'Archives', other: 'Other',
};

export function shelfFileType(file: Pick<ShelfFile, 'mimeType' | 'filename'>): ShelfFileType {
  const kind: AttachmentPreviewKind = previewKind(file.mimeType, file.filename);
  switch (kind) {
    case 'pdf': return 'pdf';
    case 'image': return 'image';
    case 'spreadsheet': return 'sheet';
    case 'presentation': return 'slides';
    case 'audio': case 'video': return 'media';
    case 'archive': return 'archive';
    case 'text': {
      const ext = fileExtension(file.filename);
      return ext === 'csv' || ext === 'tsv' || file.mimeType.toLowerCase().startsWith('text/csv') ? 'sheet' : 'document';
    }
    case 'document': return 'document';
    case 'code': case 'calendar': case 'generic': return 'other';
    default: { const never: never = kind; return never; }
  }
}

/** The types present, in a fixed order. */
export function shelfFileTypes(files: readonly ShelfFile[]): ShelfFileType[] {
  const present = new Set(files.map(shelfFileType));
  return SHELF_FILE_TYPES.filter(type => present.has(type));
}

export type ShelfPeriod = 'Today' | 'Yesterday' | 'Past week' | 'Past month' | 'Earlier';

function dayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function shelfPeriod(receivedAt: string, now: Date = new Date()): ShelfPeriod {
  const at = new Date(receivedAt);
  if (Number.isNaN(at.getTime())) return 'Earlier';
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Past week';
  if (days < 31) return 'Past month';
  return 'Earlier';
}

/** Consecutive runs of an already ordered list. */
export function groupShelfFiles(files: readonly ShelfFile[], now: Date = new Date()): Array<{ period: ShelfPeriod; files: ShelfFile[] }> {
  const groups: Array<{ period: ShelfPeriod; files: ShelfFile[] }> = [];
  for (const file of files) {
    const period = shelfPeriod(file.receivedAt, now);
    const last = groups[groups.length - 1];
    if (last?.period === period) last.files.push(file);
    else groups.push({ period, files: [file] });
  }
  return groups;
}

/**
 * The one sender a `from:` search found. Null without such a search or when
 * the files come from several people.
 */
export function shelfSender(files: readonly ShelfFile[], parsed: ParsedSearchQuery): string | null {
  if (!parsed.from || files.length === 0) return null;
  const first = files[0].senderEmail.trim().toLowerCase();
  if (files.some(file => file.senderEmail.trim().toLowerCase() !== first)) return null;
  return (files.find(file => file.senderName.trim())?.senderName || files[0].senderEmail).trim() || null;
}
