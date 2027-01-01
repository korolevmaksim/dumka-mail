import { MissingGmailThreadError } from './missingGmailThreads';
import { isTransientHttpError, scheduledAtForRetry } from './remoteRetry';
export { isTransientHttpError, parseRetryAfterMs, scheduledAtForRetry } from './remoteRetry';
import { isSqliteBusyError } from './sqliteWriteGuard';
import type { ActionKind, MailActionLog, MailRuleAction, MailThread } from '../shared/types';
import { createRfcMessageId, resolveActionRfcMessageId } from '../shared/rfcMessageId';
import { replyDraftPlaceholderValidationMessage } from '../shared/replyPipeline';
import { isGoogleReauthorizationRequiredError } from './googleAuthState';
import { parseMailActionPayload } from '../shared/mailActionFeedback';
import { heldScheduledSendFailure, lateScheduledSendAt } from '../shared/scheduledSend';

export interface ReconcilerDeps {
  actionLog: {
    listPending(nowIso?: string): MailActionLog[];
    listRunning(): MailActionLog[];
    save(log: MailActionLog): void;
    /** Current stored state of one action; lets the loop skip actions settled since the snapshot. */
    get?(id: string): MailActionLog | null;
  };
  threads: {
    get(accountId: string, threadId: string): MailThread | null;
    /** Called only to roll back `actionId`, the action that failed for good. */
    updateLabels(accountId: string, threadId: string, add: string[], remove: string[], actionId?: string): void;
  };
  drafts: {
    get(draftId: string): unknown;
    delete(draftId: string): void;
  };
  gmail: {
    modifyLabels(accountId: string, threadId: string, add: string[], remove: string[]): Promise<unknown>;
    trashThread(accountId: string, threadId: string): Promise<unknown>;
    untrashThread(accountId: string, threadId: string): Promise<unknown>;
    sendDraft(accountId: string, draft: unknown): Promise<unknown>;
    findMessageByRfcId?(accountId: string, rfcMessageId: string): Promise<string | null>;
  };
  buildForwardDraft(accountId: string, thread: MailThread, forwardTo: string): unknown;
  buildAutoReplyDraft(accountId: string, threadId: string, replyBody: string): unknown;
  onDraftSent?: (accountId: string, draftId: string) => void;
  /**
   * Throws when a parked `markDone` / `applyLabel` must not reach Gmail any
   * more (AI proposals, sender-rule archives). A throw fails the action
   * permanently and rolls back its local change; nothing is sent.
   */
  validateAgentProposalReplay?: (action: MailActionLog, payload: Record<string, unknown>) => void;
  /** After an action failed permanently and its local change was rolled back. */
  onPermanentFailure?: (action: MailActionLog) => void;
  /**
   * Runs the record of a permanent failure and the label rollback as one
   * write, ahead of the writes waiting for the database: those are newer than
   * the change being rolled back and must not land before it is undone.
   * Defaults to calling `fn`.
   */
  runRollback?: (fn: () => void) => void;
  /**
   * Records, as soon as the database lets it, an action the remote side
   * already took whose `completed` state hit a locked database. Without it
   * such an action is treated as not done and sent again.
   */
  settleLater?: (action: MailActionLog) => void;
  /** The remote side took the action (its `completed` state is stored or handed to `settleLater`). */
  onCompleted?: (action: MailActionLog) => void;
  /**
   * True while a scheduled message that is too late must be held instead of
   * sent (`shared/scheduledSend.ts`). Absent: every due message is sent.
   */
  holdLateScheduledSends?: () => boolean;
  /**
   * Stores a hold in one transaction: the draft loses its send time, `action`
   * (already marked failed, with the reason) is saved, and the notice for the
   * person is recorded. All three or none: a crash can never leave a held
   * message without its notice. Absent: only the action is saved.
   */
  holdScheduledSend?: (action: MailActionLog, held: { sendAt: string; draft: unknown }) => void;
  /** Atomically take this Send Later action, or skip a canceled or changed snapshot. */
  claimScheduledSend?: (action: MailActionLog, hold: boolean) => MailActionLog | null;
  /** After a hold was stored: tell the person now (notification, window). Must not write the hold itself. */
  onScheduledSendHeld?: (action: MailActionLog, held: { sendAt: string; draft: unknown }) => void;
  shouldDeferAccount?: (accountId: string) => boolean;
  onActionLogChanged?: () => void;
  createRfcMessageId?: () => string;
  now?: () => Date;
  logger?: Pick<Console, 'log' | 'error'>;
}

export function isNetworkError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err).toLowerCase();
  const code = String(err.code || '').toUpperCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('dns') ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH'
  );
}

export function isRetryableRemoteError(error: unknown): boolean {
  return isNetworkError(error) || isTransientHttpError(error) || isGoogleReauthorizationRequiredError(error);
}

function persistActionRfcMessageId(
  action: MailActionLog,
  payload: Record<string, unknown>,
  deps: ReconcilerDeps,
  fallback?: string | null,
): string {
  const resolved = resolveActionRfcMessageId(
    action.payloadJson,
    fallback,
    deps.createRfcMessageId || (() => createRfcMessageId()),
  );
  if (resolved.wrote) {
    action.payloadJson = resolved.payloadJson;
    payload.rfcMessageId = resolved.rfcMessageId;
    deps.actionLog.save(action);
  }
  return resolved.rfcMessageId;
}

/** Stores `completed` for an action the remote side already took. */
function recordCompleted(action: MailActionLog, deps: ReconcilerDeps): void {
  try {
    deps.actionLog.save(action);
  } catch (error) {
    // A locked database is not a reason to do the action again.
    if (!deps.settleLater || !isSqliteBusyError(error)) throw error;
    deps.settleLater({ ...action });
  }
  try {
    deps.onCompleted?.(action);
  } catch {
    // A hook must not turn a completed action into a failed pass.
  }
}

async function completeIfAlreadySent(
  action: MailActionLog,
  rfcMessageId: string,
  deps: ReconcilerDeps,
  now: () => Date,
  logger: Pick<Console, 'log' | 'error'>,
): Promise<boolean> {
  if (!deps.gmail.findMessageByRfcId) return false;
  const existingId = await deps.gmail.findMessageByRfcId(action.accountId, rfcMessageId);
  if (!existingId) return false;
  if (action.kind === 'send' && action.draftId) {
    try {
      deps.onDraftSent?.(action.accountId, action.draftId);
    } catch (pipelineError) {
      logger.error('[Sync Worker] Reply Pipeline update failed after idempotent send:', pipelineError);
    }
    deps.drafts.delete(action.draftId);
  }
  action.status = 'completed';
  action.completedAt = now().toISOString();
  recordCompleted(action, deps);
  return true;
}

/**
 * The chosen time of a pending `send` that must be held instead of sent
 * (`shared/scheduledSend.ts`), else null.
 */
function lateSendCandidate(action: MailActionLog, deps: ReconcilerDeps, now: Date): string | null {
  if (action.kind !== 'send' || !action.draftId || !deps.holdLateScheduledSends?.()) return null;
  try {
    return lateScheduledSendAt(action.payloadJson ? JSON.parse(action.payloadJson) : null, now);
  } catch {
    return null;
  }
}

// One reconciliation pass: replay every pending_sync action against Gmail.
// Moved verbatim from main/index.ts startBackgroundSyncWorker; semantics are
// pinned by tests/actionReconciler.test.ts — change them deliberately or not at all.
export async function reconcilePendingActions(deps: ReconcilerDeps): Promise<void> {
  const now = deps.now || (() => new Date());
  const logger = deps.logger || console;

  const pendingActions = deps.actionLog.listPending()
    .filter(action => !deps.shouldDeferAccount?.(action.accountId));
  if (pendingActions.length === 0) return;

  logger.log(`[Sync Worker] Found ${pendingActions.length} pending actions to sync`);

  for (const action of pendingActions) {
    // Calendar mutations have their own replay worker because they need event-cache
    // rollback and local-id replacement. Leaving them pending here prevents this
    // mail-only reconciler from fabricating a successful no-op.
    if (action.kind === 'createCalendarEvent' || action.kind === 'updateCalendarEvent' || action.kind === 'deleteCalendarEvent') {
      continue;
    }
    // The list above is a snapshot, and earlier iterations await Gmail. An action
    // cancelled, failed or completed in the meantime (for example a parked rule
    // archive cancelled because the user brought the conversation back) must not
    // be replayed, and must not be treated as a fresh rejection either.
    if (deps.actionLog.get) {
      const stored = deps.actionLog.get(action.id);
      if (!stored || stored.status !== 'pending_sync') continue;
    }
    // A scheduled message that is too late is held, not sent (decided once,
    // here). It is never marked `running`: until the hold is stored it stays
    // `pending_sync`, so a crash at any point leaves it to be held on the
    // next start instead of being failed by the stale-`running` recovery
    // without a word to the person. Nothing is sent on this path.
    const lateSince = lateSendCandidate(action, deps, now());
    const schedule = action.kind === 'send' && action.draftId ? parseMailActionPayload(action.payloadJson) : null;
    if (deps.claimScheduledSend && typeof schedule?.sendAt === 'string' && schedule.undoSend !== true) {
      const claimed = deps.claimScheduledSend(action, Boolean(lateSince));
      if (!claimed) continue;
      Object.assign(action, claimed);
    } else if (!lateSince) {
      action.status = 'running';
      deps.actionLog.save(action);
    }

    try {
      const payload = action.payloadJson ? JSON.parse(action.payloadJson) : {};
      if ((action.kind === 'markDone' || action.kind === 'applyLabel')
        && payload
        && typeof payload === 'object'
        && !Array.isArray(payload)) {
        deps.validateAgentProposalReplay?.(action, payload as Record<string, unknown>);
      }
      if (action.kind === 'markDone') {
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, [], ['INBOX']);
      } else if (action.kind === 'restoreInbox') {
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, ['INBOX'], []);
      } else if (action.kind === 'markRead') {
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, [], ['UNREAD']);
      } else if (action.kind === 'markUnread') {
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, ['UNREAD'], []);
      } else if (action.kind === 'moveToTrash') {
        await deps.gmail.trashThread(action.accountId, action.threadId!);
      } else if (action.kind === 'restoreFromTrash') {
        await deps.gmail.untrashThread(action.accountId, action.threadId!);
      } else if (action.kind === 'reportSpam') {
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, ['SPAM'], ['INBOX']);
      } else if (action.kind === 'restoreFromSpam') {
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, ['INBOX'], ['SPAM']);
      } else if (action.kind === 'muteThread') {
        const labelId = typeof payload.labelId === 'string' ? payload.labelId : null;
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, labelId ? [labelId] : [], ['INBOX']);
      } else if (action.kind === 'unmuteThread') {
        const labelId = typeof payload.labelId === 'string' ? payload.labelId : null;
        await deps.gmail.modifyLabels(action.accountId, action.threadId!, ['INBOX'], labelId ? [labelId] : []);
      } else if (action.kind === 'applyLabel' || action.kind === 'moveToLabel') {
        const labelId = typeof payload.labelId === 'string' ? payload.labelId : null;
        if (labelId) {
          await deps.gmail.modifyLabels(action.accountId, action.threadId!, [labelId], action.kind === 'moveToLabel' ? ['INBOX'] : []);
        }
      } else if (action.kind === 'removeLabel') {
        const labelId = typeof payload.labelId === 'string' ? payload.labelId : null;
        if (labelId) await deps.gmail.modifyLabels(action.accountId, action.threadId!, [], [labelId]);
      } else if (action.kind === 'send') {
        if (action.draftId) {
          const draft = deps.drafts.get(action.draftId);
          if (!draft) throw new Error('Draft not found for pending send.');
          const draftAccountId = typeof draft === 'object' && draft !== null && 'accountId' in draft
            ? String(draft.accountId).trim().toLowerCase()
            : '';
          if (!draftAccountId || draftAccountId !== action.accountId.trim().toLowerCase()) {
            throw new Error('Draft account does not match the pending send account.');
          }
          const draftBodyPlain = typeof draft === 'object' && draft !== null && 'bodyPlain' in draft
            ? String(draft.bodyPlain || '')
            : '';
          const draftBodyHtml = typeof draft === 'object' && draft !== null && 'bodyHtml' in draft
            ? String(draft.bodyHtml || '')
            : null;
          const placeholderError = replyDraftPlaceholderValidationMessage(draftBodyPlain, draftBodyHtml);
          if (placeholderError) throw new Error(placeholderError);
          const draftRfcMessageId = typeof draft === 'object' && draft !== null && 'rfcMessageId' in draft
            && typeof draft.rfcMessageId === 'string'
            ? draft.rfcMessageId
            : null;
          const rfcMessageId = persistActionRfcMessageId(action, payload, deps, draftRfcMessageId);
          if (await completeIfAlreadySent(action, rfcMessageId, deps, now, logger)) continue;
          // Only after Gmail confirmed the message is not there yet: a
          // scheduled message whose time passed long ago (the app was closed,
          // the Mac asleep, Gmail unreachable) is not sent behind the person's
          // back. It returns to Drafts and they decide.
          if (lateSince) {
            const held: MailActionLog = {
              ...action,
              status: 'failed',
              completedAt: now().toISOString(),
              failureMessage: heldScheduledSendFailure(lateSince),
            };
            // One transaction; a busy database throws and the action is retried.
            if (deps.holdScheduledSend) deps.holdScheduledSend(held, { sendAt: lateSince, draft });
            else deps.actionLog.save(held);
            Object.assign(action, held);
            logger.log(`[Sync Worker] Held scheduled send ${action.id}: it was due ${lateSince}.`);
            try {
              deps.onScheduledSendHeld?.(action, { sendAt: lateSince, draft });
            } catch (hookError) {
              logger.error('[Sync Worker] Held-send hook failed:', hookError);
            }
            continue;
          }
          await deps.gmail.sendDraft(action.accountId, { ...draft as object, rfcMessageId });
          try {
            deps.onDraftSent?.(action.accountId, action.draftId);
          } catch (pipelineError) {
            logger.error('[Sync Worker] Reply Pipeline update failed after confirmed send:', pipelineError);
          }
          deps.drafts.delete(action.draftId);
        }
      } else if (action.kind === 'forwardThread') {
        const payloadAction = payload.action as MailRuleAction | undefined;
        const forwardTo = payloadAction?.forwardTo;
        const thread = action.threadId ? deps.threads.get(action.accountId, action.threadId) : null;
        if (!forwardTo) throw new Error('Forward rule action is missing forwardTo.');
        if (!thread) throw new Error('Thread not found for pending forward rule.');
        const rfcMessageId = persistActionRfcMessageId(action, payload, deps);
        if (await completeIfAlreadySent(action, rfcMessageId, deps, now, logger)) continue;
        await deps.gmail.sendDraft(
          action.accountId,
          { ...(deps.buildForwardDraft(action.accountId, thread, forwardTo) as object), rfcMessageId },
        );
      } else if (action.kind === 'autoReply') {
        const payloadAction = payload.action as MailRuleAction | undefined;
        const replyBody = payloadAction?.replyBody?.trim();
        if (!replyBody) throw new Error('Auto-reply rule action is missing replyBody.');
        if (!action.threadId) throw new Error('Thread id is missing for pending auto-reply rule.');
        const rfcMessageId = persistActionRfcMessageId(action, payload, deps);
        if (await completeIfAlreadySent(action, rfcMessageId, deps, now, logger)) continue;
        await deps.gmail.sendDraft(
          action.accountId,
          { ...(deps.buildAutoReplyDraft(action.accountId, action.threadId, replyBody) as object), rfcMessageId },
        );
      }

      action.status = 'completed';
      action.completedAt = now().toISOString();
      recordCompleted(action, deps);
      logger.log(`[Sync Worker] Successfully synced action ${action.id} of kind ${action.kind}`);
    } catch (err: any) {
      if (isSqliteBusyError(err)) {
        // The local database stayed busy past the write retries. That is not a
        // Gmail failure: never roll back or fail the action, retry next pass.
        logger.log(`[Sync Worker] Local database busy, will retry action ${action.id} later.`);
        try {
          action.status = 'pending_sync';
          deps.actionLog.save(action);
        } catch {
          // Still busy; the action keeps its stored status and is retried.
        }
        break;
      }
      if (isRetryableRemoteError(err)) {
        logger.log(`[Sync Worker] Remote access is unavailable, will retry action ${action.id} later:`, err.message);
        action.status = 'pending_sync';
        const scheduledAt = scheduledAtForRetry(err, now());
        if (scheduledAt) action.scheduledAt = scheduledAt;
        deps.actionLog.save(action);
        break;
      } else {
        logger.error(`[Sync Worker] Action ${action.id} failed permanently:`, err);
        action.status = 'failed';
        action.completedAt = now().toISOString();
        action.failureMessage = err.message;
        const runRollback = deps.runRollback || ((fn: () => void) => fn());
        try {
          runRollback(() => {
            deps.actionLog.save(action);

            // A confirmed missing thread has already been removed from the cache.
            if (action.threadId && !(err instanceof MissingGmailThreadError)) {
              if (action.kind === 'markDone') {
                deps.threads.updateLabels(action.accountId, action.threadId, ['INBOX'], [], action.id);
              } else if (action.kind === 'restoreInbox') {
                deps.threads.updateLabels(action.accountId, action.threadId, [], ['INBOX'], action.id);
              } else if (action.kind === 'markRead') {
                deps.threads.updateLabels(action.accountId, action.threadId, ['UNREAD'], [], action.id);
              } else if (action.kind === 'markUnread') {
                deps.threads.updateLabels(action.accountId, action.threadId, [], ['UNREAD'], action.id);
              } else if (action.kind === 'moveToTrash') {
                deps.threads.updateLabels(action.accountId, action.threadId, ['INBOX'], ['TRASH'], action.id);
              } else if (action.kind === 'restoreFromTrash') {
                deps.threads.updateLabels(action.accountId, action.threadId, ['TRASH'], ['INBOX'], action.id);
              } else if (action.kind === 'reportSpam') {
                deps.threads.updateLabels(action.accountId, action.threadId, ['INBOX'], ['SPAM'], action.id);
              } else if (action.kind === 'restoreFromSpam') {
                deps.threads.updateLabels(action.accountId, action.threadId, ['SPAM'], ['INBOX'], action.id);
              } else if (action.kind === 'muteThread') {
                const rollbackPayload = action.payloadJson ? JSON.parse(action.payloadJson) : {};
                deps.threads.updateLabels(action.accountId, action.threadId, ['INBOX'], typeof rollbackPayload.labelId === 'string' ? [rollbackPayload.labelId] : [], action.id);
              } else if (action.kind === 'unmuteThread') {
                const rollbackPayload = action.payloadJson ? JSON.parse(action.payloadJson) : {};
                deps.threads.updateLabels(action.accountId, action.threadId, typeof rollbackPayload.labelId === 'string' ? [rollbackPayload.labelId] : [], ['INBOX'], action.id);
              } else if (action.kind === 'applyLabel' || action.kind === 'moveToLabel' || action.kind === 'removeLabel') {
                const rollbackPayload = action.payloadJson ? JSON.parse(action.payloadJson) : {};
                const labelId = typeof rollbackPayload.labelId === 'string' ? rollbackPayload.labelId : null;
                if (labelId && action.kind === 'removeLabel') {
                  deps.threads.updateLabels(action.accountId, action.threadId, [labelId], [], action.id);
                } else if (labelId) {
                  deps.threads.updateLabels(action.accountId, action.threadId, action.kind === 'moveToLabel' ? ['INBOX'] : [], [labelId], action.id);
                }
              }
            }
          });
        } catch (rollbackError) {
          // The rollback could not be written. The failure is still recorded
          // on its own, as it was before the two became one write.
          try {
            deps.actionLog.save(action);
          } catch {
            // The action keeps its stored status and is picked up again.
          }
          throw rollbackError;
        }
        try {
          deps.onPermanentFailure?.(action);
        } catch (hookError) {
          logger.error('[Sync Worker] Post-failure hook failed:', hookError);
        }
      }
    }
  }

  if (pendingActions.length > 0) {
    deps.onActionLogChanged?.();
  }
}

export const SEND_LIKE_KINDS: ReadonlySet<ActionKind> = new Set(['send', 'forwardThread', 'autoReply']);

// The kinds reconcilePendingActions actually dispatches. Any other kind hits the
// loop's fall-through and is marked 'completed' without doing any work, so recovery
// must never re-queue them (that would fabricate success).
export const REPLAYABLE_KINDS: ReadonlySet<ActionKind> = new Set([
  'markDone',
  'restoreInbox',
  'markRead',
  'markUnread',
  'moveToTrash',
  'restoreFromTrash',
  'reportSpam',
  'restoreFromSpam',
  'muteThread',
  'unmuteThread',
  'applyLabel',
  'removeLabel',
  'moveToLabel',
  'send',
  'forwardThread',
  'autoReply',
]);

// Stranded rows can be arbitrarily old (nothing ever cleaned them up); replaying
// months-old destructive intent (e.g. moveToTrash — Gmail purges trash after 30
// days) is worse than failing. Rows older than this are failed, not re-queued.
export const RECOVERY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// A crash or quit can strand actions in 'running' — listPending never picks them
// up again. Policy per kind:
// - send-like: failed (a send may already have left the outbox; never risk a duplicate)
// - replayable label-family, fresh: re-queued to pending_sync (Gmail label/trash
//   calls are idempotent, so replaying is safe), clearing stale failure fields
// - replayable label-family, older than RECOVERY_MAX_AGE_MS: failed (stale intent)
// - everything else (no dispatch branch): failed — re-queueing would fabricate success
export function recoverStaleRunningActions(deps: ReconcilerDeps): void {
  const now = deps.now || (() => new Date());
  const running = deps.actionLog.listRunning();
  if (running.length === 0) return;
  for (const action of running) {
    const ageMs = now().getTime() - new Date(action.createdAt).getTime();
    if (SEND_LIKE_KINDS.has(action.kind)) {
      action.status = 'failed';
      action.failureMessage = 'Interrupted while sending; not retried to avoid a duplicate send.';
      action.completedAt = now().toISOString();
    } else if (!REPLAYABLE_KINDS.has(action.kind)) {
      action.status = 'failed';
      action.failureMessage = 'Interrupted before completion; not retried automatically.';
      action.completedAt = now().toISOString();
    } else if (!(ageMs <= RECOVERY_MAX_AGE_MS)) {
      // NaN age (unparseable createdAt) fails closed rather than replaying.
      action.status = 'failed';
      action.failureMessage = 'Interrupted too long ago; not retried automatically.';
      action.completedAt = now().toISOString();
    } else {
      action.status = 'pending_sync';
      action.failureMessage = null;
      action.completedAt = null;
    }
    deps.actionLog.save(action);
  }
  deps.onActionLogChanged?.();
}

export function startBackgroundSyncWorker(deps: ReconcilerDeps, intervalMs = 15000): NodeJS.Timeout {
  const logger = deps.logger || console;
  try {
    recoverStaleRunningActions(deps);
  } catch (e) {
    // Recovery is best-effort; a repo error here must not abort app startup
    // (this is called synchronously from Electron's whenReady handler).
    logger.error('[Sync Worker] Stale-running recovery failed:', e);
  }

  let active = false;
  return setInterval(async () => {
    if (active) return;
    active = true;
    try {
      await reconcilePendingActions(deps);
    } catch (e) {
      logger.error('[Sync Worker] Error in background sync loop:', e);
    } finally {
      active = false;
    }
  }, intervalMs);
}
