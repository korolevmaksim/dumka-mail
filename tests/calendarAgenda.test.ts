import { describe, expect, it } from 'vitest';
import {
  agendaAccounts, agendaDayTitle, agendaEventTime, agendaLoadRange, dayTimeline, layoutTimeline, parseAgendaDay, proposalAvailability,
  timelineFocusMinute, upcomingAgendaDateTimeLabel, upcomingEventsWith, visibleAgendaEvents,
} from '../renderer/src/lib/calendarAgenda';
import type { CalendarEvent, CalendarListEntry } from '../shared/types';

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'event-1',
    accountId: 'me@example.com',
    calendarId: 'primary',
    summary: 'Planning call',
    startAt: new Date(2026, 6, 2, 14, 0).toISOString(),
    endAt: new Date(2026, 6, 2, 14, 30).toISOString(),
    isAllDay: false,
    attendees: [],
    updatedAt: '2026-07-01T10:00:00.000Z',
    ...overrides,
  };
}

const NOW = new Date(2026, 6, 1, 9, 0);

describe('calendar agenda labels', () => {
  it('uses the shared 24-hour vocabulary for timed events', () => {
    const label = upcomingAgendaDateTimeLabel(makeEvent(), NOW);

    expect(label).toBe('Thu, Jul 2 · 14:00–14:30');
    expect(label).not.toMatch(/[AP]M/);
  });

  it('labels all-day events without a time range', () => {
    const event = makeEvent({ isAllDay: true, startDate: '2026-07-02', endDate: '2026-07-03' });

    expect(agendaEventTime(event, NOW)).toBe('All day');
    expect(upcomingAgendaDateTimeLabel(event, NOW)).toBe('Thu, Jul 2 · All day');
  });
});

const at = (h: number, m = 0, d = 2) => new Date(2026, 6, d, h, m).toISOString();
const DAY = new Date(2026, 6, 2);

describe('agenda scope', () => {
  const cal = (accountId: string, id: string) => ({ id, accountId, selected: true }) as CalendarListEntry;
  it('respects the account scope and hidden calendars', () => {
    const events = [makeEvent(), makeEvent({ id: 'h', calendarId: 'hidden' }), makeEvent({ id: 'o', accountId: 'o@example.com' })];
    const cals = [cal('me@example.com', 'primary'), cal('me@example.com', 'hidden'), cal('o@example.com', 'primary')];
    const all = [{ email: 'me@example.com' }, { email: 'o@example.com' }];
    const one = agendaAccounts({ id: 'me@example.com', email: 'me@example.com' }, all);
    expect(visibleAgendaEvents(events, cals, ['me@example.com:hidden'], one).map(e => e.id)).toEqual(['event-1']);
    expect(visibleAgendaEvents(events, cals, [], agendaAccounts({ id: 'unified', email: 'unified' }, all))).toHaveLength(3);
  });

  it('lists coming events with a person once per series', () => {
    const guests = [{ email: 'Ann@x.test' }];
    const events = [
      makeEvent({ id: 'past', attendees: guests, startAt: at(8, 0, 1), endAt: at(8, 30, 1) }),
      makeEvent({ id: 'r2', attendees: guests, recurringEventId: 'r', startAt: at(10, 0, 3), endAt: at(11, 0, 3) }),
      makeEvent({ id: 'r1', attendees: guests, recurringEventId: 'r' }),
      makeEvent({ id: 'org', organizerEmail: 'ann@x.test', startAt: at(9), endAt: at(10) }),
      makeEvent({ id: 'no', attendees: guests, selfResponseStatus: 'declined' }),
      makeEvent({ id: 'other' }),
    ];
    expect(upcomingEventsWith(events, 'ann@x.test', NOW.getTime()).map(e => e.id)).toEqual(['org', 'r1']);
  });
});

describe('day timeline', () => {
  it('reads days and names them', () => {
    expect(parseAgendaDay('2026-07-02')).toEqual(DAY);
    expect(parseAgendaDay('nonsense')).toBeNull();
    expect(agendaDayTitle(DAY, NOW)).toBe('Tomorrow, Thu, Jul 2');
    const range = agendaLoadRange(DAY);
    expect(Date.parse(range.startAt)).toBeLessThanOrEqual(DAY.getTime());
    expect(Date.parse(range.endAt)).toBeGreaterThan(DAY.getTime());
  });

  it('puts overlapping blocks side by side', () => {
    const blocks = layoutTimeline([
      { item: 'a', start: 600, end: 660 }, { item: 'b', start: 630, end: 700 }, { item: 'c', start: 670, end: 720 }, { item: 'd', start: 800, end: 860 },
    ]);
    expect(blocks.map(b => [b.item, b.column, b.columns])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 2], ['d', 0, 1]]);
  });

  it('loads the whole of a proposal that crosses into the next week', () => {
    const saturday = new Date(2026, 6, 4);
    const slot = { startAt: at(23, 0, 4), endAt: at(1, 0, 5) };
    const range = agendaLoadRange(saturday, slot);
    expect(Date.parse(range.endAt)).toBeGreaterThanOrEqual(Date.parse(slot.endAt));
    expect(range.key).not.toBe(agendaLoadRange(saturday).key);
    expect(agendaLoadRange(DAY, slot)).toEqual(agendaLoadRange(DAY));
  });

  it('places a proposal and reports what it overlaps', () => {
    const events = [makeEvent(), makeEvent({ id: 'free', transparency: 'transparent' }),
      makeEvent({ id: 'all', isAllDay: true, startDate: '2026-07-02', endDate: '2026-07-03', transparency: 'transparent' })];
    const slot = { startAt: at(14, 15), endAt: at(15) };
    const day = dayTimeline(events, DAY, slot);
    expect(day.allDay.map(e => e.id)).toEqual(['all']);
    expect(day.blocks).toHaveLength(3);
    expect(proposalAvailability(events, slot, 'ready')).toEqual({ status: 'busy', conflicts: [events[0]] });
    expect(timelineFocusMinute(day.blocks, 600)).toBe(855);
    expect(proposalAvailability(events, { startAt: at(14, 0, 3), endAt: at(15, 0, 3) }, 'ready')).toEqual({ status: 'free' });
  });

  it('counts busy all-day and multi-day events', () => {
    const slot = { startAt: at(14), endAt: at(15) };
    const away = makeEvent({ isAllDay: true, startDate: '2026-07-02', endDate: '2026-07-03', startAt: at(0), endAt: at(0, 0, 3) });
    const trip = makeEvent({ startAt: at(9, 0, 1), endAt: at(18, 0, 3) });
    for (const event of [away, trip]) expect(proposalAvailability([event], slot, 'ready')).toEqual({ status: 'busy', conflicts: [event] });
  });

  it('claims a free time only after the calendar was read', () => {
    const slot = { startAt: at(9), endAt: at(10) };
    expect(proposalAvailability([makeEvent()], slot, 'loading')).toEqual({ status: 'checking' });
    expect(proposalAvailability([makeEvent()], slot, 'missing')).toEqual({ status: 'unknown' });
  });

  it('does not count an invitation as its own conflict', () => {
    const slot = { startAt: at(14), endAt: at(14, 30), title: 'Planning call' };
    expect(proposalAvailability([makeEvent()], slot, 'ready')).toEqual({ status: 'free' });
    expect(dayTimeline([makeEvent()], DAY, slot).blocks).toHaveLength(1);
  });

  it('clips an event that crosses midnight', () => {
    const day = dayTimeline([makeEvent({ startAt: at(23), endAt: at(1, 0, 3) })], DAY, null);
    expect(day.blocks[0]).toMatchObject({ start: 1380, end: 1440 });
  });
});
