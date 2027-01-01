import type Database from 'better-sqlite3';
import { matchesSearchSource, type SearchExcerpt, type ShelfRequest } from '../shared/attachmentShelf';
import { parseSearchQuery } from '../shared/search';

type Row = Omit<SearchExcerpt, 'threadId' | 'accountId' | 'messageId'> & {
  id: string;
  isUnread: number;
  labels: string;
  hasAttachments: number;
};

/** Only project cached snippets. A long result must never load all bodies or attachments into the renderer. */
export function searchExcerpts(db: Database.Database, request: ShelfRequest): SearchExcerpt[] {
  const { threadIds, accountId, query, labelIds } = request;
  if (!Array.isArray(threadIds) || threadIds.length > 5 || !query.trim()) throw new Error('Invalid excerpt request');
  const parsed = parseSearchQuery(query);
  const hits = new Set(request.messageIds);
  const rows = db.prepare<[string, string], Row>(`
    SELECT id, sender_name AS senderName, sender_email AS senderEmail, received_at AS receivedAt,
      is_unread AS isUnread, label_ids_json AS labels, has_attachments AS hasAttachments, substr(snippet,1,320) AS snippet
    FROM messages WHERE account_id = ? AND thread_id = ?
    ORDER BY received_at DESC, rowid DESC LIMIT 100`);
  const result: SearchExcerpt[] = [];
  for (const threadId of threadIds) {
    for (const row of rows.iterate(accountId, threadId)) {
      if (!row.snippet || (parsed.hasAttachment !== undefined && Boolean(row.hasAttachments) !== parsed.hasAttachment)) continue;
      const labels: unknown = JSON.parse(row.labels);
      if (!Array.isArray(labels)) continue;
      const source = { ...row, isUnread: Boolean(row.isUnread), labelIds: labels.filter(l => typeof l === 'string') };
      if (!matchesSearchSource(source, parsed, hits, labelIds)) continue;
      const { id, snippet, senderEmail, senderName, receivedAt } = row;
      result.push({ accountId, threadId, messageId: id, snippet, senderEmail, senderName, receivedAt });
      break;
    }
  }
  return result;
}
