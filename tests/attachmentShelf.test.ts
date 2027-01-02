import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listShelfFiles, readShelfFile, SHELF_ROWS_SQL } from '../main/attachmentShelf';
import { runMigrations } from '../main/migrations';
import { loadShelf, type ShelfSource } from '../renderer/src/components/files/loadShelf';
import { registerMessageReader, requestMessageJump } from '../renderer/src/lib/messageJump';
import { SHELF_BROWSER_LIMIT, SHELF_FILE_LIMIT, SHELF_THREAD_BATCH, type ShelfRequest } from '../shared/attachmentShelf';
import type { AttachmentMetadata, MailThread } from '../shared/types';

const work = 'work@example.com';
const home = 'home@example.com';
const date = '2026-03-05T12:00:00.000Z';
const file: AttachmentMetadata = { id: 'a', filename: 'report.pdf', mimeType: 'application/pdf', sizeBytes: 1200 };
function thread(accountId = work, id = 't', lastMessageAt = date): MailThread {
  return {
    id, accountId, lastMessageAt, senderEmail: 'john@example.com', senderNames: ['John', 'Anne'],
    subject: 'Subject', snippet: '', labelIds: ['INBOX'], hasAttachments: true, isUnread: true,
  };
}

function scope(query = '', threads = [thread()]): ShelfSource {
  return {
    accountIds: [work], labels: [],
    result: { threads, query, scopeKey: work, mailboxView: 'inbox', matchLists: [] },
  };
}

describe('recent files in the published mailbox', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = new Database(':memory:');
    runMigrations(db);
  });
  afterEach(() => db.close());
  function save(id: string, {
    account = work, conversation = 't', sender = 'John', email = 'j@sub.example.com',
    received = date, labels = ['INBOX', 'UNREAD'], parts = [file],
  } = {}) {
    db.prepare(`INSERT INTO messages
      (id,account_id,thread_id,sender_name,sender_email,subject,snippet,received_at,label_ids_json,is_unread,has_attachments,attachments_json)
      VALUES (?,?,?,?,?,'Subject','',?,?,?,?,?)`)
      .run(id, account, conversation, sender, email, received, JSON.stringify(labels),
        Number(labels.includes('UNREAD')), Number(parts.length > 0), JSON.stringify(parts));
  }
  const read = async (request: ShelfRequest) => listShelfFiles(db, request);
  const load = (source: ShelfSource) => loadShelf(source, read, new AbortController().signal);

  it('uses message senders, visible threads and the active account, including duplicate Gmail ids', async () => {
    save('1');
    save('2', { sender: 'Anne', email: 'anne@example.com' });
    save('3', { conversation: 'hidden' });
    save('1', { account: home, sender: 'Anne', email: 'anne@example.com' });
    const input = scope('from:john', [thread(), thread(home)]);
    expect(await load(input)).toMatchObject([{ accountId: work, threadId: 't', messageId: '1' }]);
    input.result.query = '';
    expect(await load(input)).toHaveLength(2);
    input.accountIds.push(home);
    expect(await load(input)).toHaveLength(3);
  });

  it('intersects sender, dates, unread, domain and label with the message carrying each file', async () => {
    save('old', { received: '2025-01-01T10:00:00Z' });
    save('read', { labels: ['SENT'] });
    save('unread', { labels: ['INBOX', 'UNREAD', 'Label_12'] });
    save('other', { email: 'john@wrongexample.com' });
    const input = scope('sender:JOHN domain:example.com after:2026-02-01 is:unread has:attachment');
    expect(await load(input)).toMatchObject([{ messageId: 'unread' }]);
    expect(await load(scope('in:sent is:read'))).toMatchObject([{ messageId: 'read' }]);
    input.labels = [{ id: 'Label_12', accountId: home, name: 'Receipts', type: 'user' }];
    input.result.query = 'label:receipts';
    expect(await load(input)).toEqual([]);
    input.labels[0].accountId = work;
    expect(await load(input)).toMatchObject([{ messageId: 'unread' }]);
    expect(await load(scope('has:noattachment'))).toEqual([]);
  });

  it('keeps only the exact FTS and semantic hit messages from their own accounts', async () => {
    save('a'); save('b'); save('c'); save('a', { account: home });
    const input = scope('report', [thread(), thread(home)]);
    input.accountIds.push(home);
    expect(await load(input)).toEqual([]);
    input.result.matchLists = [
      { accountId: work, source: 'fts', entries: [{ threadId: 't', messageId: 'a' }] },
      { accountId: work, source: 'semantic', entries: [{ threadId: 't', messageId: 'b' }] },
    ];
    expect(await load(input)).toMatchObject([{ accountId: work, messageId: 'a' }, { accountId: work, messageId: 'b' }]);
  });

  it('sends only small local raster thumbnails and rechecks the exact source before reading bytes', async () => {
    const png = { ...file, mimeType: 'image/png', filename: 'picture.png', base64Data: 'aGVsbG8=' };
    save('a', { parts: [
      { ...png, isInline: true }, png, { ...png, mimeType: 'image/svg+xml' },
      { ...png, base64Data: 'a'.repeat(100_000) }, { ...file, base64Data: 'aGVsbG8=' },
    ] });
    const files = await load(scope());
    expect(files.map(item => item.thumbnail)).toEqual([png.base64Data, undefined, undefined, undefined]);
    expect(files.some(item => 'base64Data' in item)).toBe(false);
    expect(files[0].index).toBe(1);
    expect(readShelfFile(db, files[0])).toEqual(png);
    for (const change of [{ id: 'x' }, { index: 8 }, { accountId: home }, { threadId: 'x' }, { messageId: 'x' }]) {
      expect(readShelfFile(db, { ...files[0], ...change })).toBeNull();
    }
  });

  it('leaves out calendar invitations and signature images', async () => {
    const png = { ...file, mimeType: 'image/png', filename: 'beach.png', sizeBytes: 400_000 };
    save('a', { parts: [
      { ...file, filename: 'invite.ics', mimeType: 'text/calendar' },
      { ...file, filename: 'meeting', mimeType: 'text/calendar; method=REQUEST' },
      { ...file, filename: 'EVENT.ICS', mimeType: 'application/octet-stream' },
      { ...png, filename: 'image001.png', sizeBytes: 30_000 },
      { ...png, filename: 'team.png', sizeBytes: 4_000, isInline: true, contentId: 'sig' },
      { ...png, filename: 'banner.png', isInline: true, contentId: 'Hero@x' },
      { ...png, isInline: true, contentId: 'f_abc' },
      file,
    ] });
    db.prepare('UPDATE messages SET body_html = ?').run('<img src="cid:hero@x">');
    expect((await load(scope())).map(item => [item.filename, item.index])).toEqual([['beach.png', 6], ['report.pdf', 7]]);
  });

  it('collects more files for the browser, within a fixed bound', async () => {
    const rows = Array.from({ length: 300 }, (_, i) =>
      thread(work, String(i), new Date(Date.parse(date) - i * 60_000).toISOString()));
    rows.forEach(({ id, lastMessageAt }) => save(id, { conversation: id, received: lastMessageAt }));
    const files = await loadShelf(scope('', rows), read, new AbortController().signal, 100_000);
    expect(files).toHaveLength(SHELF_BROWSER_LIMIT + 1);
    expect(files.at(-1)?.messageId).toBe(String(SHELF_BROWSER_LIMIT));
  });

  it('uses indexed pages with tie-breaking across a long thread, never reading mail bodies', async () => {
    const plan = db.prepare('EXPLAIN QUERY PLAN ' + SHELF_ROWS_SQL).all(work, 't', date, 1, 128);
    expect(JSON.stringify(plan)).toContain('idx_messages_account_thread_received_at');
    expect(JSON.stringify(plan)).not.toMatch(/SCAN messages|TEMP B-TREE/);
    save('first');
    for (let i = 0; i < 250; i++) save(String(i), { parts: [] });
    const pages = vi.fn(read);
    const files = await loadShelf(scope(), pages, new AbortController().signal);
    expect(pages).toHaveBeenCalledTimes(2);
    expect(files).toMatchObject([{ messageId: 'first' }]);
    expect(() => listShelfFiles(db, { accountId: work, threadIds: Array(SHELF_THREAD_BATCH + 1).fill('t'), query: '' })).toThrow();
  });

  it('does not drop the rest of the batch when a long conversation fills the shelf', async () => {
    for (let i = 0; i < 300; i++) {
      save(String(i), { received: new Date(Date.parse(date) - i * 60_000).toISOString() });
    }
    save('recent', { conversation: 'sibling' });
    const pages = vi.fn(read);
    const files = await loadShelf(scope('', [thread(), thread(work, 'sibling')]), pages, new AbortController().signal);
    expect(files.slice(0, 2).map(item => item.messageId)).toContain('recent');
    expect(pages).toHaveBeenCalledTimes(2);
    expect(pages.mock.calls[0][0].threadIds).toEqual(['t', 'sibling']);
    expect(pages.mock.calls[1][0].threadIds).toEqual(['sibling']);
  });

  it('orders by attachment date, stops at a bounded recent window and aborts between batches', async () => {
    const rows = Array.from({ length: 10_000 }, (_, i) =>
      thread(work, String(i), new Date(Date.parse(date) - i * 60_000).toISOString()));
    rows.slice(0, 100).forEach(({ id, lastMessageAt }) => save(id, { conversation: id, received: lastMessageAt }));
    const pages = vi.fn(read);
    const files = await loadShelf(scope('', rows), pages, new AbortController().signal);
    expect(files).toHaveLength(SHELF_FILE_LIMIT + 1);
    expect(files[0].messageId).toBe('0');
    expect(files.at(-1)?.messageId).toBe(String(SHELF_FILE_LIMIT));
    expect(pages).toHaveBeenCalledTimes(2);
    const controller = new AbortController();
    const stale = vi.fn(async (request: ShelfRequest) => {
      controller.abort();
      return read(request);
    });
    await expect(loadShelf(scope('', rows), stale, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(stale).toHaveBeenCalledTimes(1);
  });
});

describe('exact message navigation', () => {
  it('delivers once to the correct ready reader and expires unconsumed requests', () => {
    vi.useFakeTimers();
    const onJump = vi.fn();
    const target = { accountId: work, threadId: 't', messageId: 'early' };
    const register = (accountId = work) => registerMessageReader({ accountId, threadId: 't', onJump });
    try {
      requestMessageJump(target);
      register(home)();
      expect(onJump).not.toHaveBeenCalled();
      register()();
      expect(onJump).toHaveBeenCalledWith('early');
      const cleanup = register();
      expect(onJump).toHaveBeenCalledTimes(1);
      requestMessageJump({ ...target, messageId: 'older' });
      expect(onJump).toHaveBeenLastCalledWith('older');
      cleanup();
      requestMessageJump(target);
      vi.advanceTimersByTime(11_000);
      register()();
      expect(onJump).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
