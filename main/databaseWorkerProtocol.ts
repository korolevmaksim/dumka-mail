import type { FollowUpRadarListOptions } from '../shared/types';
// The single source of truth for the database worker's message contract.
//
// `databaseWorkerClient` (main process) and `databaseWorker` (worker thread) both
// import from here so a new operation cannot be added to one side only: the two
// used to carry hand-maintained copies of this union, and a drift between them
// would have compiled cleanly and failed at runtime.
//
// Type-only module — nothing here is emitted, so importing it does not pull
// `worker_threads` or the repositories into either bundle.
import type { ShelfFileKey, ShelfRequest } from '../shared/attachmentShelf';
import type { MailEmbeddingRow } from './database';
import type {
  BriefingThreadSelection,
  EmbeddingCandidateSource,
  ThreadSecurityMode,
} from './mailAnalysisJobs';
import type { DeletedConversationMessages } from '../shared/gmailHistory';
import type { MailMessage, MailThread } from '../shared/types';

export type DatabaseWorkerPayload =
  | { type: 'saveMessages'; messages: MailMessage[]; notifyOfNew?: boolean; indexBodies?: boolean }
  | { type: 'saveThreads'; threads: MailThread[] }
  | { type: 'deleteThread'; accountId: string; threadId: string }
  | { type: 'deleteThreads'; accountId: string; threadIds: string[] }
  | { type: 'removeDeletedMessages'; accountId: string; deletions: DeletedConversationMessages[] }
  | { type: 'loggedMissingThreadIds'; accountId: string }
  | { type: 'listThreads'; accountIds: string[] }
  | { type: 'countInboxThreads'; accountIds: string[]; nowIso: string }
  | { type: 'unreadInboxThreads'; accountId: string; nowIso: string; limit: number }
  | { type: 'listMessagesForThread'; accountId: string; threadId: string }
  | { type: 'listMessageMetadataForThread'; accountId: string; threadId: string }
  | { type: 'recentSenderMessages'; accountId: string; senderEmail: string; limit: number }
  | { type: 'replyStyleSamples'; accountId: string; recipientEmail: string; excludeThreadId: string | null; signaturePlain: string }
  | { type: 'senderCleanupStats'; accountId: string }
  | { type: 'followUpRadar'; accountId: string; options: FollowUpRadarListOptions }
  | {
      type: 'threadSecurityInsights';
      accountId: string;
      threadId: string;
      mode: ThreadSecurityMode;
      knownMessageCount?: number;
    }
  | { type: 'embeddingCandidates'; accountId: string; model: string; source: EmbeddingCandidateSource }
  | { type: 'saveEmbeddingVectors'; rows: MailEmbeddingRow[] }
  | { type: 'selectBriefingThreads'; accountId: string; selection: BriefingThreadSelection }
  | { type: 'briefingThreadBatch'; accountId: string; threadIds: string[] }
  | { type: 'agentPrepInbox'; accountId: string; limit: number }
  | { type: 'getThreads'; accountId: string; threadIds: string[] }
  | { type: 'runThreadMaintenance'; chunkSize?: number }
  | { type: 'searchExcerpts'; request: ShelfRequest }
  | { type: 'listShelfFiles'; request: ShelfRequest }
  | { type: 'readShelfFile'; key: ShelfFileKey }
  | { type: 'searchMail'; accountId: string; ftsQuery: string }
  | { type: 'searchMailDetailed'; accountId: string; ftsQuery: string; limit: number }
  | { type: 'runSearchBodyIndexChunk' };

/** A payload as the worker receives it, correlated back to its pending promise. */
export type DatabaseWorkerRequest = DatabaseWorkerPayload & { id: number };

export type DatabaseWorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: { name: string; message: string; stack?: string } };
