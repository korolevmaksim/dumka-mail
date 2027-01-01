import { describe, expect, it, vi } from 'vitest';
import {
  askAboutMailbox, askScopeKey, buildAskThreadContext, messagesOfThread, onMailboxQuestion, resolveAskAccess, settledTranscript, switchTranscript,
  type AskTranscript,
} from '../renderer/src/lib/askDumka';
import { placeAskPanel } from '../renderer/src/components/layout/ask/placement';
import type { AIChatMessage, Account } from '../shared/types';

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

describe('placeAskPanel', () => {
  const size = { width: 390, height: 600 };
  const place = (right: number, bottom: number, reader: number | null, replyTop: number | null) => placeAskPanel({
    frame: { left: 0, top: 0, right, bottom }, top: 60, size,
    reader: reader === null ? null : { left: reader, top: 60, right, bottom },
    reply: replyTop === null ? null : { left: reader ?? 0, top: replyTop, right, bottom },
  });
  it('stays beside the conversation when there is room', () => {
    const box = place(1440, 900, 620, 700);
    expect(box.x + box.width).toBeLessThanOrEqual(620);
  });
  it('stays above the reply when the conversation fills the window', () => {
    const box = place(1120, 740, 200, 520);
    expect(box.y + box.height).toBeLessThanOrEqual(520);
  });
  it('never leaves a narrow window', () => {
    const box = place(360, 640, 0, 200);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
  });
});
