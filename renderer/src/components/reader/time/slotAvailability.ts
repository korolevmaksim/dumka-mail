// Free or busy at a proposed time, and the strip of the day around an
// invitation. Only what was really read from the account's calendar is used.
import { eventBlocksAvailability, findCalendarConflicts } from '../../../../../shared/calendarAvailability';
import { formatDay, formatEventWhen, formatWeekdayDay } from '../../../../../shared/dateFormat';
import type { CalendarEvent, CalendarInvite, CalendarListEntry } from '../../../../../shared/types';
import { ownCalendars } from './timePlan';

export interface TimeRange { startAt: string; endAt: string }

export type SlotAvailability =
  | { status: 'unknown' }
  | { status: 'free' }
  | { status: 'busy'; event: CalendarEvent; more: number };

const HOUR = 3_600_000;

function startOfDay(date: Date, add = 0): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + add);
}

/** Whole days around the given times. */
export function daysAround(times: ReadonlyArray<{ start: Date; end: Date }>): TimeRange | null {
  if (times.length === 0) return null;
  const first = new Date(Math.min(...times.map(time => time.start.getTime())));
  const last = new Date(Math.max(...times.map(time => time.end.getTime())));
  return { startAt: startOfDay(first).toISOString(), endAt: startOfDay(last, 1).toISOString() };
}

/**
 * Events on the calendars that hold the person's own time. Subscribed
 * calendars (holidays, a colleague's) do not make them busy.
 */
export function ownEvents(events: readonly CalendarEvent[], calendars: readonly CalendarListEntry[], accountId: string): CalendarEvent[] {
  const known = calendars.filter(calendar => calendar.accountId === accountId);
  const own = new Set(ownCalendars(known, accountId).map(calendar => calendar.id));
  return events.filter(event => event.accountId === accountId
    && (known.length === 0 || own.has(event.calendarId) || event.calendarId === 'primary'));
}

export function covers(range: TimeRange | null, start: Date, end: Date): boolean {
  return range !== null && Date.parse(range.startAt) <= start.getTime() && Date.parse(range.endAt) >= end.getTime();
}

/** `loaded` is the range read from the calendar; outside it nothing is claimed. */
export function slotAvailability(events: CalendarEvent[], loaded: TimeRange | null, start: Date, end: Date): SlotAvailability {
  if (!covers(loaded, start, end)) return { status: 'unknown' };
  const conflicts = findCalendarConflicts(events, start.toISOString(), end.toISOString());
  return conflicts.length === 0 ? { status: 'free' } : { status: 'busy', event: conflicts[0].event, more: conflicts.length - 1 };
}

// --- Invitations -----------------------------------------------------------------

type When = Pick<CalendarInvite, 'isAllDay' | 'startAt' | 'endAt' | 'startDate' | 'endDate'>;

function dateOnly(value: string | null | undefined, fallback: string): Date {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(fallback);
}

export function inviteStart(invite: When): Date {
  return invite.isAllDay ? dateOnly(invite.startDate, invite.startAt) : new Date(invite.startAt);
}

/** "Jan" and "14" for the date block. */
export function inviteDateBlock(invite: When): { month: string; day: string } | null {
  const start = inviteStart(invite);
  if (Number.isNaN(start.getTime())) return null;
  const [month, day] = formatDay(start, start).split(' ');
  return { month, day };
}

/** "Thu, Nov 12, 14:00–14:45" or "Fri, Nov 13 · All day". An all-day end is exclusive. */
export function inviteWhen(invite: When, now: Date = new Date()): string {
  if (!invite.isAllDay) return formatEventWhen(invite.startAt, invite.endAt, now);
  const start = inviteStart(invite);
  const last = new Date(dateOnly(invite.endDate, invite.endAt).getTime() - 1);
  if (Number.isNaN(last.getTime()) || last <= start || last.toDateString() === start.toDateString()) return `${formatWeekdayDay(start, now)} · All day`;
  return `${formatWeekdayDay(start, now)} – ${formatWeekdayDay(last, now)} · All day`;
}

const REPEATS: Record<string, [string, string]> = {
  DAILY: ['Daily', 'days'], WEEKLY: ['Weekly', 'weeks'], MONTHLY: ['Monthly', 'months'], YEARLY: ['Yearly', 'years'],
};

export function inviteRepeat(rules: readonly string[] | undefined): string | null {
  const rule = rules?.find(entry => /FREQ=/i.test(entry));
  if (!rule) return null;
  const repeat = REPEATS[(/FREQ=(\w+)/i.exec(rule)?.[1] || '').toUpperCase()];
  if (!repeat) return 'Repeats';
  const every = Number(/INTERVAL=(\d+)/i.exec(rule)?.[1] || 1);
  return every > 1 ? `Every ${every} ${repeat[1]}` : repeat[0];
}

export interface StripBlock { key: string; title: string; left: number; width: number }
export interface DayStrip { range: TimeRange; ticks: Date[]; event: StripBlock; others: StripBlock[] }

/** Four hours or more around a timed event; null for all-day and very long events. */
export function stripRange(invite: When): TimeRange | null {
  if (invite.isAllDay) return null;
  const start = new Date(invite.startAt);
  const end = new Date(invite.endAt);
  const length = end.getTime() - start.getTime();
  if (!(length > 0) || length > 10 * HOUR) return null;
  const from = new Date(start);
  from.setMinutes(0, 0, 0);
  const needed = Math.max(4, Math.ceil((end.getTime() - from.getTime()) / HOUR) + 2);
  const step = Math.ceil(needed / 6);
  const hours = Math.ceil(needed / step) * step;
  const begin = from.getTime() - HOUR;
  return { startAt: new Date(begin).toISOString(), endAt: new Date(begin + hours * HOUR).toISOString() };
}

export function dayStrip(invite: CalendarInvite, others: readonly CalendarEvent[]): DayStrip | null {
  const range = stripRange(invite);
  if (!range) return null;
  const from = Date.parse(range.startAt);
  const to = Date.parse(range.endAt);
  const block = (key: string, title: string, startAt: string, endAt: string): StripBlock => {
    const a = Math.max(from, Date.parse(startAt));
    const b = Math.min(to, Date.parse(endAt));
    return { key, title: title.trim() || '(no title)', left: ((a - from) / (to - from)) * 100, width: ((b - a) / (to - from)) * 100 };
  };
  const count = Math.round((to - from) / HOUR);
  const step = Math.ceil(count / 6);
  return {
    range,
    ticks: Array.from({ length: Math.ceil(count / step) }, (_, index) => new Date(from + index * step * HOUR)),
    event: block('invite', invite.summary, invite.startAt, invite.endAt),
    others: others
      .filter(event => !event.isAllDay && eventBlocksAvailability(event) && Date.parse(event.startAt) < to && Date.parse(event.endAt) > from)
      .map(event => block(`${event.calendarId}:${event.id}`, event.summary, event.startAt, event.endAt)),
  };
}
