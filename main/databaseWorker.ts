import { searchExcerpts } from './searchExcerpts';
import { listShelfFiles, readShelfFile } from './attachmentShelf';
import { parentPort, workerData } from 'worker_threads';
import { attachWritePrioritySignal } from './sqliteWriteGuard';
import { ActionLogRepo, FollowUpRadarRepo, getDatabase, initializeDatabase, MessagesRepo, SearchRepo, ThreadDecisionsRepo, ThreadsRepo } from './database';
import {
  collectBriefingThreadBatch,
  collectPendingEmbeddingCandidates,
  saveEmbeddingVectors,
  selectBriefingThreads,
  threadSecurityInsights,
} from './mailAnalysisJobs';
import type { DatabaseWorkerRequest, DatabaseWorkerResponse } from './databaseWorkerProtocol';
import type { MailMessage } from '../shared/types';
import { REPLY_STYLE_SCAN_LIMIT, selectReplyStyleSamples } from '../shared/replyStyle';

function serializeError(error: unknown): { name: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack
    };
  }

  return {
    name: 'Error',
    message: String(error)
  };
}

function findNewMessages(messages: MailMessage[]): MailMessage[] {
  if (messages.length === 0) return [];

  const db = getDatabase();
  const checkExists = db.prepare('SELECT 1 FROM messages WHERE account_id = ? AND id = ?');
  return messages.filter(message => !checkExists.get(message.accountId, message.id));
}

function send(response: DatabaseWorkerResponse) {
  parentPort?.postMessage(response);
}

attachWritePrioritySignal((workerData as { writePrioritySignal?: SharedArrayBuffer } | null)?.writePrioritySignal);
initializeDatabase();

parentPort?.on('message', (request: DatabaseWorkerRequest) => {
  try {
    if (request.type === 'saveMessages') {
      const newMessages = request.notifyOfNew ? findNewMessages(request.messages) : [];
      MessagesRepo.save(request.messages, { indexBodies: request.indexBodies });
      send({ id: request.id, ok: true, result: { newMessages } });
      return;
    }

    if (request.type === 'followUpRadar') {
      send({ id: request.id, ok: true, result: FollowUpRadarRepo.listItems(request.accountId, request.options) });
      return;
    }

    if (request.type === 'senderCleanupStats') {
      send({ id: request.id, ok: true, result: MessagesRepo.senderCleanupStats(request.accountId) });
      return;
    }

    if (request.type === 'countInboxThreads') {
      send({ id: request.id, ok: true, result: ThreadsRepo.countInbox(request.accountIds, request.nowIso) });
      return;
    }

    if (request.type === 'deleteThread') {
      ThreadsRepo.delete(request.accountId, request.threadId);
      send({ id: request.id, ok: true, result: null });
      return;
    }

    if (request.type === 'deleteThreads') {
      ThreadsRepo.deleteMany(request.accountId, request.threadIds);
      send({ id: request.id, ok: true, result: null });
      return;
    }

    if (request.type === 'removeDeletedMessages') {
      send({ id: request.id, ok: true, result: ThreadsRepo.removeDeletedMessages(request.accountId, request.deletions) });
      return;
    }

    if (request.type === 'loggedMissingThreadIds') {
      send({ id: request.id, ok: true, result: ActionLogRepo.loggedMissingThreadIds(request.accountId) });
      return;
    }

    if (request.type === 'listThreads') {
      send({ id: request.id, ok: true, result: ThreadsRepo.listMany(request.accountIds) });
      return;
    }

    if (request.type === 'listMessagesForThread') {
      send({
        id: request.id,
        ok: true,
        result: MessagesRepo.listForThread(request.accountId, request.threadId),
      });
      return;
    }

    if (request.type === 'replyStyleSamples') {
      // The person's own recent messages are read and reduced to a few short
      // excerpts here; only those cross back to the main thread.
      send({
        id: request.id,
        ok: true,
        result: selectReplyStyleSamples(MessagesRepo.listOwnRecent(request.accountId, REPLY_STYLE_SCAN_LIMIT), {
          accountEmail: request.accountId,
          recipientEmail: request.recipientEmail,
          excludeThreadId: request.excludeThreadId,
          signaturePlain: request.signaturePlain,
        }),
      });
      return;
    }

    if (request.type === 'recentSenderMessages') {
      send({
        id: request.id,
        ok: true,
        result: MessagesRepo.listLatestBySender(request.accountId, request.senderEmail, request.limit),
      });
      return;
    }

    if (request.type === 'listMessageMetadataForThread') {
      send({
        id: request.id,
        ok: true,
        result: MessagesRepo.listMetadataForThreads(request.accountId, [request.threadId]).get(request.threadId) || [],
      });
      return;
    }

    if (request.type === 'threadSecurityInsights') {
      send({
        id: request.id,
        ok: true,
        result: threadSecurityInsights(
          request.accountId,
          request.threadId,
          request.mode,
          request.knownMessageCount,
        ),
      });
      return;
    }

    if (request.type === 'embeddingCandidates') {
      send({
        id: request.id,
        ok: true,
        result: collectPendingEmbeddingCandidates(request.accountId, request.model, request.source),
      });
      return;
    }

    if (request.type === 'saveEmbeddingVectors') {
      saveEmbeddingVectors(request.rows);
      send({ id: request.id, ok: true, result: null });
      return;
    }

    if (request.type === 'selectBriefingThreads') {
      send({
        id: request.id,
        ok: true,
        result: selectBriefingThreads(request.accountId, request.selection),
      });
      return;
    }

    if (request.type === 'briefingThreadBatch') {
      send({
        id: request.id,
        ok: true,
        result: collectBriefingThreadBatch(request.accountId, request.threadIds),
      });
      return;
    }

    if (request.type === 'unreadInboxThreads') {
      send({ id: request.id, ok: true, result: ThreadsRepo.listUnreadInbox(request.accountId, request.nowIso, request.limit) });
      return;
    }

    if (request.type === 'agentPrepInbox') {
      // Agent prep reads: the newest inbox threads (indexed, bounded) and only
      // their cached decisions, off the Electron main event loop.
      const threads = ThreadsRepo.listRecentInbox(request.accountId, request.limit);
      const decisions = ThreadDecisionsRepo.listForThreads(request.accountId, threads.map(thread => thread.id));
      send({ id: request.id, ok: true, result: { threads, decisions } });
      return;
    }

    if (request.type === 'getThreads') {
      const threads = request.threadIds.slice(0, 500)
        .map(threadId => ThreadsRepo.get(request.accountId, threadId))
        .filter((thread): thread is NonNullable<typeof thread> => Boolean(thread));
      send({ id: request.id, ok: true, result: threads });
      return;
    }

    if (request.type === 'runThreadMaintenance') {
      send({ id: request.id, ok: true, result: ThreadsRepo.runMaintenanceChunk(request.chunkSize) });
      return;
    }

    if (request.type === 'searchExcerpts') {
      send({ id: request.id, ok: true, result: searchExcerpts(getDatabase(), request.request) });
      return;
    }

    if (request.type === 'listShelfFiles') {
      send({ id: request.id, ok: true, result: listShelfFiles(getDatabase(), request.request) });
      return;
    }

    if (request.type === 'readShelfFile') {
      send({ id: request.id, ok: true, result: readShelfFile(getDatabase(), request.key) });
      return;
    }

    if (request.type === 'searchMail') {
      send({ id: request.id, ok: true, result: SearchRepo.search(request.accountId, request.ftsQuery) });
      return;
    }

    if (request.type === 'searchMailDetailed') {
      send({ id: request.id, ok: true, result: SearchRepo.searchDetailed(request.accountId, request.ftsQuery, request.limit) });
      return;
    }

    if (request.type === 'runSearchBodyIndexChunk') {
      send({ id: request.id, ok: true, result: SearchRepo.runBodyIndexUpdateChunk() });
      return;
    }

    if (request.type === 'saveThreads') {
      ThreadsRepo.save(request.threads);
      send({ id: request.id, ok: true, result: null });
      return;
    }

    // Reachable only if the worker bundle is older than the client that spawned
    // it; a named error beats a TypeError on an undefined field.
    throw new Error(`Unknown database worker request type: ${(request as { type: string }).type}`);
  } catch (error) {
    send({ id: request.id, ok: false, error: serializeError(error) });
  }
});
