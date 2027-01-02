import { afterEach, describe, expect, it } from 'vitest';
import { calendarWasRead, dropCalendarReads, eventCheckSpan, forgetCalendarReads, noteCalendarRead, wholeDays } from '../renderer/src/lib/calendarReads';

const A = 'a@example.test';
const at = (day: number, hour = 0) => new Date(2027, 0, day, hour).toISOString();
const week = { startAt: at(4), endAt: at(11) };
const slot = { startAt: at(5, 10), endAt: at(5, 11) };

afterEach(() => forgetCalendarReads());

describe('calendar reads', () => {
  it('knows only what was read lately for that account', () => {
    noteCalendarRead(A, week, 0);
    expect(calendarWasRead(A, slot, 1000)).toBe(true);
    expect(calendarWasRead('b@example.test', slot, 1000)).toBe(false);
    expect(calendarWasRead(A, { startAt: at(20, 10), endAt: at(20, 11) }, 1000)).toBe(false);
    expect(calendarWasRead(A, { startAt: at(10, 23), endAt: at(11, 1) }, 1000)).toBe(false);
    expect(calendarWasRead(A, slot, 60 * 60_000)).toBe(false);
  });

  it('forgets a time whose later read failed', () => {
    noteCalendarRead(A, week, 0);
    dropCalendarReads(A, wholeDays(slot));
    expect(calendarWasRead(A, slot, 1000)).toBe(false);
  });

  it('covers every occurrence of a repeating event', () => {
    noteCalendarRead(A, week, 0);
    expect(eventCheckSpan(slot, 'none')).toEqual(slot);
    const weekly = eventCheckSpan(slot, 'weekly')!;
    expect(Date.parse(weekly.endAt)).toBeGreaterThan(Date.parse(at(60)));
    expect(calendarWasRead(A, weekly, 1000)).toBe(false);
  });

  it('reads whole days', () => {
    expect(wholeDays(slot)).toEqual({ startAt: at(5), endAt: at(6) });
    expect(wholeDays({ startAt: at(5, 23), endAt: at(6) })).toEqual({ startAt: at(5), endAt: at(6) });
  });
});
