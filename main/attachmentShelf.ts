import type Database from 'better-sqlite3';
import {
  byRecentFile, matchesShelfSource, rasterMime, SHELF_FILE_LIMIT, SHELF_THREAD_BATCH,
  SHELF_THUMBNAIL_CHARS, type ShelfCursor, type ShelfFile, type ShelfFileKey, type ShelfPage, type ShelfRequest,
} from '../shared/attachmentShelf';
import { parseSearchQuery } from '../shared/search';
import type { AttachmentMetadata } from '../shared/types';

const MESSAGE_BUDGET = 128;
const JSON_CHAR_BUDGET = 2 * 1024 * 1024;

interface ShelfRow {
  rowId: number;
  id: string;
  senderName: string;
  senderEmail: string;
  receivedAt: string;
  isUnread: number;
  labels: string;
  parts: string | null;
}

function isAttachment(value: unknown): value is AttachmentMetadata {
  return typeof value === 'object' && value !== null
    && 'id' in value && typeof value.id === 'string'
    && 'filename' in value && typeof value.filename === 'string'
    && 'mimeType' in value && typeof value.mimeType === 'string'
    && 'sizeBytes' in value && typeof value.sizeBytes === 'number'
    && (!('base64Data' in value) || typeof value.base64Data === 'string')
    && (!('attachmentId' in value) || value.attachmentId === null || typeof value.attachmentId === 'string');
}

function parseArray(json: string): unknown[] {
  try {
    const values: unknown = JSON.parse(json);
    return Array.isArray(values) ? values : [];
  } catch (error) {
    if (error instanceof SyntaxError) return [];
    throw error;
  }
}

// Indexed by account, thread and date. Count even messages without files against
// the budget so a single long conversation cannot starve the reader or sync.
export const SHELF_ROWS_SQL = `
  SELECT rowid AS rowId, id, sender_name AS senderName, sender_email AS senderEmail,
    received_at AS receivedAt, is_unread AS isUnread, label_ids_json AS labels,
    CASE WHEN has_attachments = 1 THEN attachments_json END AS parts
  FROM messages WHERE account_id = ? AND thread_id = ?
    AND (received_at, rowid) < (?, ?)
  ORDER BY received_at DESC, rowid DESC LIMIT ?`;

export function listShelfFiles(db: Database.Database, request: ShelfRequest): ShelfPage {
  const { accountId, threadIds, cursor, query, labelIds } = request;
  if (!Array.isArray(threadIds) || threadIds.length > SHELF_THREAD_BATCH
    || (cursor && (!Number.isInteger(cursor.threadIndex) || cursor.threadIndex < 0 || cursor.threadIndex >= threadIds.length))) {
    throw new Error('Invalid attachment page');
  }
  const parsed = parseSearchQuery(query);
  const hits = new Set(request.messageIds);
  const rows = db.prepare<[string, string, string, number, number], ShelfRow>(SHELF_ROWS_SQL);
  const files: ShelfFile[] = [];
  const page = (next?: ShelfCursor): ShelfPage => ({
    files: files.sort(byRecentFile).slice(0, SHELF_FILE_LIMIT + 1), cursor: next,
  });
  let remaining = MESSAGE_BUDGET;
  let chars = JSON_CHAR_BUDGET;
  for (let i = cursor?.threadIndex ?? 0; i < threadIds.length; ++i) {
    const threadId = threadIds[i];
    const start = cursor?.threadIndex === i ? cursor : undefined;
    const batch = rows.iterate(accountId, threadId, start?.receivedAt ?? '\uffff', start?.rowId ?? 0, remaining);
    for (const row of batch) {
      --remaining;
      chars -= row.parts?.length ?? 0;
      if (row.parts && matchesShelfSource({
        ...row, isUnread: Boolean(row.isUnread),
        labelIds: parsed.label || parsed.inSplit ? parseArray(row.labels).filter(label => typeof label === 'string') : [],
      }, parsed, hits, labelIds)) {
        const parts = parseArray(row.parts);
        let added = 0;
        for (const [index, part] of parts.entries()) {
          if (!isAttachment(part)) continue;
          if ((part.isInline || part.contentId) && part.mimeType.toLowerCase().startsWith('image/')) continue;
          const { id, filename, mimeType, sizeBytes, base64Data } = part;
          const thumbnail = base64Data && base64Data.length <= SHELF_THUMBNAIL_CHARS && rasterMime(mimeType)
            ? base64Data : undefined;
          files.push({
            accountId, threadId, messageId: row.id, index, id, filename, mimeType, sizeBytes,
            senderName: row.senderName, senderEmail: row.senderEmail, receivedAt: row.receivedAt, thumbnail,
          });
          if (++added > SHELF_FILE_LIMIT) break;
        }
      }
      if (!remaining || chars <= 0) return page({ threadIndex: i, receivedAt: row.receivedAt, rowId: row.rowId });
    }
  }
  return page();
}

/** Recheck the exact MIME part on demand before opening or saving it. */
export function readShelfFile(db: Database.Database, key: ShelfFileKey): AttachmentMetadata | null {
  const row = db.prepare<[string, string, string], { parts: string }>(
    'SELECT attachments_json AS parts FROM messages WHERE account_id = ? AND thread_id = ? AND id = ?',
  ).get(key.accountId, key.threadId, key.messageId);
  if (!row || !Number.isInteger(key.index) || key.index < 0) return null;
  const part = parseArray(row.parts)[key.index];
  return isAttachment(part) && part.id === key.id ? part : null;
}
