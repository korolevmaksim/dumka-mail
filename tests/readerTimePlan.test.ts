import { describe, expect, it } from 'vitest';
import { parseHoldRecords } from '../renderer/src/components/reader/time/holdRecords';
import {
  findHold, freeHoldSlots, holdInput, holdRecord, nextCommitment, overlapsBusy, ownCalendars, planHorizon, resolveHoldForRemoval, unreadCalendars,
  type HoldCalendarSettings,
} from '../renderer/src/components/reader/time/timePlan';
import type { CalendarEvent, CalendarListEntry } from '../shared/types';

const ACCOUNT = 'me@example.test';
// A Friday.
const NOW = new Date(2027, 0, 1, 13, 0);
const at = (hours: number, minutes = 0) => new Date(2027, 0, 1, hours, minutes).toISOString();
const settings: HoldCalendarSettings = {
  availabilityLookaheadDays: 5, availabilityStartTime: '09:00', availabilityEndTime: '17:00', availabilitySlotStepMinutes: 30,
  workingDays: [1, 2, 3, 4, 5], defaultCalendarId: '',
};
const calendar = (id: string, patch: Partial<CalendarListEntry> = {}) => (
  { id, accountId: ACCOUNT, summary: id, accessRole: 'owner', selected: true, ...patch } as CalendarListEntry
);
const event = (patch: Partial<CalendarEvent> = {}) => ({
  id: 'e1', accountId: ACCOUNT, calendarId: 'primary', summary: 'Reply: Plan', startAt: at(14), endAt: at(14, 15),
  isAllDay: false, attendees: [], status: 'confirmed', ...patch,
} as CalendarEvent);

describe('free time for a reply', () => {
  it('fits between what is booked and the deadline', () => {
    const busy = [{ calendarId: 'primary', startAt: at(13), endAt: at(14) }];
    const slots = freeHoldSlots(busy, settings, 15, NOW, new Date(2027, 0, 1, 15, 0));
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      expect(overlapsBusy(busy, slot.startAt, slot.endAt)).toBe(false);
      expect(Date.parse(slot.endAt)).toBeLessThanOrEqual(new Date(2027, 0, 1, 15, 0).getTime());
    }
    expect(freeHoldSlots([{ calendarId: 'primary', startAt: at(13), endAt: at(15) }], settings, 30, NOW, new Date(2027, 0, 1, 15, 0))).toEqual([]);
  });

  it('looks past a deadline that is already over', () => {
    expect(planHorizon(settings, NOW, new Date(2027, 0, 1, 12)).timeMax).toBe(new Date(2027, 0, 6).toISOString());
    expect(planHorizon(settings, NOW, new Date(2027, 0, 1, 15)).timeMax).toBe(at(15));
  });

  it('counts a calendar without an answer as unread, not as free', () => {
    const calendars = [calendar(ACCOUNT, { primary: true }), calendar('team')];
    expect(unreadCalendars({ calendars: [{ id: 'primary' }], busy: [] } as never, calendars)).toEqual(['team']);
    expect(unreadCalendars({ calendars: [{ id: 'primary' }, { id: 'team', errors: ['notFound'] }], busy: [] } as never, calendars)).toEqual(['team']);
    expect(unreadCalendars({ calendars: [{ id: 'primary' }, { id: 'team' }], busy: [] } as never, calendars)).toEqual([]);
  });

  it('uses only writable calendars of the conversation’s account', () => {
    const calendars = [calendar('mine'), calendar('read', { accessRole: 'reader' }), calendar('other', { accountId: 'b@example.test' })];
    expect(ownCalendars(calendars, ACCOUNT).map(entry => entry.id)).toEqual(['mine']);
  });

  it('names the next commitment before the deadline', () => {
    const events = [event({ id: 'late', startAt: at(16), endAt: at(17) }), event({ summary: 'Review' }), event({ accountId: 'b@example.test', startAt: at(13, 30) })];
    expect(nextCommitment(events, ACCOUNT, NOW, new Date(2027, 0, 1, 15))?.summary).toBe('Review');
  });
});

describe('a hold', () => {
  const record = holdRecord(event(), 't1');

  it('has no guests, no meeting link and notifies nobody', () => {
    expect(holdInput({ subject: 'Plan', calendarId: 'primary', startAt: at(14), endAt: at(14, 15), threadId: 't1', messageId: 'm1' })).toMatchObject({
      summary: 'Reply: Plan', attendees: [], conferenceProvider: 'none', sendUpdates: 'none', sourceThreadId: 't1', sourceMessageId: 'm1',
    });
  });

  it('is removed only while it is exactly what was added', () => {
    expect(findHold([event()], record, 'Plan').status).toBe('found');
    expect(findHold([event({ startAt: at(14, 5) })], record, 'Plan').status).toBe('changed');
    expect(findHold([event({ attendees: [{ email: 'jo@example.test' }] as never })], record, 'Plan').status).toBe('changed');
    expect(findHold([event({ calendarId: 'other' })], record, 'Plan').status).toBe('missing');
    expect(findHold([event({ etag: 'v2' })], { ...record, etag: 'v1' }, 'Plan').status).toBe('changed');
    expect(findHold([event({ sourceThreadId: 'other' })], record, 'Plan').status).toBe('changed');
    expect(findHold([event({ id: 'another' })], record, 'Plan').status).toBe('missing');
    expect(findHold([event({ accountId: 'b@example.test' })], record, 'Plan').status).toBe('missing');
  });

  it('created offline is matched after sync only when there is one candidate', () => {
    const offline = { ...record, eventId: 'local-1' };
    expect(findHold([event({ id: 'g1' })], offline, 'Plan').status).toBe('missing');
    expect(findHold([event({ id: 'g1', sourceThreadId: 't1' })], offline, 'Plan').status).toBe('found');
    expect(findHold([event({ id: 'g1', sourceThreadId: 't1' }), event({ id: 'g2', sourceThreadId: 't1' })], offline, 'Plan').status).toBe('missing');
  });

  it('uses the uploaded identity even when Undo still has the original offline record', async () => {
    const offline = { ...record, eventId: 'local-1' };
    const uploaded = event({ id: 'real', sourceThreadId: 't1', etag: 'v1' });
    const result = await resolveHoldForRemoval(offline, 'Plan', async () => [uploaded], async () => [
      { ...uploaded, sourceThreadId: null },
    ]);
    expect(result).toMatchObject({ status: 'found', event: { id: 'real', etag: 'v1' } });
    expect(await resolveHoldForRemoval(offline, 'Plan', async () => [uploaded], async () => [
      { ...uploaded, etag: 'v2' },
    ])).toMatchObject({ status: 'changed' });
    expect(await resolveHoldForRemoval(offline, 'Plan', async () => [], async () => [
      { ...uploaded, id: 'local-new' },
    ])).toMatchObject({ status: 'missing' });
  });

  it('can still cancel a queued creation while disconnected', async () => {
    const local = event({ id: 'local-1', sourceThreadId: 't1', status: 'pending' });
    const result = await resolveHoldForRemoval(holdRecord(local, 't1'), 'Plan',
      async () => [local], async () => { throw new Error('Offline'); });
    expect(result).toMatchObject({ status: 'found', event: { id: 'local-1' } });
  });

  it('ignores damaged saved records', () => {
    expect(parseHoldRecords([record, null, { threadId: 't2' }, 'x'])).toEqual([record]);
    expect(parseHoldRecords({})).toEqual([]);
  });
});
