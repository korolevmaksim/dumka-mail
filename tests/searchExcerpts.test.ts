import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../main/migrations';
import { searchExcerpts } from '../main/searchExcerpts';

describe('Harbor local search sources', () => {
  let db: Database.Database;
  const scope = { accountId: 'one@example.org', threadIds: ['t'] };

  beforeEach(() => {
    db = new Database(':memory:');
    runMigrations(db);
    const insert = db.prepare(`INSERT INTO messages
      (id,account_id,thread_id,sender_name,sender_email,subject,snippet,received_at,label_ids_json,is_unread,has_attachments,attachments_json)
      VALUES (?,?,'t',?,?,'Subject',?,?,'["INBOX","Tag1"]',0,?,'[]')`);
    insert.run('earlier', scope.accountId, 'John', 'john@example.org', 'Could you send the plan?', '2026-04-04T10:00:00Z', 1);
    insert.run('later', scope.accountId, 'Kim', 'kim@example.org', 'Not from John', '2026-04-05T11:00:00Z', 0);
    insert.run('earlier', 'two@example.org', 'John', 'john@example.org', 'Different account', '2026-04-05T12:00:00Z', 1);
  });
  afterEach(() => db.close());

  it('opens the actual message matching both sender and words within the requested account', () => {
    const input = { ...scope, query: 'from:john plan' };
    expect(searchExcerpts(db, { ...input, messageIds: ['later'] })).toEqual([]);
    expect(searchExcerpts(db, { ...input, messageIds: ['earlier'] })).toEqual([{
      accountId: scope.accountId, threadId: 't', messageId: 'earlier',
      snippet: 'Could you send the plan?', senderName: 'John', senderEmail: 'john@example.org',
      receivedAt: '2026-04-04T10:00:00Z',
    }]);
  });

  it('honors negative attachment filters and explicit account label mappings', () => {
    expect(searchExcerpts(db, { ...scope, query: 'from:john has:attachment' })[0].messageId).toBe('earlier');
    expect(searchExcerpts(db, { ...scope, query: 'from:john has:noattachment' })).toEqual([]);
    expect(searchExcerpts(db, { ...scope, query: 'label:studio' })).toEqual([]);
    expect(searchExcerpts(db, { ...scope, query: 'label:studio', labelIds: ['Tag1'] })[0].messageId).toBe('later');
    expect(searchExcerpts(db, { ...scope, query: 'from:john after:2026-04-06' })).toEqual([]);
  });

  it('rejects empty or oversized requests', () => {
    expect(() => searchExcerpts(db, { ...scope, query: ' ' })).toThrow();
    expect(() => searchExcerpts(db, { ...scope, query: 'test', threadIds: Array(6).fill('t') })).toThrow();
  });
});
