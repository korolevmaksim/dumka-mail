// Rules of "Ask Dumka" shared by its store, its panel and its tests: what a
// question may use, which transcript belongs to what is on screen, and what
// the model is told about the open conversation.
import { buildThreadContext, redactSecrets } from '../../../shared/aiContext';
import { resolveAccountSetting, type AccountSettingsSource } from '../../../shared/accountSettings';
import type { AIChatMessage, AIConversation, AISettings, Account, AttachmentMetadata, MailMessage, MailThread } from '../../../shared/types';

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

/** The conversation that can be asked about: only one that is on screen, so never behind Calendar or a page. */
export function askableThread<T>(openedThread: T | null, mailVisible: boolean): T | null {
  return mailVisible ? openedThread : null;
}

export function resolveAskScope(thread: Pick<MailThread, 'id' | 'accountId'> | null, choice: AskScopeChoice | null): AskScopeKind {
  if (!thread) return 'mailbox';
  return choice && choice.threadKey === askThreadKey(thread) ? choice.scope : 'thread';
}

/**
 * A saved chat may be reopened only in the scope it was made in, because its
 * text goes to the model again with the next question. A mailbox chat made
 * over several accounts does not record which ones, so it stays closed while
 * any account in scope is blocked.
 */
export function savedChatFitsScope(
  chat: Pick<AIConversation, 'accountId' | 'threadId'>,
  thread: Pick<MailThread, 'id' | 'accountId'> | null,
  access: AskAccess,
): boolean {
  if (access.status !== 'ready' || !chat.accountId || !access.accountIds.includes(chat.accountId)) return false;
  if (thread) return chat.threadId === thread.id && chat.accountId === thread.accountId;
  return !chat.threadId && access.blocked.length === 0;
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
