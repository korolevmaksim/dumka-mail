import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reconcilePendingActions, type ReconcilerDeps } from '../main/actionReconciler';
import { runMigrations } from '../main/migrations';
import { cancelScheduledSend, claimScheduledSend, listScheduledSends, scheduledDraftEdit } from '../main/scheduledSendCancellation';
import { SCHEDULED_SEND_CANCELLED, type ScheduledSendTarget } from '../shared/scheduledSend';
import type { Draft, MailActionLog } from '../shared/types';

const accountId = 'a@example.com';
const otherAccount = 'b@example.com';
const updatedAt = '2026-09-10T09:00:00.000Z';
const clock = () => new Date('2026-09-10T09:05:00.000Z');
const sendAt = '2026-09-10T10:00:00.000Z';
const rfcMessageId = '<123.abc@dumka-mail.local>';
const target = { accountId, draftId: 'draft', actionId: 'action', sendAt, rfcMessageId, updatedAt };
const payload = JSON.stringify({ sendAt, rfcMessageId });

let db: Database.Database;
function insertAction(id = target.actionId, status = 'pending_sync', json = payload) {
  db.prepare(`INSERT INTO mail_action_log
    (id,account_id,draft_id,kind,status,created_at,scheduled_at,payload_json)
    VALUES (?,?,'draft','send',?,?,?,?)`).run(id, accountId, status, updatedAt, sendAt, json);
}
function getDraft() {
  return db.prepare<[string], Record<string, unknown>>('SELECT * FROM drafts WHERE id = ?').get(target.draftId);
}
function getAction() {
  return db.prepare<[], MailActionLog>(`
    SELECT id,account_id AS accountId,draft_id AS draftId,kind,status,created_at AS createdAt,
      scheduled_at AS scheduledAt,payload_json AS payloadJson,failure_message AS failureMessage,
      completed_at AS completedAt FROM mail_action_log WHERE id = 'action'
  `).get();
}
function cancel(input: ScheduledSendTarget = target) {
  return cancelScheduledSend(db, input, clock);
}
function list() {
  return listScheduledSends(db, accountId, clock());
}
function expectRefused() {
  const prior = [getAction(), getDraft()];
  expect(list()).toEqual([]);
  expect(cancel()).toBe(false);
  expect([getAction(), getDraft()]).toEqual(prior);
}

beforeEach(() => {
  db = new Database(':memory:');
  runMigrations(db);
  db.prepare(`INSERT INTO drafts
    (id, account_id, to_json, cc_json, bcc_json, subject, body_plain_text, body_html,
     attachments_json, rfc_message_id, send_at, updated_at)
    VALUES ('draft', ?, '[]', '[]', '[]', 'Subject', 'Body', '<b>Body</b>', '[{"id":"f"}]', ?, ?, ?)`)
    .run(accountId, rfcMessageId, sendAt, updatedAt);
  insertAction();
});
afterEach(() => db.close());

describe('cancel Send Later', () => {
  it('finds an older schedule beyond recent Activity and releases it exactly once without rewriting content', () => {
    runMigrations(db);
    for (let i = 0; i < 120; i++) {
      db.prepare(`INSERT INTO mail_action_log (id,account_id,kind,status,created_at)
        VALUES (?,?,'markRead','completed',?)`).run(String(i), accountId, clock().toISOString());
    }
    const before = getDraft();
    expect(list()).toEqual([{ ...target, subject: 'Subject' }]);
    expect(listScheduledSends(db, otherAccount, clock())).toEqual([]);
    expect(cancel()).toBe(true);
    expect(getDraft()).toEqual({ ...before, send_at: null, updated_at: clock().toISOString() });
    expect(getAction()).toMatchObject({
      status: 'failed', completedAt: clock().toISOString(), failureMessage: SCHEDULED_SEND_CANCELLED,
      payloadJson: JSON.stringify({ sendAt, rfcMessageId, cancelledDraftUpdatedAt: updatedAt }),
    });
    expectRefused();
    expect(db.prepare("SELECT count(*) AS n FROM mail_action_log WHERE status = 'completed'").get()).toEqual({ n: 120 });
    db.prepare('UPDATE drafts SET send_at = ?, updated_at = ?').run(sendAt, updatedAt);
    insertAction('rescheduled');
    expect(list()).toMatchObject([{ actionId: 'rescheduled' }]);
    expect(cancel()).toBe(false);
  });

  it('refuses mismatched account, draft, action, RFC id, schedule or revision', () => {
    for (const key of Object.keys(target)) expect(cancel({ ...target, [key]: 'different' })).toBe(false);
    expect(getAction()?.status).toBe('pending_sync');
    expect(getDraft()).toMatchObject({ send_at: sendAt });
  });

  it('rechecks the draft under the lock after a later edit or reschedule', () => {
    db.prepare("UPDATE drafts SET updated_at = ?, body_plain_text = 'new text'").run(clock().toISOString());
    expect(cancel()).toBe(false);
    const [fresh] = list();
    expect(cancel(fresh)).toBe(true);
    expect(getDraft()).toMatchObject({ body_plain_text: 'new text', send_at: null });
  });

  it.each([
    "UPDATE mail_action_log SET status='running'",
    "UPDATE mail_action_log SET status='queued'",
    "UPDATE mail_action_log SET status='completed'",
    "UPDATE mail_action_log SET kind='markRead'",
    "UPDATE mail_action_log SET completed_at='2026-01-01'",
    "UPDATE mail_action_log SET failure_message='timeout'",
    "UPDATE mail_action_log SET scheduled_at='2026-09-10T10:03:00.000Z'",
    "UPDATE mail_action_log SET payload_json='{}'",
    "UPDATE mail_action_log SET payload_json='bad'",
    "UPDATE mail_action_log SET payload_json=json_set(payload_json,'$.undoSend',1)",
    "UPDATE mail_action_log SET payload_json=json_set(payload_json,'$.undoSend',json('true'))",
    "UPDATE mail_action_log SET payload_json=json_remove(payload_json,'$.sendAt')",
    "UPDATE mail_action_log SET payload_json=json_set(payload_json,'$.sendAt','later')",
    "UPDATE drafts SET account_id='b@example.com'",
    "UPDATE drafts SET rfc_message_id='another'",
    'UPDATE drafts SET send_at=NULL',
    'DELETE FROM drafts',
    'DELETE FROM mail_action_log',
  ])('does not alter ineligible rows after %s', sql => {
    db.exec(sql);
    expectRefused();
  });

  it.each(['pending_sync', 'queued', 'running', 'completed', 'failed'])('refuses a second %s send for the same draft', status => {
    insertAction('other', status);
    expectRefused();
  });

  it('refuses another draft with a delivered Message-ID even before the sent copy syncs', () => {
    insertAction('other', 'completed', JSON.stringify({ rfcMessageId: rfcMessageId.slice(1, -1) }));
    db.prepare("UPDATE mail_action_log SET draft_id='other', account_id=? WHERE id='other'").run(otherAccount);
    expect(list()).toHaveLength(1);
    db.prepare("UPDATE mail_action_log SET account_id=? WHERE id='other'").run(accountId);
    expectRefused();
  });

  it('checks cached delivery evidence in the sending account even when the header has no angle brackets', () => {
    const receipt = db.prepare(`INSERT INTO messages
      (id,account_id,thread_id,sender_name,sender_email,subject,snippet,received_at,label_ids_json,is_unread,has_attachments,rfc_message_id)
      VALUES ('m',?,'t','Me',?,'Subject','',?,'["SENT"]',0,0,?)`);
    receipt.run(otherAccount, otherAccount, updatedAt, rfcMessageId);
    expect(list()).toHaveLength(1);
    receipt.run(accountId, accountId, updatedAt, rfcMessageId.slice(1, -1));
    expectRefused();
  });

  it('refuses the exact deadline and all overdue times, even before the next worker pass', () => {
    for (const now of [Date.parse(sendAt), Date.parse(sendAt) + 60_000]) {
      expect(cancelScheduledSend(db, target, () => new Date(now))).toBe(false);
    }
    expect(getAction()?.status).toBe('pending_sync');
  });

  it('retains a late editor change without reviving the schedule or overwriting a replacement draft', () => {
    const draft: Draft = {
      accountId, id: 'draft', updatedAt, rfcMessageId, sendAt, subject: 'Subject', bodyPlain: 'New text',
      to: [], cc: [], bcc: [], attachments: [],
    };
    const stale = { ...draft, updatedAt: '2026-09-10T08:59:59.000Z' };
    expect(() => scheduledDraftEdit(db, stale)).toThrow();
    expect(scheduledDraftEdit(db, draft)).toEqual(draft);
    expect(cancel()).toBe(true);
    expect(() => scheduledDraftEdit(db, stale)).toThrow();
    const saved = scheduledDraftEdit(db, draft);
    expect(saved).toEqual({ ...draft, sendAt: null, updatedAt: new Date(clock().getTime() + 1).toISOString() });
    db.prepare('UPDATE drafts SET updated_at=?').run(saved.updatedAt);
    expect(() => scheduledDraftEdit(db, draft)).toThrow();
    db.exec("UPDATE drafts SET send_at='2026-09-10T12:10:00.000Z'");
    expect(() => scheduledDraftEdit(db, draft)).toThrow();
    db.exec('DELETE FROM drafts');
    expect(() => scheduledDraftEdit(db, draft)).toThrow();
  });

  it('rolls back the journal change on failure of the draft update', () => {
    db.exec("CREATE TRIGGER blocked BEFORE UPDATE ON drafts BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    expect(() => cancel()).toThrow('disk full');
    expect(list()).toHaveLength(1);
    expect(getDraft()).toMatchObject({ send_at: sendAt });
  });
});

function worker() {
  const snapshot = getAction();
  if (!snapshot) throw new Error('Missing fixture');
  const save = vi.fn((log: MailActionLog) => {
    db.prepare('UPDATE mail_action_log SET status=?, payload_json=? WHERE id=?').run(log.status, log.payloadJson, log.id);
  });
  const deps: ReconcilerDeps = {
    now: () => new Date(sendAt),
    actionLog: { listPending: () => [snapshot], listRunning: () => [], get: () => getAction() ?? null, save },
    claimScheduledSend: (action, hold) => claimScheduledSend(db, action, hold),
    drafts: { get: () => ({ ...target, bodyPlain: 'Body' }), delete: vi.fn() },
    threads: { get: () => null, updateLabels: vi.fn() },
    gmail: {
      sendDraft: vi.fn(async () => 'sent'), modifyLabels: vi.fn(), trashThread: vi.fn(), untrashThread: vi.fn(),
      findMessageByRfcId: vi.fn(async () => null),
    },
    buildForwardDraft: vi.fn(), buildAutoReplyDraft: vi.fn(), logger: { log: vi.fn(), error: vi.fn() },
  };
  return deps;
}

describe('cancellation and the reconciler', () => {
  it('does not replay a canceled snapshot even if cancellation lands after the status check', async () => {
    const deps = worker();
    deps.claimScheduledSend = (action, hold) => {
      expect(cancel()).toBe(true);
      return claimScheduledSend(db, action, hold);
    };
    await reconcilePendingActions(deps);
    expect(deps.gmail.findMessageByRfcId).not.toHaveBeenCalled();
    expect(deps.gmail.sendDraft).not.toHaveBeenCalled();
    expect(getAction()?.status).toBe('failed');
  });

  it('cannot cancel during the Gmail lookup or after an ambiguous send retry, even after clock rollback', async () => {
    const deps = worker();
    deps.gmail.findMessageByRfcId = async () => {
      expect(getAction()?.status).toBe('running');
      expect(cancel()).toBe(false);
      return null;
    };
    deps.gmail.sendDraft = vi.fn(async () => { throw new Error('network timeout'); });
    await reconcilePendingActions(deps);
    expect(deps.gmail.sendDraft).toHaveBeenCalledTimes(1);
    expect(getAction()?.status).toBe('pending_sync');
    expectRefused();
  });

  it('does not steal a pending late hold while Gmail confirms delivery', async () => {
    const deps = worker();
    deps.now = () => new Date(Date.parse(sendAt) + 3_600_000);
    deps.holdLateScheduledSends = () => true;
    deps.gmail.findMessageByRfcId = async () => {
      expect(getAction()?.status).toBe('pending_sync');
      expect(cancel()).toBe(false);
      throw new Error('network timeout');
    };
    await reconcilePendingActions(deps);
    expect(deps.gmail.sendDraft).not.toHaveBeenCalled();
    expect(getAction()?.status).toBe('pending_sync');
    expectRefused();
  });
});
