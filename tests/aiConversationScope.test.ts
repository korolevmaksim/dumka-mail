import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AIConversation } from '../shared/types';

const require = createRequire(import.meta.url);

function canLoadNativeSqlite(): boolean {
  try {
    const Database = require('better-sqlite3') as {
      new (filename: string): { close: () => void };
    };
    const db = new Database(':memory:');
    db.close();
    return true;
  } catch {
    return false;
  }
}

const repositoryIt = canLoadNativeSqlite() ? it : it.skip;

async function withIsolatedDatabase<T>(
  run: (databaseModule: typeof import('../main/database')) => Promise<T> | T,
): Promise<T> {
  const previousHome = process.env.HOME;
  const home = mkdtempSync(join(tmpdir(), 'dumka-chat-repo-'));
  let databaseModule: typeof import('../main/database') | null = null;

  vi.resetModules();
  process.env.HOME = home;

  try {
    databaseModule = await import('../main/database');
    return await run(databaseModule);
  } finally {
    if (databaseModule) {
      databaseModule.getDatabase().close();
    }
    if (previousHome === undefined) {
      delete process.env.HOME;
    } else {
      process.env.HOME = previousHome;
    }
    vi.resetModules();
    rmSync(home, { recursive: true, force: true });
  }
}

describe('saved chat scope', () => {
  const chat: AIConversation = { id: 'c', title: 'Chat', accountId: 'a@example.com', threadId: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' };

  repositoryIt('stores and updates the accounts a chat drew on', async () => {
    await withIsolatedDatabase(({ AIConversationsRepo }) => {
      AIConversationsRepo.saveConversation({ ...chat, scopeAccountIds: ['a@example.com'] }, []);
      expect(AIConversationsRepo.list('a@example.com')[0].scopeAccountIds).toEqual(['a@example.com']);
      AIConversationsRepo.saveConversation({ ...chat, scopeAccountIds: ['a@example.com', 'b@example.com'] }, []);
      expect(AIConversationsRepo.list('a@example.com')[0].scopeAccountIds).toEqual(['a@example.com', 'b@example.com']);
    });
  });

  repositoryIt('adds the column to an older database and leaves old chats unknown', async () => {
    await withIsolatedDatabase(async ({ AIConversationsRepo, getDatabase }) => {
      const { runMigrations } = await import('../main/migrations');
      const db = getDatabase();
      db.exec('ALTER TABLE ai_conversations DROP COLUMN scope_account_ids_json');
      db.prepare("INSERT INTO ai_conversations (id, title, account_id, created_at, updated_at) VALUES ('old', 'Old', 'a@example.com', 'x', 'x')").run();
      runMigrations(db);
      expect(AIConversationsRepo.list('a@example.com')[0].scopeAccountIds).toBeNull();
    });
  });
});
