import { describe, expect, it } from 'vitest';
import { SENDER_SECTION_REASON } from '../shared/decision';
import { decisionForGroup } from '../shared/inboxGroups';
import { threadEntryKey } from '../shared/inboxSections';
import { EMPTY_THREAD_SIGNALS } from '../shared/threadSignals';
import type { CalendarEvent, MailThread, ThreadDecision } from '../shared/types';
import {
  NO_LIST_FILTER, applyListFilter, groupAfterMove, groupKeyFor, isFiltering, nextSelection,
  placementExplanation, standingChoiceForMove, standingOfferForMove,
} from '../renderer/src/lib/inboxView';
import { shownInviteStart } from '../renderer/src/lib/rowInvites';
import { highlightParts, isAutomatedSender, primaryRowAction, rowActions, rowAvatarSeed, rowPreview, rowTags } from '../renderer/src/lib/threadRowModel';

const now = new Date(2027, 0, 10, 12, 0);
const iso = (day: number, hour = 9) => new Date(2027, 0, day, hour, 0).toISOString();

const person: MailThread = {
  id: 't1', accountId: 'me@work.example', subject: 'Lunch', snippet: 'Can you join us &amp; bring notes?',
  lastMessageAt: iso(10, 8), senderNames: ['Ada Lovelace'], senderEmail: 'ada@other.example',
  labelIds: ['INBOX'], hasAttachments: false, isUnread: false, signals: { ...EMPTY_THREAD_SIGNALS },
};
const robot: MailThread = { ...person, id: 't2', senderEmail: 'notifications@svc.example', senderNames: ['Svc'], snippet: 'Build finished' };
const decide = (patch: Partial<ThreadDecision>): ThreadDecision => ({ decision: 'people', reason: '', source: 'rule', protected: true, laterAt: null, ...patch });

describe('list filter', () => {
  const unread = { ...person, id: 'u', isUnread: true };
  const files = { ...person, id: 'f', hasAttachments: true };
  const all = [person, unread, files];
  it('filters by unread and files', () => {
    expect(isFiltering(NO_LIST_FILTER)).toBe(false);
    expect(applyListFilter(all, NO_LIST_FILTER)).toBe(all);
    expect(applyListFilter(all, { unread: true, files: false })).toEqual([unread]);
    expect(applyListFilter(all, { unread: false, files: true })).toEqual([files]);
    expect(applyListFilter(all, { unread: true, files: true })).toEqual([]);
  });
  it('keeps a conversation that was read while filtering', () => {
    expect(applyListFilter(all, { unread: true, files: false }, new Set([threadEntryKey(person)]))).toEqual([person, unread]);
  });
});

describe('moving to a group', () => {
  it('lands where the person asked', () => {
    for (const group of ['needsYou', 'people', 'updates', 'lowPriority'] as const) {
      expect(groupAfterMove(person, decisionForGroup(group, { protected: true }), [], now.getTime())).toBe(group);
      expect(groupAfterMove(robot, decisionForGroup(group, { protected: false }), [], now.getTime())).toBe(group);
    }
    expect(groupKeyFor('unsubscribe')).toBe('clear');
  });

  it('treats a standing move to People as "this is a person"', () => {
    const taught = [{ id: 's', senderEmail: robot.senderEmail, section: 'people' as const, createdAt: iso(1) }];
    const decision = decisionForGroup('people', { protected: true });
    expect(decision).toBe('read');
    expect(standingChoiceForMove(robot, decision, groupAfterMove(robot, decision, taught))).toBe('people');
    expect(standingChoiceForMove(person, 'automated', 'updates')).toBe('automated');
    expect(standingOfferForMove(person, 'read', 'people', [])).toBeNull();
    expect(standingOfferForMove(robot, 'people', 'people', [])).toBe('people');
  });

  it('explains who sorted the conversation', () => {
    const placement = { group: 'people' as const, reason: 'Mail from a person' };
    expect(placementExplanation(decide({}), placement)).toEqual({ title: 'Sorted by rules', body: 'Mail from a person.' });
    expect(placementExplanation(decide({ source: 'model' }), placement).title).toBe('Sorted by AI');
    expect(placementExplanation(decide({ source: 'user' }), placement).title).toBe('You moved this here');
    expect(placementExplanation(decide({ source: 'user', reason: SENDER_SECTION_REASON }), placement).title).toBe('Your choice for this sender');
  });
});

describe('selection', () => {
  const order = ['a', 'b', 'c', 'd'];
  it('toggles one row and extends a range', () => {
    expect([...nextSelection(new Set(), order, 'b', null, false)]).toEqual(['b']);
    expect([...nextSelection(new Set(['a']), order, 'c', 'a', true)]).toEqual(['a', 'b', 'c']);
    expect([...nextSelection(new Set(['a', 'b', 'c']), order, 'b', 'a', true)]).toEqual(['c']);
    expect([...nextSelection(new Set(), order, 'b', 'gone', true)]).toEqual(['b']);
  });
});

describe('row content', () => {
  it('shows the AI reason, otherwise the snippet', () => {
    expect(rowPreview(person, { view: 'inbox', decision: decide({ source: 'model', reason: 'Asks about lunch' }) })).toEqual({ text: 'Asks about lunch', byAI: true });
    expect(rowPreview(person, { view: 'inbox', decision: decide({ reason: 'Newsletter' }) })).toEqual({ text: 'Can you join us & bring notes?', byAI: false });
    expect(rowPreview(person, { view: 'inbox', decision: decide({ source: 'model' }) }).byAI).toBe(false);
  });

  it('tells services from people', () => {
    expect(isAutomatedSender(robot)).toBe(true);
    expect(isAutomatedSender(robot, decide({}))).toBe(false);
    expect(isAutomatedSender(person)).toBe(false);
    const sent = { ...person, senderEmail: person.accountId, to: [{ name: 'Ada Lovelace', email: 'Ada@other.example' }] };
    expect(rowAvatarSeed(sent, 'Ada Lovelace')).toBe('ada@other.example');
  });

  it('tags only exceptions', () => {
    const kinds = (thread: MailThread, context: Parameters<typeof rowTags>[1]) => rowTags(thread, context, now).map(tag => tag.kind);
    expect(kinds(person, { view: 'inbox', decision: decide({}) })).toEqual([]);
    expect(kinds(person, { view: 'inbox', decision: decide({ decision: 'event' }) })).toEqual(['invite']);
    expect(kinds({ ...person, subject: 'Security alert' }, { view: 'inbox', decision: decide({ decision: 'read' }) })).toEqual(['security']);
    expect(kinds(robot, { view: 'inbox', decision: decide({ decision: 'later', protected: false }) })).toEqual(['suggested']);
    expect(kinds({ ...person, reminderAt: iso(11) }, { view: 'later' })).toEqual(['snoozed']);
    expect(kinds({ ...person, reminderAt: iso(9) }, { view: 'allMail' })).toEqual([]);
    expect(kinds(person, { view: 'allMail', hasDraft: true, related: true })).toEqual(['draft', 'related']);
    expect(rowTags(person, { view: 'waiting', waiting: { item: null, days: 6, label: '6 days', remindAt: iso(12) } }, now)[0]).toMatchObject({ kind: 'waiting', tone: 'warning' });
  });

  it('shows the invitation time when known', () => {
    const decision = decide({ decision: 'event' });
    expect(rowTags(person, { view: 'inbox', decision }, now)[0].text).toBe('Invitation');
    expect(rowTags(person, { view: 'inbox', decision, inviteAt: new Date(2027, 0, 11, 15) }, now)[0].text).toBe('Tomorrow 15:00');
    expect(rowTags(person, { view: 'inbox', decision, inviteAt: new Date(2027, 0, 25), inviteAllDay: true }, now)[0].text).toBe('Jan 25');
  });

  it('offers the actions that fit where the conversation is', () => {
    expect(rowActions(person, 'inbox', null, now)).toEqual(['archive', 'snooze', 'trash']);
    expect(rowActions({ ...person, labelIds: [] }, 'allMail', null, now)).toEqual(['toInbox', 'snooze', 'trash']);
    expect(rowActions({ ...person, labelIds: ['TRASH'] }, 'trash', null, now)).toEqual(['restore']);
    expect(rowActions({ ...person, labelIds: ['SPAM'] }, 'spam', null, now)).toEqual(['notSpam', 'trash']);
    expect(primaryRowAction({ ...person, reminderAt: iso(11) }, 'later', now)).toBe('unsnooze');
    expect(primaryRowAction({ ...person, labelIds: [] }, 'muted', now)).toBe('unmute');
    expect(rowActions(person, 'waiting', { item: null, days: 1, label: '1 day', remindAt: iso(11) }, now)).toEqual(['stopWaiting']);
  });

  it('marks searched words literally', () => {
    expect(highlightParts('Invoice (Q1) due', ['invoice', '(q1)'])).toEqual([
      { text: 'Invoice', hit: true }, { text: ' ', hit: false }, { text: '(Q1)', hit: true }, { text: ' due', hit: false },
    ]);
  });
});

describe('invitation time on a row', () => {
  const invite = { uid: 'u1', startAt: iso(12, 10), endAt: iso(12, 11), isAllDay: false };
  const event = (patch: Partial<CalendarEvent>) => ({ accountId: person.accountId, iCalUID: 'u1', startAt: invite.startAt, ...patch }) as CalendarEvent;
  it('is shown for an upcoming event the calendar agrees with', () => {
    expect(shownInviteStart(invite, person.accountId, [], now.getTime())?.toISOString()).toBe(invite.startAt);
    expect(shownInviteStart(invite, person.accountId, [event({})], now.getTime())).not.toBeNull();
  });
  it('stays unknown when past, moved or cancelled', () => {
    expect(shownInviteStart(invite, person.accountId, [], Date.parse(iso(13)))).toBeNull();
    expect(shownInviteStart(invite, person.accountId, [event({ startAt: iso(12, 14) })], now.getTime())).toBeNull();
    expect(shownInviteStart(invite, person.accountId, [event({ status: 'cancelled' })], now.getTime())).toBeNull();
  });
});
