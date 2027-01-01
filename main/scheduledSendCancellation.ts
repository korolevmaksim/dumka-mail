import type Database from 'better-sqlite3';
import { parseMailActionPayload } from '../shared/mailActionFeedback';
import { normalizeRfcMessageId } from '../shared/rfcMessageId';
import { SCHEDULED_SEND_CANCELLED, type ScheduledSendEntry, type ScheduledSendTarget } from '../shared/scheduledSend';
import type { Draft, MailActionLog } from '../shared/types';
import { runWriteTransaction } from './sqliteWriteGuard';

// The ordinary Activity log has a 100-row window. A scheduled message can
// predate that whole window. Read only the metadata required to identify it.
const candidates = `
  SELECT a.id AS actionId, a.account_id AS accountId, a.draft_id AS draftId,
         a.payload_json AS payloadJson, a.scheduled_at AS sendAt,
         d.updated_at AS updatedAt, d.rfc_message_id AS rfcMessageId, d.subject
  FROM mail_action_log a
  JOIN drafts d ON d.id = a.draft_id AND d.account_id = a.account_id
  WHERE a.account_id = @accountId AND a.kind = 'send' AND a.status = 'pending_sync'
    AND a.completed_at IS NULL AND a.failure_message IS NULL
    AND a.scheduled_at > @now AND a.scheduled_at = d.send_at
    AND d.rfc_message_id IS NOT NULL AND d.rfc_message_id <> ''
    AND NOT EXISTS (
      SELECT 1 FROM mail_action_log other
      WHERE other.kind = 'send' AND other.draft_id = a.draft_id AND other.id <> a.id
        AND (other.status <> 'failed' OR other.failure_message IS NOT @cancelled)
    )
    AND NOT EXISTS (
      SELECT 1 FROM mail_action_log other
      WHERE other.kind = 'send' AND other.account_id = a.account_id AND other.id <> a.id
        AND CASE WHEN json_valid(other.payload_json)
          THEN trim(json_extract(other.payload_json, '$.rfcMessageId'), ' <>') END = trim(d.rfc_message_id, ' <>')
        AND (other.status <> 'failed' OR other.failure_message IS NOT @cancelled)
    )
    AND NOT EXISTS (
      SELECT 1 FROM messages m WHERE m.account_id = a.account_id
        AND m.rfc_message_id IS NOT NULL
        AND trim(m.rfc_message_id, ' <>') = trim(d.rfc_message_id, ' <>')
    )`;

interface Candidate extends ScheduledSendEntry {
  payloadJson: string | null;
}

function explicitSchedule({ payloadJson, ...entry }: Candidate, now: Date): ScheduledSendEntry | null {
  const payload = parseMailActionPayload(payloadJson);
  const due = Date.parse(entry.sendAt);
  // Only an untouched Send Later payload. Undo has its own lifecycle, and a
  // retry (even a retry with a future scheduled_at) may already have landed.
  if (!Number.isFinite(due) || due <= now.getTime() || new Date(due).toISOString() !== entry.sendAt
    || payload.sendAt !== entry.sendAt || payload.rfcMessageId !== entry.rfcMessageId
    || !normalizeRfcMessageId(entry.rfcMessageId) || !Number.isFinite(Date.parse(entry.updatedAt))
    || Object.keys(payload).some(key => key !== 'sendAt' && key !== 'rfcMessageId')) return null;
  return entry;
}

export function listScheduledSends(db: Database.Database, accountId: string, now = new Date()): ScheduledSendEntry[] {
  const rows = db.prepare<{ accountId: string; now: string; cancelled: string }, Candidate>(
    candidates + ' ORDER BY a.scheduled_at, a.id',
  ).all({ accountId, now: now.toISOString(), cancelled: SCHEDULED_SEND_CANCELLED });
  return rows.map(row => explicitSchedule(row, now)).filter(entry => entry !== null);
}

/** Run after queued writes and sample the clock only after acquiring the lock. */
export function cancelScheduledSend(db: Database.Database, target: ScheduledSendTarget, clock = () => new Date()): boolean {
  return runWriteTransaction(db, () => {
    const now = clock();
    const row = db.prepare<{ accountId: string; actionId: string; now: string; cancelled: string }, Candidate>(
      candidates + ' AND a.id = @actionId',
    ).get({ accountId: target.accountId, actionId: target.actionId, now: now.toISOString(), cancelled: SCHEDULED_SEND_CANCELLED });
    if (!row || !explicitSchedule(row, now) || row.draftId !== target.draftId
      || row.sendAt !== target.sendAt || row.updatedAt !== target.updatedAt || row.rfcMessageId !== target.rfcMessageId) {
      return false;
    }
    const timestamp = now.toISOString();
    const cancelledPayload = JSON.stringify({
      ...parseMailActionPayload(row.payloadJson), cancelledDraftUpdatedAt: row.updatedAt,
    });
    const stopped = db.prepare(`
      UPDATE mail_action_log SET status = 'failed', completed_at = ?, failure_message = ?, payload_json = ?
      WHERE id = ? AND account_id = ? AND draft_id = ? AND kind = 'send' AND status = 'pending_sync'
        AND scheduled_at = ? AND payload_json = ?
    `).run(timestamp, SCHEDULED_SEND_CANCELLED, cancelledPayload,
      row.actionId, row.accountId, row.draftId, row.sendAt, row.payloadJson);
    if (stopped.changes !== 1) return false;
    // Do not save an editor snapshot over newer body text or attachments.
    const released = db.prepare(`
      UPDATE drafts SET send_at = NULL, updated_at = ?
      WHERE id = ? AND account_id = ? AND send_at = ? AND rfc_message_id = ? AND updated_at = ?
    `).run(timestamp, row.draftId, row.accountId, row.sendAt, row.rfcMessageId, row.updatedAt);
    if (released.changes !== 1) throw new Error('The scheduled draft changed during cancellation.');
    return true;
  });
}

/**
 * The synchronous guard can flush queued cancellations between the worker’s
 * snapshot check and its save. Claim the exact pending version under the lock.
 * A late hold stays pending across crashes. Either path permanently removes
 * cancellation eligibility, including after a retry or a backward clock jump.
 */
export function claimScheduledSend(db: Database.Database, action: MailActionLog, hold: boolean): MailActionLog | null {
  const payload = parseMailActionPayload(action.payloadJson);
  const claimed: MailActionLog = {
    ...action,
    status: hold ? 'pending_sync' : 'running',
    payloadJson: JSON.stringify({ ...payload, scheduledClaimed: true }),
  };
  return runWriteTransaction(db, () => {
    const result = db.prepare(`
      UPDATE mail_action_log SET status = ?, payload_json = ?
      WHERE id = ? AND account_id = ? AND draft_id = ? AND kind = 'send' AND status = 'pending_sync'
        AND scheduled_at IS ? AND payload_json IS ? AND created_at = ?
    `).run(claimed.status, claimed.payloadJson, action.id, action.accountId, action.draftId,
      action.scheduledAt ?? null, action.payloadJson ?? null, action.createdAt);
    return result.changes === 1 ? claimed : null;
  });
}

/**
 * Used inside db:saveDraft's transaction for an editor write queued while
 * cancellation was waiting for SQLite. Editing never reinstates a schedule.
 * Creating a new schedule and parking an undo-send do not use this path.
 */
export function scheduledDraftEdit(db: Database.Database, draft: Draft): Draft {
  const stored = db.prepare<[string, string, string | null], { sendAt: string | null; updatedAt: string }>(`
    SELECT send_at AS sendAt, updated_at AS updatedAt FROM drafts
    WHERE id = ? AND account_id = ? AND rfc_message_id IS ?
  `).get(draft.id, draft.accountId, draft.rfcMessageId ?? null);
  const editedAt = Date.parse(draft.updatedAt);
  if (!stored || !draft.sendAt || !Number.isFinite(editedAt)
    || (stored.sendAt !== null && (stored.sendAt !== draft.sendAt || editedAt < Date.parse(stored.updatedAt)))) {
    throw new Error('The scheduled draft has changed or is no longer available.');
  }
  if (stored.sendAt === draft.sendAt) return draft;
  // A cancellation changed only the scheduling fields. Keep the pending
  // edit, but never let its timestamp move the draft backwards.
  const cancelled = db.prepare<string[], { payloadJson: string }>(`
    SELECT payload_json AS payloadJson FROM mail_action_log WHERE kind = 'send' AND draft_id = ? AND account_id = ?
      AND scheduled_at = ? AND status = 'failed' AND failure_message = ? AND completed_at = ?
  `).get(draft.id, draft.accountId, draft.sendAt, SCHEDULED_SEND_CANCELLED, stored.updatedAt);
  const prior = parseMailActionPayload(cancelled?.payloadJson);
  if (prior.rfcMessageId !== draft.rfcMessageId || typeof prior.cancelledDraftUpdatedAt !== 'string'
    || !(editedAt >= Date.parse(prior.cancelledDraftUpdatedAt))) {
    throw new Error('The draft was edited after scheduling changed.');
  }
  const updatedAt = new Date(Math.max(editedAt, Date.parse(stored.updatedAt) + 1)).toISOString();
  return { ...draft, sendAt: null, updatedAt };
}
