import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountScope, requireScopedAIRequest, type AIAccountAccess } from '../main/aiAccountScope';
import { isMailAccessError } from '../shared/aiAccess';
import type { AIRequest } from '../main/ai';
import type { CalendarEvent } from '../shared/types';

const A = 'a@example.test';
const B = 'b@example.test';
const C = 'c@example.test';

let permitted: string[];
const events: Record<string, Array<Partial<CalendarEvent>>> = {};
const access: AIAccountAccess = {
  permittedAccounts: () => permitted,
  calendarEvents: vi.fn((accountId: string) => (events[accountId] ?? []) as CalendarEvent[]),
};
/** Answers like the real tools: without one account it would search all of them. */
const execute = vi.fn(async (_name: string, args: Record<string, unknown>): Promise<unknown> => ({
  query: args.query, accountId: args.accountId, warnings: [],
  sources: [{ accountId: args.accountId, threadId: `t-${args.accountId}`, score: args.accountId === C ? 2 : 1 }],
}));
const searched = () => execute.mock.calls.map(([, args]) => args.accountId);

const request = (policy: AIRequest['toolPolicy'] | object): AIRequest =>
  ({ action: 'chat', context: '', conversationHistory: [], userInstruction: '', toolPolicy: policy }) as AIRequest;
const mailbox = (...ids: unknown[]) => request({ enabled: false, allowMailboxSearch: true, mailboxAccountIds: ids });
const calendar = (...ids: string[]) => request({ enabled: false, allowCalendarSearch: true, calendarAccountIds: ids });
const search = (from: AIRequest, args: unknown, name = 'searchMailbox') => createAccountScope(from, access).runLocalTool(name, args, execute);

beforeEach(() => {
  permitted = [A, B, C];
  for (const key of Object.keys(events)) delete events[key];
  vi.clearAllMocks();
});

describe('local searches', () => {
  it.each([undefined, null, '', 'all', 'ALL', ' unified '])('with the account %j searches each granted account by name, and no other', async accountId => {
    const result = await search(mailbox(A, C), { query: 'roof', accountId }) as { sources: Array<{ accountId: string }> };
    expect(searched()).toEqual([A, C]);
    expect(result.sources.map(source => source.accountId)).toEqual([C, A]);
  });

  it('searches the one named account, whatever its case', async () => {
    await search(mailbox(A, C), { query: 'roof', accountId: ' C@Example.test ' });
    expect(searched()).toEqual([C]);
  });

  it.each([B, 'unknown@example.test', 7, [A], { email: A }])('refuses the account %j without searching', async accountId => {
    expect(await search(mailbox(A, C), { query: 'roof', accountId })).toEqual({ error: expect.stringContaining('not part of this question') });
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not tell the model about an account that is not granted', async () => {
    expect(JSON.stringify(await search(mailbox(A, C), { accountId: B }))).not.toContain(B);
  });

  it.each([['missing', undefined], ['empty', []], ['malformed', [A, 3]], ['"all"', ['all']]])('searches nothing when the granted accounts are %s', async (_name, ids) => {
    const from = request({ enabled: false, allowMailboxSearch: true, mailboxAccountIds: ids });
    expect(await search(from, { query: 'roof' })).toEqual({ error: expect.any(String) });
    expect(execute).not.toHaveBeenCalled();
  });

  it('survives arguments that are not an object', async () => {
    await search(mailbox(A), null);
    await search(mailbox(A), ['x']);
    expect(searched()).toEqual([A, A]);
  });

  it('does not use the mailbox grant for the calendar, or a tool that was not allowed', async () => {
    expect(await search(mailbox(A), { query: 'x' }, 'searchCalendar')).toEqual({ error: expect.stringContaining('not approved') });
    expect(await search(calendar(A), { query: 'x' })).toEqual({ error: expect.stringContaining('not approved') });
    expect(execute).not.toHaveBeenCalled();
  });

  it('fails as a whole when one account cannot be searched', async () => {
    execute.mockResolvedValueOnce({ sources: [] }).mockRejectedValueOnce(new Error('locked'));
    await expect(search(mailbox(A, C), { query: 'roof' })).rejects.toThrow('locked');
  });

  it('keeps the warnings of every account', async () => {
    execute.mockResolvedValueOnce({ sources: [], warnings: ['one'] }).mockResolvedValueOnce({ sources: [], warnings: ['two'] });
    expect(await search(mailbox(A, C), { query: 'roof' })).toMatchObject({ warnings: ['one', 'two'], searchedAccountIds: [A, C] });
  });

  it('rejects a result that belongs to another account', async () => {
    execute.mockResolvedValueOnce({ sources: [{ accountId: B, threadId: 't' }] });
    await expect(search(mailbox(A), { query: 'roof' })).rejects.toThrow('another account');
  });

  it('applies the limit to the merged calendar results, best of each account first', async () => {
    execute.mockImplementation(async (_name, args) => ({ sources: [1, 2].map(n => ({ accountId: args.accountId, eventId: `${args.accountId}${n}` })) }));
    const result = await search(calendar(A, C), { query: 'x', limit: 3 }, 'searchCalendar') as { sources: Array<{ eventId: string }> };
    expect(result.sources.map(source => source.eventId)).toEqual([`${A}1`, `${C}1`, `${A}2`]);
  });
});

describe('free slots', () => {
  const range = { startAt: '2027-01-04T09:00:00.000Z', endAt: '2027-01-04T12:00:00.000Z', durationMinutes: 60 };
  const busy = (from: string, to: string) => ({ startAt: `2027-01-04T${from}:00.000Z`, endAt: `2027-01-04T${to}:00.000Z` });

  it('are free in every granted calendar, and read no other', async () => {
    events[A] = [busy('09:00', '10:00')];
    events[B] = [busy('09:00', '12:00')];
    events[C] = [busy('10:00', '11:00')];
    const result = await search(calendar(A, C), { ...range, accountId: 'all' }, 'findCalendarFreeSlots');
    expect(result).toMatchObject({ accountIds: [A, C], slots: [{ startAt: '2027-01-04T11:00:00.000Z', endAt: '2027-01-04T12:00:00.000Z' }] });
    expect(vi.mocked(access.calendarEvents).mock.calls.map(([accountId]) => accountId)).toEqual([A, C]);
  });
});

describe('changes while a request runs', () => {
  it('ignores an account connected after the start', async () => {
    permitted = [A, B];
    const scope = createAccountScope(mailbox(A, B), access);
    permitted = [A, B, C];
    await scope.runLocalTool('searchMailbox', { query: 'x', accountId: 'all' }, execute);
    expect(searched()).toEqual([A, B]);
  });

  it('stops, instead of answering from the rest, when access is turned off or the account is removed', async () => {
    const scope = createAccountScope(mailbox(A, C), access);
    permitted = [A];
    const error = await scope.runLocalTool('searchMailbox', { query: 'x', accountId: A }, execute).catch(reason => reason);
    expect(isMailAccessError(error)).toBe(true);
    expect(() => scope.assertPermitted()).toThrow();
    expect(execute).not.toHaveBeenCalled();
  });

  it('drops what was found when access is turned off during the search', async () => {
    execute.mockImplementationOnce(async (_name, args) => {
      permitted = [C];
      return { sources: [{ accountId: args.accountId }] };
    });
    await expect(search(mailbox(A, C), { query: 'x' })).rejects.toSatisfy(isMailAccessError);
    expect(searched()).toEqual([A]);
  });

  it('covers the account of the open conversation too', () => {
    const scope = createAccountScope({ ...request({ enabled: true }), mailScope: { accountId: B } }, access);
    scope.assertPermitted();
    permitted = [A];
    expect(() => scope.assertPermitted()).toThrow();
  });

  it('permits nobody when nothing can say who is permitted', () => {
    expect(() => createAccountScope(mailbox(A), undefined).assertPermitted()).toThrow();
  });

  it('leaves requests that name no account alone', () => {
    expect(() => createAccountScope({ ...request({}), toolPolicy: undefined }, undefined).assertPermitted()).not.toThrow();
  });
});

describe('requireScopedAIRequest', () => {
  it('accepts a question that names its accounts', () => {
    expect(requireScopedAIRequest(mailbox(A, C)).toolPolicy?.mailboxAccountIds).toEqual([A, C]);
    expect(requireScopedAIRequest({ ...request({ enabled: true }), mailScope: { accountId: A } })).toBeTruthy();
  });

  it.each<[string, unknown]>([
    ['nothing', null],
    ['no account at all', request({ enabled: true })],
    ['no tool policy', { action: 'chat', context: 'mail' }],
    ['a search without accounts', request({ allowMailboxSearch: true })],
    ['an empty list', mailbox()],
    ['a blank id', mailbox(A, ' ')],
    ['a number', mailbox(A, 5)],
    ['"all"', mailbox('all')],
    ['a string instead of a list', request({ allowMailboxSearch: true, mailboxAccountIds: A })],
    ['a good mailbox list but no calendar list', request({ allowMailboxSearch: true, mailboxAccountIds: [A], allowCalendarSearch: true })],
    ['a conversation without its account', { ...mailbox(A), mailScope: { threadId: 't' } }],
  ])('refuses %s', (_name, raw) => {
    expect(() => requireScopedAIRequest(raw)).toThrow(/Invalid/);
  });
});
