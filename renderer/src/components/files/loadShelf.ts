import {
  byRecentFile, shelfLimit, SHELF_FILE_LIMIT, SHELF_THREAD_BATCH, type ShelfCursor, type ShelfFile,
  type ShelfPage, type ShelfRequest,
} from '../../../../shared/attachmentShelf';
import { labelMatchesSearchQuery } from '../../../../shared/labels';
import { parseSearchQuery } from '../../../../shared/search';
import type { MailLabelDefinition } from '../../../../shared/types';
import type { VisibleMailResult } from '../../stores/useMailState';

export interface ShelfSource {
  result: VisibleMailResult;
  accountIds: string[];
  labels: MailLabelDefinition[];
}

/** One bounded page in flight. Changing scope drops the page and stops the scan. */
export async function loadShelf(
  { result, accountIds, labels }: ShelfSource,
  read: (request: ShelfRequest) => Promise<ShelfPage>,
  signal: AbortSignal,
  wanted: number = SHELF_FILE_LIMIT,
): Promise<ShelfFile[]> {
  const limit = shelfLimit(wanted);
  const { query, matchLists, threads } = result;
  const parsed = parseSearchQuery(query);
  if (!threads.length || parsed.hasAttachment === false) return [];
  const allowed = new Set(accountIds);
  const hitsByAccount = new Map<string, Map<string, string[]>>();
  for (const list of matchLists) {
    const hits = hitsByAccount.get(list.accountId) ?? new Map<string, string[]>();
    for (const { threadId, messageId } of list.entries) {
      const ids = hits.get(threadId) ?? [];
      ids.push(messageId);
      hits.set(threadId, ids);
    }
    hitsByAccount.set(list.accountId, hits);
  }
  const label = parsed.label;
  const labelIds = label ? labels.filter(item => labelMatchesSearchQuery(item.id, label, [item])) : [];
  const files: ShelfFile[] = [];
  // Ordinary mailbox rows are chronological. Text results have a ranked
  // section at the top and are already bounded by the two search engines.
  for (let offset = 0; offset < threads.length;) {
    signal.throwIfAborted();
    if (!parsed.textTerms.length && files.length > limit
      && Date.parse(threads[offset].lastMessageAt) < Date.parse(files[limit].receivedAt)) break;
    const batches = new Map<string, string[]>();
    let candidates = 0;
    const end = Math.min(threads.length, offset + 2048);
    while (offset < end && candidates < SHELF_THREAD_BATCH) {
      const thread = threads[offset++];
      if (!thread.hasAttachments || !allowed.has(thread.accountId)) continue;
      if (parsed.textTerms.length && !hitsByAccount.get(thread.accountId)?.has(thread.id)) continue;
      const ids = batches.get(thread.accountId) ?? [];
      ids.push(thread.id);
      batches.set(thread.accountId, ids);
      ++candidates;
    }
    if (!candidates && offset < threads.length) await new Promise(resolve => setTimeout(resolve, 0));
    for (const [accountId, batch] of batches) {
      let threadIds = batch;
      const hits = hitsByAccount.get(accountId);
      const messageIds = hits ? threadIds.flatMap(id => hits.get(id) ?? []) : undefined;
      const matchingLabels = labelIds.filter(item => item.accountId === accountId).map(item => item.id);
      let cursor: ShelfCursor | undefined;
      while (threadIds.length) {
        signal.throwIfAborted();
        const page = await read({ accountId, threadIds, query, messageIds, labelIds: matchingLabels, cursor,
          ...(limit === SHELF_FILE_LIMIT ? {} : { limit }) });
        signal.throwIfAborted();
        files.push(...page.files);
        files.sort(byRecentFile);
        if (files.length > limit + 1) files.length = limit + 1;
        cursor = page.cursor;
        if (!cursor) break;
        // A very long thread can fill the whole shelf. Skip its older rows,
        // keeping all other candidate threads in this batch.
        if (files.length > limit
          && Date.parse(cursor.receivedAt) < Date.parse(files[limit].receivedAt)) {
          threadIds = threadIds.slice(cursor.threadIndex + 1);
          cursor = undefined;
        }
      }
    }
  }
  return files;
}
