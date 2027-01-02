import type { SummarySettings } from './summarySettings';
import type { AppLanguage } from './i18n';
import type { SystemLoggingSettings } from './systemLogs';

export type AccountID = string;
export type ThreadID = string;
export type MessageID = string;
export type DraftID = string;

export interface Account {
  id: AccountID;
  email: string;
  displayName: string;
  colorHex: string;
  createdAt: string;
  avatarUrl?: string;
}

export interface GmailSignatureSyncResult {
  accountId: AccountID;
  sourceEmail: string;
  signatureHtml: string;
  signaturePlain: string;
  importedAt: string;
  found: boolean;
}

export interface OnboardAccountResult {
  account: Account;
  signatureSync?: GmailSignatureSyncResult;
  signatureSyncError?: string;
}

export type GoogleAuthIssueReason =
  | 'missing_credentials'
  | 'credentials_rejected'
  | 'permissions_changed';

export interface GoogleAuthIssue {
  accountId: AccountID;
  reason: GoogleAuthIssueReason;
  detectedAt: string;
}

export interface GoogleAuthStateChange {
  accountId: AccountID;
  issue: GoogleAuthIssue | null;
}

export interface ComposeSignatureSettings {
  signaturePlain: string;
  signatureHtml: string;
  signatureFormat: 'plain' | 'html';
  sourceEmail?: string;
  importedAt?: string;
}

export type MailLabel = 'INBOX' | 'UNREAD' | 'SENT' | 'IMPORTANT' | 'CATEGORY_PRIMARY' | 'CATEGORY_UPDATES' | 'CATEGORY_PROMOTIONS' | string;
/**
 * `later`: threads with a pending reminder; `waiting`: sent conversations still
 * waiting for a reply; `allMail`: every cached thread except Trash and Spam.
 */
export type MailboxView = 'inbox' | 'later' | 'waiting' | 'drafts' | 'sent' | 'allMail' | 'trash' | 'spam' | 'muted';

export interface MailThread {
  id: ThreadID;
  accountId: AccountID;
  subject: string;
  snippet: string;
  lastMessageAt: string;
  senderNames: string[];
  senderEmail: string;
  /** Unique recipients seen in the To header across cached messages in this thread. */
  to?: Recipient[];
  /** Unique recipients seen in the Cc header across cached messages in this thread. */
  cc?: Recipient[];
  labelIds: MailLabel[];
  hasAttachments: boolean;
  isUnread: boolean;
  reminderAt?: string | null;
  /**
   * Header-derived facts the decision engine (`shared/decision.ts`) needs.
   * Computed when the thread is built from its messages; absent on rows cached
   * before the decision engine existed until the signals backfill reaches them.
   */
  signals?: ThreadSignals;
}

/** Inbox section a thread is sorted into. See `shared/decision.ts`. */
export type Decision = 'reply' | 'read' | 'event' | 'later' | 'clear' | 'unsubscribe' | 'people' | 'automated';

export type ThreadDecisionSource = 'rule' | 'model' | 'user';

export interface ThreadDecision {
  decision: Decision;
  /** One short phrase for the list row; '' when there is nothing to say. */
  reason: string;
  source: ThreadDecisionSource;
  /** True: never part of a group action and never subject to a sender rule. */
  protected: boolean;
  /** Suggested time for `later`. */
  laterAt?: string | null;
}

export interface ThreadSignals {
  /** Any message in the thread carries a calendar (text/calendar or .ics) part. */
  hasCalendarInvite: boolean;
  /** The latest invite is METHOD:REQUEST and the account has not answered it (PARTSTAT=NEEDS-ACTION). */
  inviteNeedsAnswer: boolean;
  /**
   * The latest invite's calendar data could be read, so `inviteNeedsAnswer` is
   * a real answer. False when the only calendar part is a Gmail attachment not
   * fetched yet (or undecodable): the invite state is unknown.
   */
  inviteStateKnown?: boolean;
  hasListUnsubscribe: boolean;
  /** RFC 8058: List-Unsubscribe-Post: List-Unsubscribe=One-Click with an https List-Unsubscribe URI. */
  hasOneClickUnsubscribe: boolean;
  listId: string | null;
  /** Precedence: bulk / junk. `Precedence: list` (discussion lists) does not count. */
  isBulk: boolean;
  /** Auto-Submitted present and not `no` (RFC 3834). */
  isAutoSubmitted: boolean;
  /** The last message in the thread was sent by the account itself. */
  fromUser: boolean;
  /** Gmail id of the last message; used to expire cached decisions in `thread_decisions`. */
  lastMessageId: string | null;
}

/** A row of the `thread_decisions` cache (model output or a user correction). */
export interface ThreadDecisionRecord {
  accountId: AccountID;
  threadId: ThreadID;
  /** The thread's last message when the decision was made; a different id means the record is stale. */
  lastMessageId: string | null;
  decision: Decision;
  reason: string;
  source: ThreadDecisionSource;
  laterAt: string | null;
  /** Model identifier for `source: 'model'`; null otherwise. */
  model: string | null;
  createdAt: string;
}

export interface Recipient {
  name: string;
  email: string;
}

export interface MailHeader {
  name: string;
  value: string;
}

export type EmailAddressSuggestionKind = 'address' | 'contact' | 'group';

export interface EmailAddressSuggestion extends Recipient {
  sourceCount: number;
  lastMessageAt?: string | null;
  kind?: EmailAddressSuggestionKind;
  groupId?: string;
  members?: Recipient[];
  subtitle?: string;
}

export type MailLabelType = 'system' | 'user';

export interface MailLabelDefinition {
  id: string;
  accountId: AccountID;
  name: string;
  type: MailLabelType;
  colorHex?: string | null;
  textColorHex?: string | null;
  messageListVisibility?: 'show' | 'hide' | null;
  labelListVisibility?: 'labelShow' | 'labelShowIfUnread' | 'labelHide' | null;
}

export interface GoogleIntegrationStatus {
  accountId: AccountID;
  gmailEnabled: boolean;
  calendarEnabled: boolean;
  contactsEnabled: boolean;
  updatedAt: string;
}

export interface ContactCard {
  id: string;
  accountId: AccountID;
  resourceName?: string | null;
  etag?: string | null;
  displayName: string;
  email: string;
  photoUrl?: string | null;
  phoneNumbers: string[];
  organizations: string[];
  notes?: string | null;
  groupIds: string[];
  updatedAt: string;
}

export interface ContactGroup {
  id: string;
  accountId: AccountID;
  name: string;
  memberCount: number;
  updatedAt: string;
}

export type CalendarAttendeeResponse = 'needsAction' | 'accepted' | 'declined' | 'tentative';

export interface CalendarAttendee {
  email: string;
  displayName?: string | null;
  responseStatus?: CalendarAttendeeResponse | null;
  optional?: boolean | null;
}

export type WorkspaceView = 'today' | 'mail' | 'calendar';

export type CalendarWorkspaceView = 'day' | 'week' | 'month' | 'agenda' | 'quarter' | 'year';

export type CalendarAccessRole = 'none' | 'freeBusyReader' | 'reader' | 'writer' | 'owner';

export interface CalendarListEntry {
  id: string;
  accountId: AccountID;
  summary: string;
  description?: string | null;
  primary: boolean;
  selected: boolean;
  accessRole: CalendarAccessRole;
  backgroundColor: string;
  foregroundColor: string;
  timeZone?: string | null;
  deleted?: boolean;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  accountId: AccountID;
  calendarId: string;
  iCalUID?: string | null;
  summary: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt: string;
  isAllDay: boolean;
  startDate?: string | null;
  endDate?: string | null;
  timeZone?: string | null;
  status?: string | null;
  etag?: string | null;
  htmlLink?: string | null;
  conferenceUrl?: string | null;
  organizerEmail?: string | null;
  creatorEmail?: string | null;
  recurringEventId?: string | null;
  originalStartAt?: string | null;
  recurrenceRules?: string[];
  transparency?: 'opaque' | 'transparent' | null;
  visibility?: 'default' | 'public' | 'private' | 'confidential' | null;
  colorId?: string | null;
  selfResponseStatus?: CalendarAttendeeResponse | null;
  reminders?: { useDefault: boolean; overrides: Array<{ method: 'email' | 'popup'; minutes: number }> } | null;
  attendees: CalendarAttendee[];
  sourceMessageId?: MessageID | null;
  sourceThreadId?: ThreadID | null;
  updatedAt: string;
}

export interface CalendarLocalTask {
  kind: 'task';
  id: string;
  accountId: AccountID;
  threadId: ThreadID;
  title: string;
  dueAt: string;
  priority: number;
  source: 'threadReminder' | 'replyPipeline';
  status: 'pending' | 'completed';
}

export type CalendarItem = ({ kind: 'event'; event: CalendarEvent } | CalendarLocalTask);

export type CalendarEventRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type CalendarMutationScope = 'single' | 'series' | 'following';

export interface CalendarEventCreateInput {
  calendarId?: string | null;
  summary: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt: string;
  attendees?: string[];
  conferenceProvider?: 'none' | 'googleMeet';
  recurrence?: CalendarEventRecurrence;
  timeZone?: string | null;
  isAllDay?: boolean;
  startDate?: string | null;
  endDate?: string | null;
  sendUpdates?: 'all' | 'externalOnly' | 'none';
  transparency?: 'opaque' | 'transparent';
  visibility?: 'default' | 'public' | 'private' | 'confidential';
  colorId?: string | null;
  reminders?: { useDefault: boolean; overrides?: Array<{ method: 'email' | 'popup'; minutes: number }> };
  recurrenceRules?: string[];
  sourceMessageId?: MessageID | null;
  sourceThreadId?: ThreadID | null;
}

export interface CalendarEventUpdateInput extends CalendarEventCreateInput {
  eventId: string;
  calendarId?: string | null;
  originalCalendarId?: string | null;
  recurringEventId?: string | null;
  originalStartAt?: string | null;
  mutationScope?: CalendarMutationScope;
  etag?: string | null;
}

export interface CalendarEventDeleteOptions {
  localUpdatedAt?: string;
  etag?: string | null;
  recurringEventId?: string | null;
  originalStartAt?: string | null;
  mutationScope?: CalendarMutationScope;
  sendUpdates?: 'all' | 'externalOnly' | 'none';
  isAllDay?: boolean;
}

export interface CalendarBusyInterval {
  calendarId: string;
  startAt: string;
  endAt: string;
}

export interface CalendarFreeBusyRequest {
  timeMin: string;
  timeMax: string;
  attendees: string[];
  calendarIds?: string[];
  timeZone?: string | null;
}

export interface CalendarFreeBusyCalendar {
  id: string;
  busy: CalendarBusyInterval[];
  errors?: Array<{ reason?: string; domain?: string }>;
}

export interface CalendarFreeBusyResult {
  calendars: CalendarFreeBusyCalendar[];
  busy: CalendarBusyInterval[];
}

export interface CalendarInvite {
  uid: string;
  method?: string | null;
  summary: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt: string;
  isAllDay: boolean;
  startDate?: string | null;
  endDate?: string | null;
  timeZone?: string | null;
  organizerEmail?: string | null;
  attendees: CalendarAttendee[];
  recurrenceRules?: string[];
  sequence?: number | null;
}

export interface AttachmentMetadata {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  base64Data?: string;
  /** Gmail attachment part id, used to lazily fetch bytes for save/open/preview. */
  attachmentId?: string | null;
  /** MIME part id (e.g. "1.2") for inline resolution. */
  partId?: string | null;
  /** Content-ID header value (without angle brackets) for cid: inline images. */
  contentId?: string | null;
  /** True when the part is referenced inline in the HTML body (Content-Disposition: inline). */
  isInline?: boolean;
}

export interface MailMessage {
  id: MessageID;
  threadId: ThreadID;
  accountId: AccountID;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  receivedAt: string;
  labelIds: MailLabel[];
  hasAttachments: boolean;
  isUnread: boolean;
  to: Recipient[];
  cc: Recipient[];
  bcc: Recipient[];
  bodyHtml?: string | null;
  bodyPlain?: string | null;
  attachments: AttachmentMetadata[];
  headers?: MailHeader[];
  rfcMessageId?: string | null;
  rfcReferences?: string | null;
  rfcInReplyTo?: string | null;
}

export interface Draft {
  id: DraftID;
  accountId: AccountID;
  threadId?: ThreadID | null;
  to: Recipient[];
  cc: Recipient[];
  bcc: Recipient[];
  subject: string;
  bodyPlain: string;
  bodyHtml?: string | null;
  attachments: AttachmentMetadata[];
  replyMessageId?: string | null;
  replyReferences?: string | null;
  rfcMessageId?: string | null;
  sendAt?: string | null;
  updatedAt: string;
}

export interface SyncState {
  accountId: AccountID;
  historyId?: string | null;
  lastFullSyncAt?: string | null;
  historyBackfillPageToken?: string | null;
  lastHistoryBackfillAt?: string | null;
  historyBackfillCompletedAt?: string | null;
  historyBackfillPagesSynced: number;
  historyBackfillThreadsSynced: number;
}

export type ActionKind =
  | 'markDone'
  | 'restoreInbox'
  | 'markRead'
  | 'markUnread'
  | 'moveToTrash'
  | 'restoreFromTrash'
  | 'reportSpam'
  | 'restoreFromSpam'
  | 'muteThread'
  | 'unmuteThread'
  | 'applyLabel'
  | 'removeLabel'
  | 'moveToLabel'
  | 'autoMarkRead'
  | 'send'
  | 'sendDraft'
  | 'setReminder'
  | 'clearReminder'
  | 'calendarRSVP'
  | 'unsubscribeSender'
  | 'addCalendarEvent'
  | 'createCalendarEvent'
  | 'updateCalendarEvent'
  | 'deleteCalendarEvent'
  | 'applyAIDraftPreview'
  | 'insertSnippet'
  | 'forwardThread'
  | 'autoReply'
  | 'ruleShadowMatch';
export type ActionStatus = 'queued' | 'running' | 'completed' | 'failed' | 'pending_sync';

/** Human presentation for an action-log kind. `icon` is a lucide-react icon name
 *  (the renderer maps it to a component); keep this module free of React imports. */
export interface ActionKindMeta {
  title: string;
  icon: string;
}

export const ACTION_KIND_META: Record<ActionKind, ActionKindMeta> = {
  markDone: { title: 'Archived', icon: 'CheckCircle' },
  restoreInbox: { title: 'Moved to Inbox', icon: 'Inbox' },
  markRead: { title: 'Marked read', icon: 'MailOpen' },
  markUnread: { title: 'Marked unread', icon: 'Mail' },
  moveToTrash: { title: 'Moved to Trash', icon: 'Trash2' },
  restoreFromTrash: { title: 'Restored from Trash', icon: 'ArchiveRestore' },
  reportSpam: { title: 'Moved to Spam', icon: 'OctagonAlert' },
  restoreFromSpam: { title: 'Moved to Inbox', icon: 'Inbox' },
  muteThread: { title: 'Ignored thread', icon: 'BellOff' },
  unmuteThread: { title: 'Unmuted thread', icon: 'Bell' },
  applyLabel: { title: 'Label applied', icon: 'Tag' },
  removeLabel: { title: 'Label removed', icon: 'Tag' },
  moveToLabel: { title: 'Moved to label', icon: 'FolderInput' },
  autoMarkRead: { title: 'Snoozed', icon: 'Clock' },
  send: { title: 'Sent message', icon: 'Send' },
  sendDraft: { title: 'Sent message', icon: 'Send' },
  setReminder: { title: 'Reminder set', icon: 'Clock' },
  clearReminder: { title: 'Reminder cleared', icon: 'BellOff' },
  calendarRSVP: { title: 'RSVP sent', icon: 'CalendarCheck' },
  unsubscribeSender: { title: 'Unsubscribed', icon: 'MailMinus' },
  addCalendarEvent: { title: 'Calendar event added', icon: 'CalendarPlus' },
  createCalendarEvent: { title: 'Calendar event created', icon: 'CalendarPlus' },
  updateCalendarEvent: { title: 'Calendar event updated', icon: 'CalendarCheck' },
  deleteCalendarEvent: { title: 'Calendar event deleted', icon: 'Trash2' },
  applyAIDraftPreview: { title: 'Applied AI draft', icon: 'Sparkles' },
  insertSnippet: { title: 'Inserted snippet', icon: 'Braces' },
  forwardThread: { title: 'Forwarded thread', icon: 'Forward' },
  autoReply: { title: 'Auto replied', icon: 'Reply' },
  ruleShadowMatch: { title: 'Rule shadow match', icon: 'FlaskConical' },
};

export interface MailActionLog {
  id: string;
  accountId: AccountID;
  threadId?: ThreadID | null;
  draftId?: DraftID | null;
  kind: ActionKind;
  status: ActionStatus;
  createdAt: string;
  scheduledAt?: string | null;
  completedAt?: string | null;
  failureMessage?: string | null;
  payloadJson?: string | null;
}

export interface MailActionExecutionResult {
  retryable?: boolean;
  accepted: boolean;
  offline: boolean;
  actionId?: string;
  errorMessage?: string;
}

export type AIProviderPreference = 'automatic' | 'openAI' | 'anthropic' | 'gemini' | 'openRouter' | 'deepSeek' | 'openAICompatible' | 'disabled';

export const AI_SECRET_STORED_PLACEHOLDER = '__DUMKA_SECRET_STORED__';
export const AI_SECRET_KEYS = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'DEEPSEEK_API_KEY',
  'OPENAI_COMPATIBLE_API_KEY',
  'MISTRAL_API_KEY',
  'COHERE_API_KEY',
  'VOYAGE_API_KEY',
  'DASHSCOPE_API_KEY'
] as const;

export type AISecretKey = typeof AI_SECRET_KEYS[number];

export interface AIProviderDescriptor {
  preference: AIProviderPreference;
  displayName: string;
  model: string;
  transport: string;
  status: string;
  capabilities: {
    canTriage: boolean;
    canSummarize: boolean;
    canDraft: boolean;
    latency?: string;
    context?: string;
    privacy?: string;
    responseMode?: string;
    bestFor?: string[];
    note?: string;
  };
}

export type AIAction = 'queue' | 'summarize' | 'draftReply' | 'rewrite' | 'translate';

export interface AIActionMeta {
  id: AIAction;
  label: string;
  icon: string; // lucide-react icon name
  requiresThread: boolean;
}

export const AI_ACTIONS: AIActionMeta[] = [
  { id: 'queue', label: 'Review Queue', icon: 'ListChecks', requiresThread: false },
  { id: 'summarize', label: 'Summarize', icon: 'Text', requiresThread: true },
  { id: 'draftReply', label: 'Draft Reply', icon: 'PenLine', requiresThread: true },
  { id: 'rewrite', label: 'Rewrite', icon: 'Wand2', requiresThread: true },
  { id: 'translate', label: 'Translate', icon: 'Languages', requiresThread: true },
];

export type AIChatRole = 'user' | 'assistant' | 'system';

export interface AIChatMessage {
  id: string;
  role: AIChatRole;
  text: string;
  sources?: MailboxSearchSource[];
}

export type MailboxSearchSourceKind = 'fts' | 'semantic' | 'hybrid';

export interface MailboxSearchSource {
  accountId: AccountID;
  threadId: ThreadID;
  messageId?: MessageID | null;
  subject: string;
  sender: string;
  senderEmail?: string | null;
  receivedAt?: string | null;
  lastMessageAt?: string | null;
  snippet: string;
  sourceKind: MailboxSearchSourceKind;
  whyMatched?: string | null;
  score?: number;
}

export interface MailboxSearchToolResult {
  query: string;
  accountId?: AccountID | null;
  privacyNote: string;
  sources: MailboxSearchSource[];
  warnings?: string[];
}

export interface AIConversation {
  id: string;
  title: string;
  accountId?: AccountID | null;
  threadId?: ThreadID | null;
  threadSubject?: string | null;
  /** Every account the chat could draw on. Absent or null: saved before this was recorded. */
  scopeAccountIds?: AccountID[] | null;
  createdAt: string;
  updatedAt: string;
}

export type TriageRecommendation = 'reply' | 'reviewAttachment' | 'readNow' | 'setReminder' | 'markDoneCandidate';

export interface MailTriagePlanItem {
  threadId: ThreadID;
  subject: string;
  sender: string;
  recommendation: TriageRecommendation;
  reason: string;
  priority: number;
  automationRuleIds: string[];
}

export interface AutomationRulePreview {
  rules: {
    id: string;
    title: string;
    criteria: string;
    recommendation: TriageRecommendation;
    matchCount: number;
    priority: number;
  }[];
}

export interface MailTriagePlan {
  accountId: AccountID;
  sourceTitle: string;
  generatedAt: string;
  sourceThreadCount: number;
  items: MailTriagePlanItem[];
  intent: 'mailboxTriage' | 'automationCleanup';
  automationRulePreview?: AutomationRulePreview | null;
  selectedThreadIds?: string[];
}

export type AgentPlanSource = 'triageQueue' | 'dailyBriefing' | 'command' | 'cleanup';
export type AgentPlanActionKind = 'openThread' | 'markRead' | 'archive' | 'draftReply' | 'setReminder' | 'applyLabel' | 'unsubscribe';
export type AgentPlanRiskLevel = 'low' | 'medium' | 'high';
export type AgentPlanApprovalState = 'proposed' | 'approved' | 'applied' | 'rejected' | 'blocked';
export type AgentPlanSelectionPolicy = 'autoSelected' | 'explicitOptIn' | 'manualOnly';

export interface AgentPlanCitation {
  accountId: AccountID;
  threadId: ThreadID;
  messageId?: MessageID | null;
  subject: string;
  sender: string;
  senderEmail?: string | null;
  snippet: string;
  evidence: string;
  receivedAt?: string | null;
}

export interface AgentPlanItem {
  id: string;
  accountId: AccountID;
  threadId: ThreadID;
  subject: string;
  sender: string;
  action: AgentPlanActionKind;
  title: string;
  reason: string;
  citation: AgentPlanCitation;
  riskLevel: AgentPlanRiskLevel;
  confidence: number;
  selectionPolicy: AgentPlanSelectionPolicy;
  approvalState: AgentPlanApprovalState;
  sourceItemId?: string | null;
  provenance?: AgentPlanProvenance | null;
  sourceSnapshot?: AgentPlanSourceSnapshot | null;
  payload?: {
    labelId?: string | null;
    labelName?: string | null;
    reminderAt?: string | null;
    sourceMessageId?: string | null;
    bodyPlain?: string | null;
    category?: string | null;
  };
}

export interface AgentPlanProvenance {
  origin: 'aiAssistant';
  requestId: string;
  proposedAt: string;
}

export interface AgentPlanSourceSnapshot {
  accountId: AccountID;
  threadId: ThreadID;
  citedMessageId: MessageID;
  latestMessageId: MessageID;
  lastMessageAt: string;
}

export type AgentPlanValidationCode =
  | 'ready'
  | 'invalidItem'
  | 'accountMismatch'
  | 'threadMissing'
  | 'sourceMissing'
  | 'staleSource'
  | 'labelMissing'
  | 'alreadyApplied';

export interface AgentPlanValidationResult {
  valid: boolean;
  code: AgentPlanValidationCode;
  message: string;
}

export interface AgentPlanCoverage {
  sourceThreadCount: number;
  proposedActionCount: number;
  aiAssisted: boolean;
  privacyMode: 'localCache' | 'aiAssisted';
  bodyContextIncluded: boolean;
  warnings: string[];
}

export interface AgentPlan {
  id: string;
  title: string;
  source: AgentPlanSource;
  sourceTitle: string;
  generatedAt: string;
  accountId: AccountID;
  items: AgentPlanItem[];
  coverage: AgentPlanCoverage;
}

export interface AgentPlanActionPreview {
  itemId: string;
  action: AgentPlanActionKind;
  isSelected: boolean;
  eligibility: 'ready' | 'requiresReconnect' | 'threadMissing' | 'labelMissing' | 'focusOnly';
  scope: 'gmail' | 'local' | 'focus';
  selectionPolicy: AgentPlanSelectionPolicy;
  riskLevel: AgentPlanRiskLevel;
}

export interface AgentPlanQueueReadiness {
  summary: string;
  level: 'ready' | 'warning';
  executableActionCount: number;
  blockedActionCount: number;
  canApplySelected: boolean;
  applyButtonTitle: string;
}

export type DailyBriefingCategory = 'needsReply' | 'waitingOnMe' | 'fyi' | 'riskOrNoise';

export type DailyBriefingAction = 'openThread' | 'draftReply' | 'setReminder' | 'archive' | 'applyLabel';

export interface DailyBriefingSourceCitation {
  accountId: AccountID;
  threadId: ThreadID;
  messageId: MessageID;
  subject: string;
  sender: string;
  senderEmail: string;
  snippet: string;
  receivedAt: string;
  evidence: string;
}

export interface DailyBriefingItem {
  id: string;
  accountId: AccountID;
  threadId: ThreadID;
  category: DailyBriefingCategory;
  title: string;
  summary: string;
  reason: string;
  priority: number;
  source: DailyBriefingSourceCitation;
  suggestedActions: DailyBriefingAction[];
  semanticScore?: number | null;
  riskLevel?: MailSecurityRiskLevel | null;
  trackerCount: number;
  phishingLinkCount: number;
  isUnread: boolean;
  receivedAt: string;
}

export interface DailyBriefingSettings {
  enabled: boolean;
  lookbackHours: number;
  maxItems: number;
  includeRead: boolean;
  includeFyi: boolean;
  includeRiskAndNoise: boolean;
  useSemanticSearch: boolean;
  defaultReminderHour: number;
}

export interface DailyBriefingBuildOptions extends Partial<DailyBriefingSettings> {
  nowIso?: string;
}

export interface DailyBriefingCoverage {
  accountId: AccountID;
  generatedAt: string;
  lookbackHours: number;
  candidateThreadCount: number;
  includedItemCount: number;
  semanticSearchEnabled: boolean;
  semanticMatches: number;
  bodyContextIncluded: boolean;
  warnings: string[];
}

export interface DailyBriefing {
  id: string;
  accountId: AccountID;
  title: string;
  generatedAt: string;
  items: DailyBriefingItem[];
  coverage: DailyBriefingCoverage;
  settings: DailyBriefingSettings;
}

export interface OperatorHomeStateSnapshot {
  scopeId: AccountID | 'unified';
  agentPlan: AgentPlan | null;
  selectedAgentPlanItemIds: string[];
  dailyBriefing: DailyBriefing | null;
  lastAutoRefreshWindow: string | null;
  updatedAt: string;
}

export interface MailSyncCompletion {
  revision: number;
  accountIds: AccountID[];
  completedAt: string;
}

export interface MailboxDelta {
  accountId: AccountID;
  upserts: MailThread[];
  deletedThreadIds: ThreadID[];
  revision: number;
  completedAt: string;
  /** 'backfill' marks older-mail indexing pages; they are not a "sync completed" signal. */
  source?: 'sync' | 'backfill';
}

/** Whether the search index is being rewritten after "search the text of messages" changed (`api:searchIndexStatus`). */
export interface SearchIndexStatus {
  updating: boolean;
}

/** Main-process history backfill progress for one account (`api:backfillProgress`). */
export interface MailboxBackfillProgressEvent {
  accountId: AccountID;
  threadsIndexed: number;
  completed: boolean;
  /** True while the main-process loop is fetching pages for this account. */
  running: boolean;
  /** Why the loop stopped before completing, when it did. */
  pausedReason?: 'network' | 'reauthorization' | 'error' | null;
}

export interface MailboxSyncHealthEvent {
  accountId: AccountID;
  ok: boolean;
  lastSuccessAt?: string | null;
  lastError?: string | null;
  completedAt: string;
}

export type NavigationActivityPhase =
  | 'idle'
  | 'loadingAccount'
  | 'buildingMailbox'
  | 'loadingThread'
  | 'renderingMessages'
  | 'refreshing';

export interface NavigationActivity {
  phase: NavigationActivityPhase;
  label: string;
  scopeKey: string | null;
  startedAt: number | null;
}

export interface TabCategory {
  id: string;
  displayName: string;
  isSystem: boolean;
  colorHex?: string;
  active: boolean;
  accountId?: string;
}

export type MailTextRuleField = 'from' | 'senderDomain' | 'to' | 'cc' | 'subject';
export type MailCategoryRuleField = MailTextRuleField | 'systemSignal';

export interface CustomClassifierRule {
  id: string;
  field: MailTextRuleField;
  condition: 'contains' | 'equals' | 'startsWith' | 'endsWith';
  value: string;
  /** OR-matched values for multi-address rules. `value` remains the legacy fallback. */
  values?: string[];
  targetCategory: string;
  active: boolean;
  accountId?: string;
}

// === Unified AppSettings Schema ===

export interface ProfileSettings {
  fullName: string;
  role: string;
  company: string;
  timezone: string;
}

export interface GeneralSettings {
  language: AppLanguage;
  startupBehavior: 'today' | 'inbox' | 'lastSelectedAccount' | 'commandPalette';
  defaultSplitInbox: string;
  showBottomShortcutBar: boolean;
  showRightContextPanel: boolean;
  showRecentFiles?: boolean;
  openLinksInBackground: boolean;
  confirmBeforeQuitting: boolean;
  keepDraftsAcrossLaunches: boolean;
  /** Unread mail you would be notified about, as a number on the app icon. Absent in older settings: on. */
  showUnreadBadge?: boolean;
  /**
   * Absolute path for attachment downloads. Empty string means the OS Downloads
   * folder (`app.getPath('downloads')` on the main process).
   */
  attachmentDownloadFolder: string;
}

/** Result of saving an attachment to disk. */
export interface AttachmentSaveResult {
  ok: true;
  filePath: string;
  /** True when the user cancelled a Save dialog (only for explicit Save As). */
  cancelled?: false;
}

export interface AttachmentSaveCancelled {
  ok: false;
  cancelled: true;
}

export interface AttachmentOpenResult {
  ok: true;
  filePath: string;
}

export interface AttachmentOpenBlocked {
  ok: false;
  reason: 'unsafe' | 'missing' | 'open_failed' | 'fetch_failed';
  message: string;
}

export interface MailCategoryRule {
  id: string;
  field: MailCategoryRuleField;
  operation: 'contains' | 'equals' | 'startsWith' | 'endsWith';
  value: string;
  /** OR-matched values for multi-address rules. `value` remains the legacy fallback. */
  values?: string[];
  isNegated: boolean;
  accountId?: string;
}

export interface BuiltInMailCategorySettings {
  id: string;
  title: string;
  isEnabled: boolean;
  matchMode: 'all' | 'any';
  extraRules: MailCategoryRule[];
  colorHex?: string;
}

export interface CustomMailCategorySettings {
  id: string;
  title: string;
  isEnabled: boolean;
  matchMode: 'all' | 'any';
  rules: MailCategoryRule[];
  accountId?: string;
  colorHex?: string;
}

export interface InboxSettings {
  enableSplitInbox: boolean;
  showUnreadFirst: boolean;
  autoMarkReadOnOpen: boolean;
  openNextThreadAfterDone: boolean;
  archiveOnDoneShortcut: boolean;
  enableReminders: boolean;
  enableFollowUps: boolean;
  /** Minimum hours since the last outbound message before a thread becomes a follow-up candidate. */
  followUpThresholdHours: number;
  /**
   * Maximum age (days) of the last outbound message still considered for Follow-up Radar.
   * Older unanswered sent mail is treated as stale archaeology and excluded.
   */
  followUpMaxAgeDays: number;
  followUpMaxItems: number;
  followUpSnoozeHours: number;
  showPurchasesSplit: boolean;
  showLinkedInSplit: boolean;
  showAutomationSplit: boolean;
  collapseReadThreads: boolean;
  /** When enabled, split tabs without threads are hidden; Important always stays visible. */
  hideEmptySplits: boolean;
  categories: {
    builtIn: BuiltInMailCategorySettings[];
    custom: CustomMailCategorySettings[];
  };
}

export type MailRuleActionType = 'archive' | 'applyLabel' | 'moveToLabel' | 'forward' | 'autoReply';
export type MailRuleMode = 'disabled' | 'shadow' | 'active';

export interface MailRuleAction {
  id: string;
  type: MailRuleActionType;
  labelId?: string;
  forwardTo?: string;
  replyBody?: string;
}

export interface MailAutomationRule {
  id: string;
  title: string;
  isEnabled: boolean;
  /** Explicit lifecycle mode. Missing values are normalized from legacy isEnabled. */
  mode?: MailRuleMode;
  accountId?: string;
  matchMode: 'all' | 'any';
  conditions: MailCategoryRule[];
  actions: MailRuleAction[];
}

export interface MailRulesSettings {
  enabled: boolean;
  rules: MailAutomationRule[];
}

export type FollowUpRadarStateStatus = 'dismissed' | 'snoozed';

export interface FollowUpRadarState {
  accountId: AccountID;
  threadId: ThreadID;
  sentMessageId: MessageID;
  status: FollowUpRadarStateStatus;
  snoozedUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpRadarItem {
  id: string;
  accountId: AccountID;
  threadId: ThreadID;
  sentMessageId: MessageID;
  subject: string;
  recipientLine: string;
  lastSentAt: string;
  ageHours: number;
  priority: number;
  reason: string;
  snippet: string;
  thread: MailThread;
  sentMessage: MailMessage;
}

export interface FollowUpRadarResult {
  accountId: AccountID;
  generatedAt: string;
  scannedThreadCount: number;
  candidateCount: number;
  items: FollowUpRadarItem[];
  warnings: string[];
}

export interface FollowUpRadarListOptions {
  /** Minimum age of the last outbound message (hours) before it becomes a candidate. */
  thresholdHours?: number;
  /**
   * Maximum age of the last outbound message (hours) still considered.
   * Candidates older than this are excluded as stale.
   */
  maxAgeHours?: number;
  maxItems?: number;
  sentThreadScanLimit?: number;
  nowIso?: string;
  /** Only sent mail that asks for something. */
  requireAsk?: boolean;
}

export type ReplyPipelineStatus =
  | 'needsReply'
  | 'draftReady'
  | 'waitingOnThem'
  | 'due'
  | 'resolved'
  | 'snoozed'
  | 'suppressed';

export type ReplyPipelineActiveStatus = 'needsReply' | 'draftReady' | 'waitingOnThem' | 'due';
export type ReplyPipelineResumeStatus = Exclude<ReplyPipelineStatus, 'snoozed'>;
export type ReplyPipelineCandidateKind = 'needsReply' | 'due';
export type ReplyPipelineSourceKind = 'inbound' | 'outbound';
export type ReplyPipelineDraftOrigin = 'automation' | 'template';

export interface ReplyPipelineCandidate {
  accountId: AccountID;
  threadId: ThreadID;
  sourceMessageId: MessageID;
  sourceReceivedAt: string;
  sourceKind: ReplyPipelineSourceKind;
  status: ReplyPipelineCandidateKind;
  reason: string;
  priority: number;
}

export interface ReplyPipelineState {
  accountId: AccountID;
  threadId: ThreadID;
  sourceMessageId: MessageID;
  sourceReceivedAt: string;
  sourceKind: ReplyPipelineSourceKind;
  status: ReplyPipelineStatus;
  resumeStatus: ReplyPipelineResumeStatus | null;
  draftId: DraftID | null;
  draftOrigin: ReplyPipelineDraftOrigin | null;
  hasPlaceholders: boolean;
  waitingSince: string | null;
  dueAt: string | null;
  snoozedUntil: string | null;
  reason: string;
  priority: number;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReplyPipelineDraftResult {
  state: ReplyPipelineState;
  draft: Draft;
  placeholders: string[];
}

export interface AutomationRuleCandidate {
  id: string;
  title: string;
  reason: string;
  rule: MailAutomationRule;
  sourceActionCount: number;
  sampleThreadIds: ThreadID[];
}

export interface ComposeSettings {
  defaultSignature: string;
  defaultSignatureHtml: string;
  signatureFormat: 'plain' | 'html';
  signaturesByAccount: Record<AccountID, ComposeSignatureSettings>;
  autoSaveDrafts: boolean;
  spellCheck: boolean;
  smartCompose: boolean;
  alwaysReplyAll: boolean;
  sendUndoDelay: number;
  /**
   * A scheduled message whose time was missed by more than half an hour goes
   * back to Drafts instead of out (`shared/scheduledSend.ts`). Absent in older settings: on.
   */
  holdLateScheduledSends?: boolean;
  defaultFontSize: 'compact' | 'normal' | 'large';
  /** What `⌘↩` does with a reply's thread once it is sent; `⌘⇧↩` does the opposite. */
  afterSend: ComposeAfterSend;
}

export type ComposeAfterSend = 'archive' | 'keep';

export interface CalendarSettings {
  showAgendaInRightPanel: boolean;
  defaultMeetingDurationMinutes: number;
  availabilityLookaheadDays: number;
  availabilityStartTime: string;
  availabilityEndTime: string;
  availabilitySlotStepMinutes: number;
  calendlyUrl: string;
  calComUrl: string;
  defaultConferenceProvider: 'googleMeet' | 'calendly' | 'calCom' | 'none';
  defaultView: CalendarWorkspaceView;
  lastAnchorDate: string;
  lastAccountScope: string;
  weekStartsOn: 0 | 1;
  showWeekends: boolean;
  showWeekNumbers: boolean;
  workingDays: number[];
  hiddenCalendarIds: string[];
  defaultCalendarId: string;
  defaultReminderMinutes: number;
  secondaryTimeZone: string;
  favoriteTimeZones: string[];
  defaultTravelTimeMinutes: number;
  calendarSets: Array<{
    id: string;
    name: string;
    calendarKeys: string[];
    defaultCalendarKey?: string | null;
  }>;
  activeCalendarSetId: string | null;
  eventTemplates: Array<{
    id: string;
    name: string;
    summary: string;
    durationMinutes: number;
    location?: string | null;
    recurrence?: CalendarEventRecurrence;
  }>;
  hideNotificationDetails: boolean;
  mutedNotificationCalendarKeys: string[];
}

export interface ShortcutSettings {
  mode: 'superhuman' | 'gmail' | 'appleMail';
  singleKeyShortcuts: boolean;
  commandPaletteEnabled: boolean;
  vimNavigation: boolean;
  composeShortcutEnabled: boolean;
  reminderShortcutEnabled: boolean;
}

export interface SnippetTemplate {
  id: string;
  title: string;
  trigger: string;
  body: string;
  includeSignature: boolean;
}

export interface SnippetSettings {
  enabled: boolean;
  expandWithTab: boolean;
  includeSignature: boolean;
  defaultSnippetTrigger: string;
  defaultSnippet: string;
  templates: SnippetTemplate[];
}

export interface MailNotificationSettings {
  desktopNotifications: boolean;
  sound: boolean;
  notifyImportantOnly: boolean;
  reminderNotifications: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface AIFallbackSettings {
  isEnabled: boolean;
  orderText: string;
}

export interface AIProviderConfiguration {
  id: string;
  provider: AIProviderPreference;
  displayName: string;
  defaultModel: string;
  modelSelectionMode: 'catalog' | 'custom';
  baseURL: string;
  isEnabled: boolean;
  canRemove: boolean;
}

export interface AIPromptShortcut {
  id: string;
  title: string;
  instruction: string;
  requiresThread: boolean;
}

export type AIEmbeddingProvider =
  | 'openAI'
  | 'gemini'
  | 'ollama'
  | 'mistral'
  | 'cohere'
  | 'voyage'
  | 'dashscope'
  | 'openAICompatible';

export interface AIEmbeddingSettings {
  provider: AIEmbeddingProvider;
  model: string;
  baseURL: string;
  dimensions: number | null;
}

export interface AgentRulesSettings {
  proactiveDraftTrigger: 'directOnly' | 'directOrActionRequest';
  blockBulkAndAutomated: boolean;
  maxDraftSourceWords: number;
}

export interface AISettings {
  summary: SummarySettings;
  sortingEngine: 'completion' | 'openAIDecisions';
  decisionsModel: string;
  decisionsMinConfidence: number;
  provider: AIProviderPreference;
  /** Interactive model override for chat, triage, compose assist. Empty → provider env default. */
  globalDefaultModel: string;
  /** Model for background work (sorting, drafts prepared in advance). Empty → interactive/default. */
  automationModel: string;
  /**
   * Provider for background work. Empty → the provider used for everything else.
   * Lets background sorting run on a cheaper or local model than chat.
   */
  automationProvider: Exclude<AIProviderPreference, 'automatic' | 'disabled'> | '';
  /**
   * App default for "sort new mail with the model in the background"
   * (per account: `accountOverrides[id].backgroundSorting`). Off by default:
   * the model then works only when the user asks.
   */
  backgroundSorting: boolean;
  fallback: AIFallbackSettings;
  providerConfigurations: AIProviderConfiguration[];
  promptShortcuts: AIPromptShortcut[];
  replyTone: 'direct' | 'concise' | 'warm' | 'formal';
  allowMailBodyContext: boolean;
  savePromptHistory: boolean;
  proactiveDraftsEnabled: boolean;
  semanticSearchEnabled: boolean;
  externalToolsEnabled: boolean;
  embeddings: AIEmbeddingSettings;
  agentRules: AgentRulesSettings;
  dailyBriefing: DailyBriefingSettings;
  suggestDrafts: boolean;
  suggestAutoArchive: boolean;
  suggestLabels: boolean;
  translationEnabled: boolean;
  personalizationNotes: string;
  /**
   * A reply draft is given a few short excerpts of the person's own earlier
   * messages, so it is written the way they write (`shared/replyStyle.ts`).
   * Absent in older settings: on.
   */
  replyStyleFromSent?: boolean;
  embeddingsByAccount?: Record<string, AIEmbeddingSettings>;
  semanticSearchEnabledByAccount?: Record<string, boolean>;
}

export interface PrivacySettings {
  loadRemoteImages: boolean;
  includeBodiesInSearchIndex: boolean;
  redactLogs: boolean;
  useKeychainForSecrets: boolean;
  clearCacheOnDisconnect: boolean;
}

export interface AppearanceSettings {
  interfaceStyle: 'classic' | 'soft';
  theme: 'system' | 'light' | 'dark';
  density: 'compact' | 'comfortable' | 'spacious';
  accentColorHex: string;
  showAvatars: boolean;
  useTranslucentPanels: boolean;
  enablePreviewPane: boolean;
  fontScale: number;
  readerMaxWidth?: 'full' | 'wide' | 'standard' | 'narrow';
  /** Width of the mailbox list (px) the person chose by dragging the divider; unset → the default. */
  listWidthHome?: number;
  /** The same for when a conversation is open beside the list. */
  listWidthReading?: number;
  /** `tinted` (default): a deep sidebar derived from the accent. `plain`: a neutral one. */
  sidebarStyle?: 'tinted' | 'plain';
  /** `priority` (default) groups the inbox; `newest` is one chronological list. */
  inboxOrder?: 'priority' | 'newest';
}

export interface DataSettings {
  /** Daily automatic database backups into the app-support backups folder. */
  autoBackupEnabled: boolean;
  /** How many automatic backups to keep (newest N). */
  autoBackupRetention: number;
  /** ISO timestamp of the last successful manual or automatic backup. */
  lastBackupAt: string | null;
}

export interface MCPServerConfig {
  id: string;
  name: string;
  type: 'stdio' | 'streamableHttp' | 'sse';
  enabled: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  url?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface SearchProviderConfig {
  enabled: boolean;
  apiKey: string;
}

export interface SearchProvidersSettings {
  tavily: SearchProviderConfig;
  brave: SearchProviderConfig;
  perplexity: SearchProviderConfig;
}

// === Per-account settings (design-review/SPEC.md §8) ===
// Resolution lives in `shared/accountSettings.ts`: an account override wins,
// otherwise the app-level value applies.

/** Which new mail raises a desktop notification for an account. */
export type AccountNotificationMode = 'people' | 'all' | 'none';

/** What the agent may do without asking. It never sends, unsubscribes, answers invitations or deletes. */
export type AgentAutonomy = 'prepare' | 'prepareAndRules';

/** "Always archive mail from <sender>" for one account (SPEC §7). Created by an explicit user agreement only. */
export interface SenderRule {
  id: string;
  /** Lowercased sender address. */
  senderEmail: string;
  senderName?: string;
  action: 'archive';
  enabled: boolean;
  createdAt: string;
  confirmations: number;
  /** Mail of this sender the user brought back to the inbox while the rule existed. */
  bringBacks: number;
  /** Set when the rule was switched off automatically after repeated bring-backs. */
  autoDisabledAt?: string;
}

/** Sections a sender can always be sorted into. `event` and `unsubscribe` are never standing choices. */
export type SenderSectionTarget = 'people' | 'read' | 'later' | 'automated' | 'clear';

/**
 * "Always sort mail from this sender into …": created only by the user's own
 * choice (`⇧` in the `V` popover, or the offer after a move). It only changes
 * the section; it never archives, sends or answers anything.
 */
export interface SenderSection {
  id: string;
  /** Lowercased sender address. */
  senderEmail: string;
  senderName?: string;
  section: SenderSectionTarget;
  createdAt: string;
}

/** Learning counters per account and sender (`sender_rule_stats`, SPEC §7). */
export interface SenderRuleStats {
  accountId: string;
  /** Lowercased sender address. */
  senderEmail: string;
  senderName: string;
  /** Threads of this sender the user archived while their rule decision was `clear` / `unsubscribe`. One per thread. */
  confirmations: number;
  /** Such archives the user undid or moved back to the inbox within the bring-back window. */
  bringBacks: number;
  lastConfirmedAt: string | null;
  /** `Not now` on the offer: no further offers for this sender. */
  dismissedAt: string | null;
}

/** A thread a sender rule archived on arrival, not yet reviewed or brought back ("Handled for you"). */
export interface SenderRuleHandledItem {
  actionId: string;
  accountId: string;
  threadId: string;
  senderEmail: string;
  senderName: string;
  subject: string;
  ruleId: string;
  handledAt: string;
}

/** Main → renderer: sender-rule counters or the handled list of an account changed. */
export interface SenderRulesChangedEvent {
  accountId: string;
  /** Present when a bring-back was just counted for this sender. */
  bringBack?: {
    senderEmail: string;
    senderName: string;
    /** The rule that had archived the thread, when it was a rule archive. */
    ruleId: string | null;
  };
}

/** Every field is optional: an absent field inherits the app default. */
export interface AccountSettingsOverride {
  /** Overrides `compose.afterSend`. */
  afterSend?: ComposeAfterSend;
  /** Overrides `accountDefaults.notifications`. */
  notifications?: AccountNotificationMode;
  /** Overrides `accountDefaults.agentAutonomy`. */
  agentAutonomy?: AgentAutonomy;
  /** Overrides `ai.allowMailBodyContext`. */
  modelMayReadMail?: boolean;
  /** Overrides `ai.backgroundSorting`. */
  backgroundSorting?: boolean;
  /** Per-account only; there is no app default. */
  senderRules?: SenderRule[];
  /** Per-account only: where mail from a sender is always sorted (`shared/senderSections.ts`). */
  senderSections?: SenderSection[];
}

/** App-level defaults for per-account settings that have no older global home. */
export interface AccountDefaultsSettings {
  notifications: AccountNotificationMode;
  agentAutonomy: AgentAutonomy;
}

export interface AppSettings {
  settingsSchemaVersion: number;
  /** App defaults for the account page; `afterSend` and `modelMayReadMail` inherit from `compose` / `ai`. */
  accountDefaults: AccountDefaultsSettings;
  /** Keyed by lowercased account email. Overrides of disconnected accounts are kept unless their cache is purged. */
  accountOverrides: Record<AccountID, AccountSettingsOverride>;
  profile: ProfileSettings;
  general: GeneralSettings;
  inbox: InboxSettings;
  compose: ComposeSettings;
  calendar: CalendarSettings;
  shortcuts: ShortcutSettings;
  snippets: SnippetSettings;
  mailRules: MailRulesSettings;
  notifications: MailNotificationSettings;
  ai: AISettings;
  privacy: PrivacySettings;
  logging: SystemLoggingSettings;
  appearance: AppearanceSettings;
  data: DataSettings;
  mcpServers?: MCPServerConfig[];
  searchProviders?: SearchProvidersSettings;
}

export type AgentDraftStatus = 'ready' | 'applied' | 'dismissed' | 'failed';

export interface AgentDraftSuggestion {
  id: string;
  accountId: AccountID;
  threadId: ThreadID;
  messageId: MessageID;
  subject: string;
  bodyPlain: string;
  status: AgentDraftStatus;
  confidence: number;
  reason: string;
  model: string;
  createdAt: string;
  updatedAt: string;
}

export type MailSecuritySeverity = 'info' | 'warning' | 'danger';

export type MailSecurityWarningKind =
  | 'trackingPixel'
  | 'suspiciousLink'
  | 'senderMismatch'
  | 'styleShift'
  | 'remoteForm'
  | 'unsafeProtocol';

export interface MailSecurityWarning {
  kind: MailSecurityWarningKind;
  severity: MailSecuritySeverity;
  title: string;
  detail: string;
  evidence?: string;
}

export type MailSecurityRiskLevel = 'low' | 'medium' | 'high';

export interface MessageSecurityInsight {
  accountId: AccountID;
  messageId: MessageID;
  threadId: ThreadID;
  riskLevel: MailSecurityRiskLevel;
  warnings: MailSecurityWarning[];
  trackerCount: number;
  phishingLinkCount: number;
  analysisVersion?: number;
  analyzedAt: string;
}

export type UnsubscribeMethodKind = 'httpPost' | 'httpGet' | 'mailto';

export interface UnsubscribeMethod {
  kind: UnsubscribeMethodKind;
  url: string;
  isOneClick: boolean;
  email?: string;
  subject?: string;
  body?: string;
}

export interface UnsubscribeCandidate {
  accountId: AccountID;
  threadId: ThreadID;
  messageId: MessageID;
  senderEmail: string;
  senderName: string;
  methods: UnsubscribeMethod[];
  recommendedMethod: UnsubscribeMethod | null;
  canOneClick: boolean;
}

export interface ThreadAgentInsights {
  accountId: AccountID;
  threadId: ThreadID;
  draftSuggestion: AgentDraftSuggestion | null;
  securityInsights: MessageSecurityInsight[];
  unsubscribeCandidate: UnsubscribeCandidate | null;
}

export interface ThreadReaderPayload {
  accountId: AccountID;
  threadId: ThreadID;
  messages: MailMessage[];
  insights: ThreadAgentInsights;
}

export interface SenderCleanupStat {
  accountId: AccountID;
  /** Lower-cased grouping key. */
  senderEmail: string;
  /** MAX(sender_name) representative display name. */
  senderName: string;
  threadCount: number;
  messageCount: number;
  unreadCount: number;
  /** ISO-8601 timestamp of the newest cached message from this sender. */
  lastReceivedAt: string;
  recent30dCount: number;
  hasUnsubscribeHeader: boolean;
  /**
   * Count of this sender's threads still in INBOX whose last activity is older
   * than 30 days (read or unread). Drives "Archive old" eligibility.
   */
  archiveableOldCount: number;
  /** SUM of tracker_count over message_security rows (analyzed messages only). */
  trackerCount: number;
  /** null = no message from this sender was ever analyzed. */
  maxRiskLevel: 'low' | 'medium' | 'high' | null;
  /** SUM of attachments_json sizeBytes across cached messages. */
  attachmentBytes: number;
  /**
   * True when this sender was previously unsubscribed in-app and is re-shown
   * because enough post-grace mail still arrived (see shared/cleanup.ts).
   */
  previouslyUnsubscribed?: boolean;
  /** Messages received after unsubscribedAt + grace period (when previouslyUnsubscribed). */
  postUnsubscribeMessageCount?: number;
}

export interface CleanupSenderExclusion {
  accountId: AccountID;
  /** Lower-cased sender identity used by Cleanup grouping. */
  senderEmail: string;
  senderName: string;
  excludedAt: string;
}

export interface SemanticSearchResult {
  threadId: ThreadID;
  messageId: MessageID;
  score: number;
  subject: string;
  sender: string;
  snippet: string;
  receivedAt: string;
}

export interface SemanticSearchCoverage { scanned: number; totalIndexed: number }

export type SemanticSearchOutcomeStatus = 'ok' | 'disabled' | 'superseded' | 'error';

export interface SemanticSearchOutcome {
  status: SemanticSearchOutcomeStatus;
  results: SemanticSearchResult[];
  coverage: SemanticSearchCoverage | null;
  errorMessage?: string;
}

export type EmbeddingIndexJobState = 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface EmbeddingIndexModelStats {
  model: string;
  count: number;
  lastIndexedAt: string | null;
  isCurrent: boolean;
}

export interface EmbeddingIndexJobStatus {
  state: EmbeddingIndexJobState;
  accountId: AccountID;
  model: string;
  total: number;
  processed: number;
  indexed: number;
  failed: number;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  error: string | null;
  cancelRequested: boolean;
}

export interface EmbeddingIndexStatus {
  accountId: AccountID;
  currentModel: string;
  totalMessages: number;
  indexedMessages: number;
  pendingMessages: number;
  staleMessages: number;
  otherIndexedMessages: number;
  models: EmbeddingIndexModelStats[];
  job: EmbeddingIndexJobStatus | null;
  semanticSearchEnabled: boolean;
}

export interface EmbeddingIndexReindexOptions {
  clearCurrent?: boolean;
  clearOther?: boolean;
}
