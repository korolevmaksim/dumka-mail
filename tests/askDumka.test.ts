import { describe, expect, it, vi } from 'vitest';
import {
  anyAccountBlocksAI, askPrivacyNote, askToolPolicy, conversationOnScreen, extendedChatScope, openSuggestedReply,
  askableThread, askAboutMailbox, askScopeKey, askThreadKey, resolveAskScope, savedChatFitsScope, savedChatSourcesAllowed, buildAskThreadContext, messagesOfThread, onMailboxQuestion, resolveAskAccess, settledTranscript, switchTranscript,
  type AskTranscript,
} from '../renderer/src/lib/askDumka';
import type { AIChatMessage, Account, Draft, MailMessage } from '../shared/types';
import { createAccountScope, requireScopedAIRequest } from '../main/aiAccountScope';
import { CALENDAR_SEARCH_TOOL_NAME } from '../shared/calendarAssistant';
import { MAILBOX_SEARCH_TOOL_NAME } from '../shared/mailboxSearchTool';

const A = 'a@example.com';
const B = 'b@example.com';
const accounts = [A, B].map(email => ({ id: email, email })) as Account[];
const unified = { id: 'unified', email: 'unified' } as Account;
const settings = (blocked: string[] = []) => ({
  ai: { allowMailBodyContext: true },
  accountOverrides: Object.fromEntries(blocked.map(email => [email, { modelMayReadMail: false }])),
}) as never;
const access = (activeAccount: Account | null, blocked: string[] = [], openedThread: { id: string; accountId: string } | null = null) =>
  resolveAskAccess({ settings: settings(blocked), accounts, activeAccount, openedThread });

describe('resolveAskAccess', () => {
  it('covers every account in the unified inbox when all allow it', () => {
    expect(access(unified)).toEqual({ status: 'ready', accountIds: [A, B], blocked: [] });
  });
  it('is off for an account that keeps its mail from the model', () => {
    expect(access(accounts[0], [A])).toEqual({ status: 'off', accountIds: [], blocked: [A] });
  });
  it('follows the account of the open conversation, not the selected one', () => {
    expect(access(unified, [B], { id: 't', accountId: B }).status).toBe('off');
    expect(access(unified, [B], { id: 't', accountId: A })).toMatchObject({ status: 'ready', accountIds: [A] });
  });
  it('uses the only allowed account of a mixed scope', () => {
    expect(access(unified, [B])).toEqual({ status: 'ready', accountIds: [A], blocked: [B] });
  });
  it('uses every allowed account of a mixed scope and names the other', () => {
    const three = [...accounts, { id: 'c', email: 'c@example.com' } as Account];
    expect(resolveAskAccess({ settings: settings([B]), accounts: three, activeAccount: unified, openedThread: null }))
      .toEqual({ status: 'ready', accountIds: [A, 'c@example.com'], blocked: [B] });
  });
  it('needs an account', () => expect(access(null).status).toBe('noAccount'));
});

describe('transcripts', () => {
  const say = (role: 'user' | 'assistant', content: string) => ({ role, content }) as unknown as AIChatMessage;
  const answered: AskTranscript = { conversation: null, messages: [say('user', 'q'), say('assistant', 'a')] };

  it('separates equal thread ids of two accounts and a change of permission', () => {
    const open = (accountId: string) => askScopeKey(null, { id: 't', accountId }, access(unified, [], { id: 't', accountId }));
    expect(open(A)).not.toBe(open(B));
    expect(askScopeKey(null, null, access(unified))).not.toBe(askScopeKey(null, null, access(unified, [B])));
  });
  it('shows nothing of the old scope and brings it back on return', () => {
    const kept = new Map<string, AskTranscript>();
    const fresh = switchTranscript(kept, { key: 'one', transcript: answered }, 'two');
    expect(fresh.messages).toEqual([]);
    expect(switchTranscript(kept, { key: 'two', transcript: fresh }, 'one').messages).toEqual(answered.messages);
  });
  it('drops a question that was cancelled before its answer', () => {
    expect(settledTranscript({ conversation: null, messages: [...answered.messages, say('user', 'q2')] }).messages).toHaveLength(2);
    expect(settledTranscript({ conversation: null, messages: [say('user', 'q')] }).messages).toEqual([]);
  });
});

describe('conversation context', () => {
  const message = (id: string, accountId: string, attachments: object[] = []) => ({
    id, threadId: 't', accountId, senderName: 'Ann', senderEmail: 'ann@example.com', receivedAt: '2026-11-12T10:00:00Z',
    recipients: [], subject: 'Plan', snippet: '', bodyText: `Body ${id}`, labelIds: [], attachments,
  }) as never;
  const thread = { id: 't', accountId: A, subject: 'Plan', senderNames: ['Ann'], labelIds: [], messageIds: ['m1'] } as never;
  const messages = [message('m1', A, [{ id: 'f', filename: 'offer.pdf' }, { id: 'i', filename: 'logo.png', isInline: true }]), message('m2', B)];

  it('takes only the messages of this account', () => {
    expect(messagesOfThread(thread, messages).map(item => item.id)).toEqual(['m1']);
    expect(buildAskThreadContext(thread, messages, { allowMailBodyContext: true } as never)).not.toContain('Body m2');
  });
  it('names the files and says their contents are not included', () => {
    const context = buildAskThreadContext(thread, messages, { allowMailBodyContext: true } as never);
    expect(context).toContain('contents are not included');
    expect(context).toContain('offer.pdf');
    expect(context).not.toContain('logo.png');
  });
});

it('hands a mailbox question to the current listener only', () => {
  const listener = vi.fn();
  const stop = onMailboxQuestion(listener);
  askAboutMailbox('Find mail');
  stop();
  askAboutMailbox('Again');
  expect(listener.mock.calls).toEqual([['Find mail']]);
});

describe('chosen scope', () => {
  const t = { id: 't', accountId: A };
  const other = { id: 't', accountId: B };

  it('starts with the open conversation and keeps a choice only for that conversation', () => {
    const choice = { threadKey: askThreadKey(t), scope: 'mailbox' as const };
    expect(resolveAskScope(t, null)).toBe('thread');
    expect(resolveAskScope(t, choice)).toBe('mailbox');
    expect(resolveAskScope(other, choice)).toBe('thread');
    expect(resolveAskScope(null, { ...choice, scope: 'thread' })).toBe('mailbox');
  });

  it('offers no conversation behind Calendar or a page', () => {
    expect(askableThread(t, false)).toBeNull();
    expect(askableThread(t, true)).toBe(t);
  });

  it('takes permissions from the chosen scope', () => {
    const base = { settings: settings([B]), accounts, activeAccount: unified, openedThread: other };
    expect(resolveAskAccess({ ...base, askThread: other }).status).toBe('off');
    expect(resolveAskAccess({ ...base, askThread: null })).toEqual({ status: 'ready', accountIds: [A], blocked: [B] });
  });

  it('reopens saved chats only in their own scope and within current permissions', () => {
    const mailbox = { accountId: A, threadId: null, scopeAccountIds: [A] };
    const aboutT = { accountId: A, threadId: 't', scopeAccountIds: [A] };
    expect(savedChatFitsScope(aboutT, t, access(unified, [], t), false)).toBe(true);
    expect(savedChatFitsScope(aboutT, other, access(unified, [], other), false)).toBe(false);
    expect(savedChatFitsScope(aboutT, null, access(unified), false)).toBe(false);
    expect(savedChatFitsScope(mailbox, t, access(unified, [], t), false)).toBe(false);
    expect(savedChatFitsScope(mailbox, null, access(unified), false)).toBe(true);
    expect(savedChatFitsScope(mailbox, null, access(accounts[0], [A]), true)).toBe(false);
    // A chat known to use only A stays available while B is blocked.
    expect(savedChatFitsScope(mailbox, null, access(accounts[0], [B]), true)).toBe(true);
    const cited = [{ id: 'm', role: 'assistant', text: '', sources: [{ accountId: B }] }] as unknown as AIChatMessage[];
    expect(savedChatSourcesAllowed(cited, access(accounts[0]))).toBe(false);
    expect(savedChatSourcesAllowed(cited, access(unified))).toBe(true);
  });
});

describe('recorded scope of saved chats', () => {
  const t = { id: 't', accountId: A };
  const shared = { accountId: A, threadId: null, scopeAccountIds: [A, B] };
  const legacy = { accountId: A, threadId: null };

  it('needs every account the chat drew on', () => {
    expect(savedChatFitsScope(shared, null, access(unified), false)).toBe(true);
    expect(savedChatFitsScope(shared, null, access(unified, [B]), true)).toBe(false);
    expect(savedChatFitsScope(shared, null, access(accounts[0], [B]), true)).toBe(false);
    expect(savedChatFitsScope(shared, null, access(accounts[0]), false)).toBe(false);
  });

  it('refuses chats of unknown origin while any account is blocked', () => {
    expect(anyAccountBlocksAI(settings(), accounts)).toBe(false);
    expect(anyAccountBlocksAI(settings([B]), accounts)).toBe(true);
    expect(anyAccountBlocksAI(settings(['gone@example.com']), accounts)).toBe(true);
    const blocked = anyAccountBlocksAI(settings([B]), accounts);
    expect(savedChatFitsScope(legacy, null, access(accounts[0], [B]), blocked)).toBe(false);
    expect(savedChatFitsScope({ ...legacy, scopeAccountIds: [] }, null, access(accounts[0], [B]), blocked)).toBe(false);
    expect(savedChatFitsScope({ ...legacy, threadId: 't' }, t, access(accounts[0], [B], t), blocked)).toBe(false);
    expect(savedChatFitsScope(legacy, null, access(accounts[0]), false)).toBe(true);
  });

  it('only grows a recorded scope and keeps an unknown one unknown', () => {
    expect(extendedChatScope(shared, [A, 'c@example.com'])).toEqual([A, B, 'c@example.com']);
    expect(extendedChatScope(legacy, [A])).toBeNull();
  });
});

describe('tools of a question', () => {
  const t = { id: 't', accountId: A };
  const run = (scope: 'thread' | 'mailbox', tool: string) => {
    const granted = access(unified, [], scope === 'thread' ? t : null);
    const request = requireScopedAIRequest({
      action: 'chat', context: '', conversationHistory: [], userInstruction: '',
      ...(scope === 'thread' ? { mailScope: { accountId: A, threadId: 't' } } : {}),
      toolPolicy: askToolPolicy(scope, granted, true),
    });
    const execute = vi.fn(async () => ({ sources: [] }));
    const result = createAccountScope(request, { permittedAccounts: () => [A, B], calendarEvents: () => [] }).runLocalTool(tool, {}, execute);
    return result.then(() => execute.mock.calls.length);
  };

  it('never searches other mail from one conversation', async () => {
    expect(await run('thread', MAILBOX_SEARCH_TOOL_NAME)).toBe(0);
    expect(await run('thread', CALENDAR_SEARCH_TOOL_NAME)).toBe(1);
    expect(await run('mailbox', MAILBOX_SEARCH_TOOL_NAME)).toBe(2);
  });

  it('says what a question may use', () => {
    const one = access(accounts[0]);
    expect(askPrivacyNote('thread', one, false)).toBe(`Only this conversation from ${A}`);
    expect(askPrivacyNote('thread', one, true)).toBe(`This conversation and the calendar of ${A}, plus your tools`);
    expect(askPrivacyNote('mailbox', access(unified), false)).toBe('Only relevant excerpts from 2 accounts');
    expect(askPrivacyNote('mailbox', one, true)).toContain('plus your tools');
  });
});

it('treats a conversation behind a file preview as hidden', () => {
  expect(conversationOnScreen('mail', { page: null, readingOverlay: false })).toBe(true);
  expect(conversationOnScreen('mail', { page: null, readingOverlay: true })).toBe(false);
  expect(conversationOnScreen('mail', { page: 'people', readingOverlay: false })).toBe(false);
  expect(conversationOnScreen('calendar', { page: null, readingOverlay: false })).toBe(false);
});

describe('suggested replies', () => {
  const message = { id: 'm', accountId: A, threadId: 't' } as MailMessage;
  const draft = (over: Partial<Draft> = {}) => ({ id: 'd', accountId: A, threadId: 't', updatedAt: '2027-01-01', ...over }) as Draft;
  const replies = (drafts: Draft[], active: Draft | null = null) => ({ drafts, active: () => active, open: vi.fn(), create: vi.fn(() => draft({ id: 'new' })) });

  it.each([[replies([draft()])], [replies([], draft())]])('opens an existing reply unchanged', r => {
    expect(openSuggestedReply(r, message, 'Suggested')).toEqual({ draft: null, kept: true });
    expect(r.open).toHaveBeenCalledWith(message);
    expect(r.create).not.toHaveBeenCalled();
  });

  it('creates the reply when this conversation has none', () => {
    const r = replies([draft({ accountId: B })]);
    expect(openSuggestedReply(r, message, 'Suggested')).toMatchObject({ draft: { id: 'new' }, kept: false });
    expect(r.create).toHaveBeenCalledWith(message, 'Suggested');
  });
});
