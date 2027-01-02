// Rules of "Ask Dumka" shared by its store, its panel and its tests: what a
// question may use, which transcript belongs to what is on screen, and what
// the model is told about the open conversation.
import { buildThreadContext, redactSecrets } from '../../../shared/aiContext';
import { resolveAccountSetting, type AccountSettingsSource } from '../../../shared/accountSettings';
import { findReusableThreadDraft } from '../../../shared/draftLifecycle';
import type { AIChatMessage, AIConversation, AISettings, Account, AttachmentMetadata, Draft, MailMessage, MailThread } from '../../../shared/types';

export interface AskAccess {
  /**
   * `off`: no account in scope lets the model read its mail. When only some
   * do, a question uses those and the panel names the others.
   */
  status: 'ready' | 'off' | 'noAccount';
  /** Accounts a question may use. */
  accountIds: string[];
  /** Accounts in scope that keep their mail away from the model. */
  blocked: string[];
}

interface AskScope {
  settings: AccountSettingsSource;
  accounts: readonly Account[];
  activeAccount: Account | null;
  openedThread: Pick<MailThread, 'id' | 'accountId'> | null;
  /** The conversation questions are about. When given (the store gives it), it wins over `openedThread`. */
  askThread?: Pick<MailThread, 'id' | 'accountId'> | null;
}

export function resolveAskAccess({ settings, accounts, activeAccount, openedThread, askThread }: AskScope): AskAccess {
  const thread = askThread === undefined ? openedThread : askThread;
  const scope = thread
    ? [thread.accountId]
    : (activeAccount?.id === 'unified' ? accounts.map(account => account.email) : [activeAccount?.email ?? '']);
  const known = scope.filter(Boolean);
  const allows = (accountId: string) => resolveAccountSetting(settings, accountId, 'modelMayReadMail').value;
  const accountIds = known.filter(allows);
  const blocked = known.filter(accountId => !allows(accountId));
  const status = known.length === 0 ? 'noAccount'
    : accountIds.length === 0 ? 'off' : 'ready';
  return { status, accountIds, blocked };
}

// --- Chosen scope ----------------------------------------------------------------

export type AskScopeKind = 'thread' | 'mailbox';

/** What the person chose for one open conversation. Any other conversation starts with its own scope. */
export interface AskScopeChoice { threadKey: string; scope: AskScopeKind }

export function askThreadKey(thread: Pick<MailThread, 'id' | 'accountId'>): string {
  return JSON.stringify([thread.accountId, thread.id]);
}

/** The conversation that can be asked about: only one that is on screen, so never behind Calendar, a page or a file preview. */
export function askableThread<T>(openedThread: T | null, mailVisible: boolean): T | null {
  return mailVisible ? openedThread : null;
}

export function conversationOnScreen(workspaceView: string, shell: { page: string | null; readingOverlay: boolean }): boolean {
  return workspaceView !== 'calendar' && !shell.page && !shell.readingOverlay;
}

export function resolveAskScope(thread: Pick<MailThread, 'id' | 'accountId'> | null, choice: AskScopeChoice | null): AskScopeKind {
  if (!thread) return 'mailbox';
  return choice && choice.threadKey === askThreadKey(thread) ? choice.scope : 'thread';
}

/**
 * Tools of a question on the tool-calling path. A question about one
 * conversation never searches other mail ("All mail" does); it may look at
 * the calendar of that conversation's account.
 */
export function askToolPolicy(scope: AskScopeKind, access: AskAccess, externalTools: boolean) {
  const mailbox = scope === 'mailbox';
  return {
    enabled: externalTools,
    allowMailboxSearch: mailbox,
    allowCalendarSearch: true,
    // Ask Dumka is a plain chat and proposes no actions.
    allowActionProposals: false,
    // Exactly the accounts shown in the panel; the main process refuses any other.
    ...(mailbox ? { mailboxAccountIds: access.accountIds } : {}),
    calendarAccountIds: access.accountIds,
  };
}

/** What the next question may use, in the words of the panel. Follows `askToolPolicy`. */
export function askPrivacyNote(scope: AskScopeKind, access: AskAccess, externalTools: boolean): string {
  const from = access.accountIds.length === 1 ? access.accountIds[0] : `${access.accountIds.length} accounts`;
  if (scope === 'mailbox') return `Only relevant excerpts from ${from}${externalTools ? ', plus your tools' : ''}`;
  return externalTools ? `This conversation and the calendar of ${from}, plus your tools` : `Only this conversation from ${from}`;
}

// --- Saved chats -----------------------------------------------------------------

type SavedChat = Pick<AIConversation, 'accountId' | 'threadId' | 'scopeAccountIds'>;

/** True when any account, connected or remembered in settings, keeps its mail from the model. */
export function anyAccountBlocksAI(settings: AccountSettingsSource, accounts: readonly Pick<Account, 'email'>[]): boolean {
  const ids = [...accounts.map(account => account.email), ...Object.keys(settings.accountOverrides ?? {})];
  return ids.some(id => !resolveAccountSetting(settings, id, 'modelMayReadMail').value);
}

/**
 * A saved chat may be reopened only in the scope it was made in, because its
 * text goes to the model again with the next question. Every account it could
 * draw on must be part of the current scope. A chat saved before that was
 * recorded may hold anything from any account, so it stays closed while any
 * account is blocked.
 */
export function savedChatFitsScope(
  chat: SavedChat,
  thread: Pick<MailThread, 'id' | 'accountId'> | null,
  access: AskAccess,
  anyBlocked: boolean,
): boolean {
  if (access.status !== 'ready' || !chat.accountId || !access.accountIds.includes(chat.accountId)) return false;
  if (thread ? chat.threadId !== thread.id || chat.accountId !== thread.accountId : Boolean(chat.threadId)) return false;
  const recorded = chat.scopeAccountIds;
  if (!recorded || recorded.length === 0) return !anyBlocked && access.blocked.length === 0;
  return recorded.every(id => access.accountIds.includes(id));
}

/** Accounts a chat has drawn on once `used` is added. Unknown stays unknown. */
export function extendedChatScope(chat: SavedChat, used: readonly string[]): string[] | null {
  if (!chat.scopeAccountIds || chat.scopeAccountIds.length === 0) return null;
  return Array.from(new Set([...chat.scopeAccountIds, ...used]));
}

export function savedChatSourcesAllowed(messages: readonly AIChatMessage[], access: AskAccess): boolean {
  return messages.every(message => (message.sources ?? []).every(source => access.accountIds.includes(source.accountId)));
}

/** An answer belongs to one workspace scope, one conversation (or the mailbox) and one set of permissions. */
export function askScopeKey(operatorScopeId: string | null, openedThread: AskScope['openedThread'], access: AskAccess): string {
  return JSON.stringify([
    operatorScopeId,
    openedThread ? [openedThread.accountId, openedThread.id] : 'mailbox',
    access.accountIds,
  ]);
}

/** Only the loaded messages of this very conversation (ids repeat between accounts). */
export function messagesOfThread(thread: Pick<MailThread, 'id' | 'accountId'> | null, messages: readonly MailMessage[]): MailMessage[] {
  if (!thread) return [];
  return messages
    .filter(message => message.threadId === thread.id && message.accountId === thread.accountId)
    .sort((a, b) => (Date.parse(a.receivedAt) || 0) - (Date.parse(b.receivedAt) || 0));
}

/** Files a person sees on the messages; pictures inside the text are not files. */
export function conversationFiles(messages: readonly MailMessage[]): AttachmentMetadata[] {
  return messages.flatMap(message => message.attachments ?? []).filter(file => !file.isInline && file.filename.trim());
}

/** Context of a question about the open conversation. Callers check `resolveAskAccess` first. */
export function buildAskThreadContext(thread: MailThread, messages: readonly MailMessage[], ai: AISettings): string {
  const own = messagesOfThread(thread, messages);
  const files = own.flatMap(message => conversationFiles([message])
    .map(file => `- ${redactSecrets(file.filename)} (from ${message.senderName || message.senderEmail}, ${message.receivedAt})`));
  const context = buildThreadContext(thread, own, { ...ai, allowMailBodyContext: true });
  return files.length > 0 ? `${context}\nFile names (contents are not included):\n${files.join('\n')}` : context;
}

// --- Transcripts ---------------------------------------------------------------

export interface AskTranscript {
  conversation: AIConversation | null;
  messages: AIChatMessage[];
}

const EMPTY_TRANSCRIPT: AskTranscript = { conversation: null, messages: [] };
const MAX_KEPT_TRANSCRIPTS = 20;

/** A question that never got its answer is dropped: nothing would complete it later. */
export function settledTranscript({ conversation, messages }: AskTranscript): AskTranscript {
  let end = messages.length;
  while (end > 0 && messages[end - 1].role !== 'assistant') end -= 1;
  return end === 0 ? EMPTY_TRANSCRIPT : { conversation, messages: messages.slice(0, end) };
}

/** Puts away the transcript of the scope being left and returns the one that belongs to the new scope. */
export function switchTranscript(
  kept: Map<string, AskTranscript>,
  from: { key: string; transcript: AskTranscript },
  to: string,
): AskTranscript {
  const left = settledTranscript(from.transcript);
  kept.delete(from.key);
  if (left.messages.length > 0) kept.set(from.key, left);
  for (const key of kept.keys()) {
    if (kept.size <= MAX_KEPT_TRANSCRIPTS) break;
    kept.delete(key);
  }
  return kept.get(to) ?? EMPTY_TRANSCRIPT;
}

// --- What an answer was made from ------------------------------------------------

export interface AnswerNote {
  /** Newest message the model was given; null for a mailbox question. */
  lastMessageId: string | null;
  /** The text is a reply written for review, so it can go to the editor. */
  isReply: boolean;
}

const notes = new WeakMap<AIChatMessage, AnswerNote>();

export function noteAnswer(message: AIChatMessage, note: AnswerNote): void {
  notes.set(message, note);
}

export function answerNote(message: AIChatMessage | undefined): AnswerNote | null {
  return (message && notes.get(message)) ?? null;
}

// --- Questions about the mailbox from outside the panel --------------------------

let listener: ((question: string) => void) | null = null;

/** Switches Ask Dumka to all mail first, so the question is about the mailbox and not about the open conversation. */
export function askAboutMailbox(question: string): void {
  listener?.(question);
}

export function onMailboxQuestion(next: (question: string) => void): () => void {
  listener = next;
  return () => { if (listener === next) listener = null; };
}

// --- Suggested replies -------------------------------------------------------------

export interface ReplyDrafts {
  drafts: readonly Draft[];
  active: () => Draft | null;
  /** Opens the conversation's existing reply unchanged. */
  open: (message: MailMessage) => void;
  create: (message: MailMessage, body: string) => Draft | null;
}

/** A reply the person already has is opened as it is, never replaced. Returns only a newly created draft. */
export function openSuggestedReply(replies: ReplyDrafts, message: MailMessage, body: string): { draft: Draft | null; kept: boolean } {
  const active = replies.active();
  const existing = findReusableThreadDraft(active ? [active, ...replies.drafts] : replies.drafts, message.accountId, message.threadId);
  if (existing) {
    replies.open(message);
    return { draft: null, kept: true };
  }
  return { draft: replies.create(message, body), kept: false };
}
