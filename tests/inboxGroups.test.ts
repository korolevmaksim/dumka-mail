import { describe, expect, it } from 'vitest';
import { decideByRules, groupThreadsByDecision } from '../shared/decision';
import { expectsReply } from '../shared/followUpRadar';
import { asksForResponse, decisionForGroup, groupIntoInbox, inboxGroupOf, looksLikeRequest, placeInInbox } from '../shared/inboxGroups';
import { buildLabelTree, flattenLabelTree, normalizeLabelTree, browsedLabel, labelSearchQuery, userLabelsOfThread } from '../shared/labels';
import { isWaitingThread } from '../shared/mailboxView';
import { parseSearchQuery } from '../shared/search';
import { EMPTY_THREAD_SIGNALS } from '../shared/threadSignals';
import type { Decision, MailLabelDefinition, MailThread, ThreadDecision } from '../shared/types';
import { placePopover } from '../renderer/src/components/ui/overlays';
import { initialsOf } from '../renderer/src/components/ui/controls';

const NOW = Date.parse('2027-01-12T10:00:00Z');
const ago = (days: number) => new Date(NOW - days * 86400000).toISOString();
const thread = (patch: Partial<MailThread> = {}): MailThread => ({
  id: 't1', accountId: 'me@work.example', subject: 'Kickoff', snippet: 'Sharing the notes from today.',
  lastMessageAt: ago(1), senderNames: ['Priya'], senderEmail: 'priya@client.example',
  labelIds: ['INBOX'], hasAttachments: false, isUnread: false, signals: { ...EMPTY_THREAD_SIGNALS, lastMessageId: 'm1' }, ...patch,
});
const place = (t: MailThread) => inboxGroupOf(t, decideByRules(t, { accountEmail: t.accountId }), NOW);
const decided = (decision: Decision, patch: Partial<ThreadDecision> = {}): ThreadDecision => ({ decision, reason: '', source: 'model', protected: false, ...patch });

describe('inbox groups', () => {
  it('promotes a recent direct request without a model', () => {
    expect(place(thread({ snippet: 'Could you confirm the date by Friday?' }))).toBe('needsYou');
    expect(place(thread({ snippet: 'I still need three things from you by Wednesday.' }))).toBe('needsYou');
    expect(place(thread({ snippet: 'Привет! Можешь прислать отчёт до пятницы?' }))).toBe('needsYou');
    expect(place(thread())).toBe('people');
  });

  it('leaves old, answered, copied and cold mail in People', () => {
    const ask = 'Can you send the numbers?';
    expect(place(thread({ snippet: ask, lastMessageAt: ago(20) }))).toBe('people');
    expect(looksLikeRequest(thread({ snippet: ask, signals: { ...EMPTY_THREAD_SIGNALS, fromUser: true } }))).toBe(false);
    expect(looksLikeRequest(thread({ snippet: ask, to: [{ name: '', email: 'x@y.example' }], cc: [{ name: '', email: 'me@work.example' }] }))).toBe(false);
    expect(looksLikeRequest(thread({ subject: 'Quick question', snippet: ask }))).toBe(false);
    expect(asksForResponse('Please find the file attached.')).toBe(false);
    expect(asksForResponse('Let me know if you have any questions.')).toBe(false);
  });

  it('respects model and user decisions', () => {
    const t = thread({ snippet: 'Can you send the numbers?' });
    expect(inboxGroupOf(t, decided('read', { protected: true }), NOW)).toBe('people');
    expect(inboxGroupOf(t, decided('people', { protected: true }), NOW)).toBe('people');
    expect(inboxGroupOf(t, decided(decisionForGroup('people', { protected: true }), { protected: true, source: 'user' }), NOW)).toBe('people');
    expect(inboxGroupOf(t, decided(decisionForGroup('people', { protected: false }), { protected: true, source: 'user' }), NOW)).toBe('people');
    expect(inboxGroupOf(t, decided('reply'), NOW)).toBe('needsYou');
    expect(inboxGroupOf(t, decided('later'), NOW)).toBe('updates');
    expect(inboxGroupOf(t, decided('unsubscribe'), NOW)).toBe('lowPriority');
  });

  it('ages security notices and invitations out of Needs you', () => {
    expect(place(thread({ subject: 'New sign-in', lastMessageAt: ago(0.2) }))).toBe('needsYou');
    expect(place(thread({ subject: 'New sign-in', lastMessageAt: ago(3) }))).toBe('updates');
    const signals = { ...EMPTY_THREAD_SIGNALS, hasCalendarInvite: true, inviteNeedsAnswer: true, inviteStateKnown: true };
    expect(place(thread({ signals }))).toBe('needsYou');
    expect(place(thread({ signals, lastMessageAt: ago(90) }))).toBe('updates');
    expect(placeInInbox(thread(), decided('automated', { source: 'user' }), NOW).reason).toBe('Moved here by you');
  });

  it('orders groups and puts mail that can wait last', () => {
    const sections = groupThreadsByDecision([
      { thread: thread({ id: 'a', lastMessageAt: ago(0) }), decision: decided('later') },
      { thread: thread({ id: 'b', lastMessageAt: ago(2) }), decision: decided('automated') },
      { thread: thread({ id: 'c' }), decision: decided('clear') },
      { thread: thread({ id: 'd' }), decision: decided('reply') },
    ], true);
    const groups = groupIntoInbox(sections, NOW);
    expect(groups.map(g => g.group)).toEqual(['needsYou', 'updates', 'lowPriority']);
    expect(groups[1].entries.map(e => e.thread.id)).toEqual(['b', 'a']);
  });
});

describe('waiting', () => {
  const sent = (bodyPlain: string) => ({ subject: 'Re: Plan', snippet: '', bodyPlain });
  it('recognises sent mail that expects an answer', () => {
    expect(expectsReply(sent('Could you approve the budget?'))).toBe(true);
    expect(expectsReply(sent('Just following up on this.'))).toBe(true);
    expect(expectsReply(sent('Thanks, looks good.'))).toBe(false);
    expect(expectsReply(sent('Thanks!\n\nOn Mon, Jan 4, 2027 at 10:00 Priya wrote:\n> Can you?'))).toBe(false);
    expect(expectsReply(sent('Here it is. Let me know if you have any questions.'))).toBe(false);
  });
  it('tracks only radar items and reminders when asked', () => {
    const t = thread({ labelIds: ['SENT'], signals: { ...EMPTY_THREAD_SIGNALS, fromUser: true } });
    const options = { waiting: { trackedOnly: true } };
    expect(isWaitingThread(t, new Date(NOW), options)).toBe(false);
    expect(isWaitingThread({ ...t, reminderAt: ago(-2) }, new Date(NOW), options)).toBe(true);
  });
});

describe('labels and controls', () => {
  const label: MailLabelDefinition = { id: 'Label_1', accountId: 'me@work.example', name: 'Lumen Labs', type: 'user' };
  it('round-trips a label query', () => {
    expect(browsedLabel(parseSearchQuery(labelSearchQuery(label)), [label])).toBe(label);
    expect(browsedLabel(parseSearchQuery(`${labelSearchQuery(label)} is:unread`), [label])).toBeNull();
    expect(userLabelsOfThread(thread({ labelIds: ['INBOX', 'Label_1'] }), [label])).toEqual([label]);
  });
  it('lists a nested label once', () => {
    const tree = buildLabelTree([{ ...label, id: 'a', name: 'Clients' }, { ...label, id: 'b', name: 'Clients/Lumen' }]);
    expect(flattenLabelTree(normalizeLabelTree(flattenLabelTree(tree)))).toHaveLength(2);
    expect(flattenLabelTree(normalizeLabelTree(tree))).toHaveLength(2);
  });
  it('keeps popovers inside the window', () => {
    const placed = placePopover({ left: 900, right: 990, top: 700, bottom: 730 }, { width: 200, height: 300 }, { width: 1000, height: 800 });
    expect(placed).toEqual({ left: 792, top: 394 });
    expect(initialsOf('Priya Raman')).toBe('PR');
    expect(initialsOf('john.mercer@x.example')).toBe('JM');
  });
});
