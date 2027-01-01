/// <reference types="vite/client" />
import type { ScheduledSendEntry, ScheduledSendTarget } from '../../shared/scheduledSend';
import type { SearchExcerpt, ShelfFileKey, ShelfPage, ShelfRequest } from '../../shared/attachmentShelf';
import type { ProductivityRecord } from '../../shared/productivity';
import type { AgentDraftReadyEvent, AgentDraftResult, AIStreamEvent, ModelStatus, ThreadSummaryResult } from '../../shared/agentPrompts';
import {
  Account,
  AgentPlanItem,
  AgentPlanValidationResult,
  AttachmentMetadata,
  AttachmentOpenBlocked,
  AttachmentOpenResult,
  AttachmentSaveCancelled,
  AttachmentSaveResult,
  CalendarAttendeeResponse,
  CalendarEvent,
  CalendarEventCreateInput,
  CalendarEventDeleteOptions,
  CalendarEventUpdateInput,
  CalendarListEntry,
  CalendarFreeBusyRequest,
  CalendarFreeBusyResult,
  CalendarInvite,
  CleanupSenderExclusion,
  ContactCard,
  ContactGroup,
  Draft,
  EmailAddressSuggestion,
  GmailSignatureSyncResult,
  GoogleAuthIssue,
  GoogleAuthStateChange,
  GoogleIntegrationStatus,
  MailActionLog,
  MailLabelDefinition,
  MailMessage,
  MailboxSearchSource,
  MailboxDelta,
  MailboxSyncHealthEvent,
  MailboxBackfillProgressEvent,
  MailThread,
  ThreadDecisionRecord,
  SenderRuleHandledItem,
  SenderRuleStats,
  SenderRulesChangedEvent,
  OnboardAccountResult,
  OperatorHomeStateSnapshot,
  ReplyPipelineCandidate,
  ReplyPipelineDraftResult,
  ReplyPipelineState,
  SyncState,
  AIConversation,
  AIChatMessage,
  AIEmbeddingSettings,
  DailyBriefing,
  DailyBriefingBuildOptions,
  EmbeddingIndexReindexOptions,
  EmbeddingIndexStatus,
  FollowUpRadarListOptions,
  FollowUpRadarResult,
  AIProviderPreference,
  AIProviderDescriptor,
  MCPServerConfig,
  SemanticSearchOutcome,
  SenderCleanupStat,
  ThreadAgentInsights,
  ThreadReaderPayload
} from '../../shared/types';
import { AIRequest } from '../../main/ai';
import type { AutoUpdateStatus } from '../../shared/autoUpdate';
import type { SystemLogEntry, SystemLogPage, SystemLogQuery, SystemLogStats } from '../../shared/systemLogs';
import type { MailboxExportProgress, MailboxExportResult, MailboxExportScope } from '../../shared/mboxExport';
import type { BackupRunResult, RestoreStageResult } from '../../shared/backupPlan';

export interface IElectronAPI {
  listProductivity: (accountIds: string[]) => Promise<ProductivityRecord[]>;
  saveProductivity: (record: ProductivityRecord) => Promise<ProductivityRecord>;
  deleteProductivity: (accountId: string, id: string, revision: number) => Promise<void>;
  // Accounts
  listAccounts: () => Promise<Account[]>;
  getAccount: (id: string) => Promise<Account | null>;
  saveAccount: (account: Account) => Promise<void>;
  deleteAccount: (id: string, options?: { purgeCache?: boolean }) => Promise<void>;

  // Threads
  listThreads: (accountId: string) => Promise<MailThread[]>;
  listThreadsForAccounts: (accountIds: string[]) => Promise<MailThread[]>;
  countInboxThreads: (accountIds: string[]) => Promise<Record<string, number>>;
  listThreadDecisions: (accountId: string) => Promise<ThreadDecisionRecord[]>;
  saveThreadDecision: (row: ThreadDecisionRecord) => Promise<ThreadDecisionRecord>;
  deleteThreadDecision: (accountId: string, threadId: string) => Promise<void>;
  listSenderRuleStats: (accountId: string) => Promise<SenderRuleStats[]>;
  dismissSenderRuleOffer: (accountId: string, senderEmail: string) => Promise<void>;
  listSenderRuleHandled: (accountId: string) => Promise<SenderRuleHandledItem[]>;
  markSenderRuleHandledReviewed: (accountId: string) => Promise<number>;
  saveThreads: (threads: MailThread[]) => Promise<void>;
  deleteThread: (accountId: string, threadId: string) => Promise<void>;

  // Messages
  listMessagesForThread: (accountId: string, threadId: string) => Promise<MailMessage[]>;
  getThreadReaderPayload: (accountId: string, threadId: string) => Promise<ThreadReaderPayload>;
  saveMessages: (messages: MailMessage[], options?: { notifyOfNew?: boolean }) => Promise<void>;
  listEmailSuggestions: (accountId?: string, limit?: number) => Promise<EmailAddressSuggestion[]>;
  getGoogleIntegrationStatus: (accountId: string) => Promise<GoogleIntegrationStatus>;
  listLabels: (accountId: string) => Promise<MailLabelDefinition[]>;
  listContacts: (accountId: string, query?: string) => Promise<ContactCard[]>;
  updateContactLocal: (accountId: string, contactId: string, patch: Partial<ContactCard>) => Promise<void>;
  listContactGroups: (accountId: string) => Promise<ContactGroup[]>;
  saveContactGroup: (group: ContactGroup) => Promise<void>;
  deleteContactGroup: (accountId: string, groupId: string) => Promise<void>;
  listCalendarEvents: (accountId: string, startAt: string, endAt: string) => Promise<CalendarEvent[]>;
  listCalendars: (accountId: string) => Promise<CalendarListEntry[]>;

  // Drafts
  listDrafts: (accountId: string) => Promise<Draft[]>;
  getDraft: (id: string) => Promise<Draft | null>;
  saveDraft: (draft: Draft, mode?: 'editScheduled') => Promise<void>;
  deleteDraft: (id: string) => Promise<void>;

  // Reminders
  getReminder: (accountId: string, threadId: string) => Promise<string | null>;
  saveReminder: (accountId: string, threadId: string, reminderAt: string, proposalItem?: AgentPlanItem) => Promise<void>;
  deleteReminder: (accountId: string, threadId: string) => Promise<void>;

  // Sync State
  getSyncState: (accountId: string) => Promise<SyncState | null>;
  saveSyncState: (state: SyncState) => Promise<void>;

  // Action Log
  listScheduledSends: (accountId: string) => Promise<ScheduledSendEntry[]>;
  cancelScheduledSend: (target: ScheduledSendTarget) => Promise<boolean>;
  listActionLog: (accountId: string) => Promise<MailActionLog[]>;
  saveActionLog: (log: MailActionLog) => Promise<void>;

  // Cleanup exclusions
  listCleanupExclusions: (accountIds: string[]) => Promise<CleanupSenderExclusion[]>;
  saveCleanupExclusion: (exclusion: CleanupSenderExclusion) => Promise<CleanupSenderExclusion>;
  deleteCleanupExclusion: (accountId: string, senderEmail: string) => Promise<void>;

  // Operator Home state
  getOperatorHomeState: (scopeId: string) => Promise<OperatorHomeStateSnapshot | null>;
  saveOperatorHomeState: (snapshot: OperatorHomeStateSnapshot) => Promise<void>;
  finalizeOperatorHomeAutoRefreshWindow: (scopeId: string, windowKey: string, briefing: DailyBriefing) => Promise<boolean>;

  // AI Conversations
  listConversations: (accountId: string) => Promise<AIConversation[]>;
  getConversationMessages: (id: string) => Promise<AIChatMessage[]>;
  saveConversation: (conv: AIConversation, messages: AIChatMessage[]) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;

  // Search FTS
  searchExcerpts: (request: ShelfRequest) => Promise<SearchExcerpt[]>;
  listShelfFiles: (request: ShelfRequest) => Promise<ShelfPage>;
  readShelfFile: (key: ShelfFileKey) => Promise<AttachmentMetadata | null>;
  searchFTS: (accountId: string, query: string) => Promise<{ threadId: string; messageId: string }[]>;

  // OAuth onboarding
  onboardAccount: (emailHint?: string) => Promise<OnboardAccountResult>;
  verifyTokenExists: (email: string) => Promise<boolean>;
  listGoogleAuthIssues: () => Promise<GoogleAuthIssue[]>;
  reauthorizeAccount: (email: string) => Promise<Account>;
  disconnectAccount: (email: string, options?: { purgeCache?: boolean; revokeToken?: boolean }) => Promise<{ revokeStatus: 'skipped' | 'missing' | 'revoked' | 'failed' }>;
  authorizeGoogleIntegration: (email: string, integration: 'calendar' | 'contacts') => Promise<GoogleIntegrationStatus>;

  // Follow-up Radar
  listFollowUpRadarItems: (accountId: string, options?: FollowUpRadarListOptions) => Promise<FollowUpRadarResult>;
  dismissFollowUpRadarItem: (accountId: string, threadId: string, sentMessageId: string) => Promise<void>;
  snoozeFollowUpRadarItem: (accountId: string, threadId: string, sentMessageId: string, snoozedUntil: string) => Promise<void>;

  // Reply Pipeline
  reconcileReplyPipeline: (candidates: ReplyPipelineCandidate[]) => Promise<ReplyPipelineState[]>;
  listReplyPipeline: (accountIds: string[]) => Promise<ReplyPipelineState[]>;
  prepareReplyPipelineDraft: (accountId: string, threadId: string) => Promise<ReplyPipelineDraftResult>;
  snoozeReplyPipelineItem: (accountId: string, threadId: string, snoozedUntil: string) => Promise<ReplyPipelineState>;
  suppressReplyPipelineItem: (accountId: string, threadId: string) => Promise<ReplyPipelineState>;
  resolveReplyPipelineItem: (accountId: string, threadId: string) => Promise<ReplyPipelineState>;

  // Gmail sync & mutations
  syncMailboxNow: (accountIds: string[]) => Promise<MailboxDelta[]>;
  syncInbox: (email: string) => Promise<{ threads: MailThread[]; messages: MailMessage[]; historyId: string }>;
  syncSent: (email: string) => Promise<{ threads: MailThread[]; messages: MailMessage[]; historyId: string }>;
  syncIncremental: (email: string, startHistoryId: string) => Promise<{ updatedThreadIds: string[]; deletedThreadIds: string[]; historyId: string }>;
  syncBackfillPage: (email: string, pageToken?: string) => Promise<{ threads: MailThread[]; messages: MailMessage[]; nextPageToken?: string }>;
  runBackfillPage: (email: string) => Promise<{ threadsIndexed: number; pageThreadsIndexed: number; completed: boolean; busy: boolean }>;
  syncGmailSignature: (email: string) => Promise<GmailSignatureSyncResult>;
  syncLabels: (email: string) => Promise<MailLabelDefinition[]>;
  createLabel: (email: string, name: string) => Promise<MailLabelDefinition>;
  updateLabel: (email: string, labelId: string, patch: Partial<MailLabelDefinition>) => Promise<MailLabelDefinition>;
  deleteLabel: (email: string, labelId: string) => Promise<void>;
  fetchThreadDetail: (email: string, threadId: string) => Promise<MailMessage[]>;
  fetchRawMessage: (email: string, messageId: string) => Promise<string>;
  modifyLabels: (email: string, threadId: string, addLabelIds: string[], removeLabelIds: string[], actionId?: string, actionKind?: MailActionLog['kind'], payloadJson?: string) => Promise<{ offline: boolean }>;
  sendDraft: (email: string, draft: any, actionId?: string) => Promise<{ offline: boolean; threadId?: string }>;
  fetchAttachmentData: (email: string, messageId: string, attachmentId: string) => Promise<string>;
  downloadAttachment: (
    email: string,
    messageId: string,
    attachmentId: string,
    filename: string,
    options?: { saveAs?: boolean; base64Data?: string | null },
  ) => Promise<AttachmentSaveResult | AttachmentSaveCancelled>;
  openAttachment: (
    email: string,
    messageId: string,
    attachmentId: string,
    filename: string,
    mimeType: string,
    options?: { base64Data?: string | null },
  ) => Promise<AttachmentOpenResult | AttachmentOpenBlocked>;
  chooseAttachmentDownloadFolder: () => Promise<string | null>;
  getSystemDownloadsPath: () => Promise<string>;
  revealInFolder: (filePath: string) => Promise<void>;
  uploadAttachment: () => Promise<AttachmentMetadata | null>;
  uploadAttachments: () => Promise<AttachmentMetadata[]>;
  syncContacts: (email: string) => Promise<{ contacts: ContactCard[]; groups: ContactGroup[] }>;
  syncCalendarEvents: (email: string, startAt: string, endAt: string) => Promise<CalendarEvent[]>;
  syncCalendarLists: (email: string) => Promise<CalendarListEntry[]>;
  searchCalendarEvents: (accountIds: string[], query: string, limit?: number) => Promise<CalendarEvent[]>;
  pickCalendarIcsFile: () => Promise<{ filename: string; text: string } | null>;
  exportCalendarEventIcs: (event: CalendarEvent) => Promise<string | null>;
  queryCalendarFreeBusy: (email: string, input: CalendarFreeBusyRequest) => Promise<CalendarFreeBusyResult>;
  respondToCalendarInvite: (email: string, invite: CalendarInvite, responseStatus: CalendarAttendeeResponse, actionId?: string) => Promise<CalendarEvent>;
  respondToCalendarEvent: (email: string, calendarId: string, eventId: string, responseStatus: CalendarAttendeeResponse, actionId?: string) => Promise<CalendarEvent>;
  addCalendarEvent: (email: string, invite: CalendarInvite, actionId?: string) => Promise<CalendarEvent>;
  importCalendarInvite: (email: string, invite: CalendarInvite, calendarId: string) => Promise<CalendarEvent>;
  createGoogleMeetDraftEvent: (email: string, input: { summary: string; attendees: string[]; durationMinutes: number }) => Promise<CalendarEvent>;
  createCalendarEvent: (email: string, input: CalendarEventCreateInput, actionId?: string) => Promise<CalendarEvent>;
  updateCalendarEvent: (email: string, input: CalendarEventUpdateInput, actionId?: string) => Promise<CalendarEvent>;
  deleteCalendarEvent: (email: string, calendarId: string, eventId: string, actionId?: string, options?: CalendarEventDeleteOptions) => Promise<void>;

  // AI
  getAIProviderDescriptor: (preference: AIProviderPreference, overrideModel?: string) => Promise<AIProviderDescriptor>;
  completeAI: (request: AIRequest, preference: AIProviderPreference, overrideModel?: string) => Promise<{ text: string; sources?: MailboxSearchSource[]; proposedActions?: AgentPlanItem[]; proposalWarnings?: string[] }>;
  validateAgentActionProposal: (item: AgentPlanItem) => Promise<AgentPlanValidationResult>;
  getThreadAgentInsights: (accountId: string, threadId: string) => Promise<ThreadAgentInsights>;
  buildDailyBriefing: (accountId: string, options?: DailyBriefingBuildOptions) => Promise<DailyBriefing>;
  dismissAgentDraftSuggestion: (id: string) => Promise<void>;
  markAgentDraftSuggestionApplied: (id: string) => Promise<void>;
  testEmbeddingConfig: (settings: AIEmbeddingSettings) => Promise<{ model: string; dimensions: number; provider: AIEmbeddingSettings['provider'] }>;
  getEmbeddingIndexStatus: (accountId: string) => Promise<EmbeddingIndexStatus>;
  startEmbeddingReindex: (accountId: string, options?: EmbeddingIndexReindexOptions) => Promise<EmbeddingIndexStatus>;
  cancelEmbeddingReindex: (accountId: string) => Promise<EmbeddingIndexStatus>;
  deleteEmbeddingIndex: (accountId: string, model: string) => Promise<{ deleted: number; status: EmbeddingIndexStatus }>;
  deleteOtherEmbeddingIndexes: (accountId: string) => Promise<{ deleted: number; status: EmbeddingIndexStatus }>;
  searchSemantic: (accountId: string, query: string, limit?: number) => Promise<SemanticSearchOutcome>;
  /** `options.archive` defaults to true (agent-approved path); the confirmation sheet passes false and archives separately. */
  unsubscribeThread: (email: string, threadId: string, actionId?: string, sourceMessageId?: string, options?: { archive?: boolean }) => Promise<{ method: string; archived: boolean; senderEmail?: string | null }>;
  listCleanupSenderStats: (accountId: string) => Promise<SenderCleanupStat[]>;
  listRecentSenderMessages: (accountId: string, senderEmail: string, limit?: number) => Promise<MailMessage[]>;
  loadAIConfig: () => Promise<Record<string, string>>;
  saveAIConfig: (config: Record<string, string>) => Promise<void>;
  listProviderModels: (provider: string, apiKey: string, baseUrl?: string) => Promise<string[]>;
  verifyMCPServer: (config: MCPServerConfig) => Promise<{ success: boolean; toolsCount?: number; error?: string }>;
  setMenuCommandState: (state: { canCreateDraft?: boolean; canUndo?: boolean }) => Promise<void>;
  undoFocusedInput: () => Promise<void>;
  getAutoUpdateStatus: () => Promise<AutoUpdateStatus>;
  checkForAppUpdates: () => Promise<AutoUpdateStatus>;
  installDownloadedAppUpdate: () => Promise<AutoUpdateStatus>;

  // Data ownership: backup, restore, and .mbox export
  createBackup: () => Promise<BackupRunResult>;
  stageRestoreFromBackup: () => Promise<RestoreStageResult>;
  exportMailboxMbox: (accountId: string, scope: MailboxExportScope) => Promise<MailboxExportResult>;
  cancelMailboxExport: (accountId: string) => Promise<boolean>;
  onMailboxExportProgress: (callback: (progress: MailboxExportProgress) => void) => () => void;

  // Settings
  getSetting: (key: string) => Promise<string | null>;
  setSetting: (key: string, value: string) => Promise<void>;

  // Local application logs
  listSystemLogs: (query?: SystemLogQuery) => Promise<SystemLogPage>;
  getSystemLogStats: () => Promise<SystemLogStats>;
  clearSystemLogs: () => Promise<number>;
  onSystemLogEntry: (callback: (entry: SystemLogEntry) => void) => () => void;

  // Native Find in Page
  findInPage: (text: string, options?: any) => Promise<number>;
  stopFindInPage: (action: 'clearSelection' | 'keepSelection' | 'activateSelection') => Promise<void>;
  onFoundInPageResult: (callback: (result: any) => void) => () => void;
  onOpenThread: (callback: (data: { accountId: string; threadId: string }) => void) => () => void;
  onCalendarChanged: (callback: (data: { accountId: string }) => void) => () => void;
  onOpenCalendar: (callback: (data: { accountId: string; eventId?: string }) => void) => () => void;
  onRemindersDue: (callback: (data: { accountId: string; threadId: string }[]) => void) => () => void;
  onReplyPipelineUpdated: (callback: (data: { accountId: string; threadId: string }) => void) => () => void;
  onMailboxDelta: (callback: (delta: MailboxDelta) => void) => () => void;
  onMailboxSyncHealth: (callback: (event: MailboxSyncHealthEvent) => void) => () => void;
  /** Main-process history backfill progress (`api:backfillProgress`). */
  onBackfillProgress: (callback: (event: MailboxBackfillProgressEvent) => void) => () => void;
  /** Whether search is being updated after "Search the text of messages" changed. */
  getSearchIndexStatus: () => Promise<import('../../shared/types').SearchIndexStatus>;
  onSearchIndexStatus: (callback: (status: import('../../shared/types').SearchIndexStatus) => void) => () => void;
  onActionLogChanged: (callback: () => void) => () => void;
  /** Scheduled messages held because their time was missed; each stays listed until it is acknowledged as shown. */
  listHeldScheduledSends: () => Promise<import('../../shared/scheduledSend').HeldScheduledSend[]>;
  acknowledgeHeldScheduledSends: (actionIds: string[]) => Promise<void>;
  onScheduledSendHeld: (callback: () => void) => () => void;
  getLoginItemState: () => Promise<import('../../shared/loginItem').LoginItemState>;
  setLaunchAtLogin: (enabled: boolean) => Promise<import('../../shared/loginItem').LoginItemState>;
  onGoogleAuthStateChanged: (callback: (change: GoogleAuthStateChange) => void) => () => void;
  onAutoUpdateStatus: (callback: (status: AutoUpdateStatus) => void) => () => void;
  getPendingOpenThread: () => Promise<{ accountId: string; threadId: string } | null>;
  onExecuteCommand: (callback: (cmdId: string) => void) => () => void;
  onFlushDrafts: (callback: () => void) => () => void;
  notifyDraftsFlushed: () => void;

  // --- Agent preparation and streaming (design-review/SPEC.md §5) ---------------
  getModelStatus: () => Promise<ModelStatus>;
  retryAgentPrep: () => Promise<ModelStatus>;
  cancelAI: (requestId: string) => Promise<void>;
  requestThreadSummary: (accountId: string, threadId: string, requestId: string) => Promise<ThreadSummaryResult>;
  requestAgentDraft: (accountId: string, threadId: string, requestId: string, purpose?: 'interactive' | 'automation') => Promise<AgentDraftResult>;
  streamAIChat: (requestId: string, request: AIRequest, preference: AIProviderPreference, overrideModel?: string) => Promise<{ text: string; cancelled?: boolean }>;
  onAIStream: (callback: (event: AIStreamEvent) => void) => () => void;
  onModelStatusChanged: (callback: (status: ModelStatus) => void) => () => void;
  onThreadDecisionsChanged: (callback: (event: { accountId: string }) => void) => () => void;
  onSenderRulesChanged: (callback: (event: SenderRulesChangedEvent) => void) => () => void;
  onAgentDraftReady: (callback: (event: AgentDraftReadyEvent) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: IElectronAPI;
  }
}
