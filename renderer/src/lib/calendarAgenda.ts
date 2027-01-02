import type { Account, CalendarEvent, CalendarListEntry } from '../../../shared/types';
import { findCalendarConflicts } from '../../../shared/calendarAvailability';
import { addCalendarDays, calendarDateKey, calendarEventsForDate, filterCalendarEvents, startOfCalendarDay } from '../../../shared/calendarWorkspace';
import { formatTimeRange, formatWeekdayDay } from '../../../shared/dateFormat';

/** "14:00–14:45", or "All day". Uses the app's shared 24-hour vocabulary. */
export function agendaEventTime(event: CalendarEvent, now: Date = new Date()): string {
  if (event.isAllDay) return 'All day';
  return formatTimeRange(event.startAt, event.endAt, now);
}

export function agendaEventStart(event: CalendarEvent): Date {
  return event.isAllDay && event.startDate ? new Date(`${event.startDate}T00:00:00`) : new Date(event.startAt);
}

function agendaEventEnd(event: CalendarEvent): Date {
  return event.isAllDay && event.endDate ? new Date(`${event.endDate}T00:00:00`) : new Date(event.endAt);
}

/** "Thu, Nov 12 · 14:00–14:45" */
export function upcomingAgendaDateTimeLabel(event: CalendarEvent, now: Date = new Date()): string {
  return `${formatWeekdayDay(agendaEventStart(event), now)} · ${agendaEventTime(event, now)}`;
}

const lower = (value: string | null | undefined) => (value || '').trim().toLowerCase();

/** Accounts whose calendar the active scope shows. */
export function agendaAccounts(active: Pick<Account, 'id' | 'email'> | null, accounts: readonly Pick<Account, 'email'>[]): string[] {
  if (!active) return [];
  return active.id === 'unified' ? accounts.map(account => account.email) : [active.email];
}

/** Events of these accounts on calendars the person has not hidden. */
export function visibleAgendaEvents(
  events: readonly CalendarEvent[], calendars: readonly CalendarListEntry[], hidden: readonly string[] | undefined, accountIds: readonly string[],
): CalendarEvent[] {
  const scope = new Set(accountIds.map(lower));
  return filterCalendarEvents(
    events.filter(event => scope.has(lower(event.accountId))),
    calendars.filter(calendar => scope.has(lower(calendar.accountId))),
    [...(hidden ?? [])], '',
  );
}

/** Coming events this person attends or organizes, one per recurring series. */
export function upcomingEventsWith(events: readonly CalendarEvent[], email: string, now: number, limit = 3): CalendarEvent[] {
  const who = lower(email);
  if (!who) return [];
  const seen = new Set<string>();
  return events
    .filter(event => event.status !== 'cancelled' && event.selfResponseStatus !== 'declined' && agendaEventEnd(event).getTime() > now
      && (lower(event.organizerEmail) === who
        || event.attendees.some(guest => lower(guest.email) === who && guest.responseStatus !== 'declined')))
    .sort((a, b) => agendaEventStart(a).getTime() - agendaEventStart(b).getTime())
    .filter(event => {
      const series = event.recurringEventId || `${event.iCalUID || event.summary}|${event.startAt}`;
      if (seen.has(series)) return false;
      seen.add(series);
      return true;
    })
    .slice(0, limit);
}

/** A day given as "2027-01-21" (local) or as a full timestamp. */
export function parseAgendaDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : startOfCalendarDay(date);
}

/** "Today, Thu, Nov 12" */
export function agendaDayTitle(day: Date, now: Date = new Date()): string {
  const key = calendarDateKey(day);
  const today = startOfCalendarDay(now);
  const name = key === calendarDateKey(today) ? 'Today'
    : key === calendarDateKey(addCalendarDays(today, 1)) ? 'Tomorrow'
      : key === calendarDateKey(addCalendarDays(today, -1)) ? 'Yesterday' : '';
  return name ? `${name}, ${formatWeekdayDay(day, now)}` : formatWeekdayDay(day, now);
}

/**
 * The week loaded around a day, so stepping through days does not fetch each
 * one. A proposed time that reaches past the week widens it.
 */
export function agendaLoadRange(day: Date, slot: TimeSlot | null = null): { key: string; startAt: string; endAt: string } {
  let start = startOfCalendarDay(day);
  start.setDate(start.getDate() - start.getDay());
  let end = addCalendarDays(start, 7);
  if (slot && slotOnDay(slot, day)) {
    const from = startOfCalendarDay(new Date(slot.startAt));
    const to = addCalendarDays(startOfCalendarDay(new Date(slot.endAt)), 1);
    if (from < start) start = from;
    if (to > end) end = to;
  }
  return { key: `${calendarDateKey(start)}/${calendarDateKey(end)}`, startAt: start.toISOString(), endAt: end.toISOString() };
}

// --- One day's timeline ------------------------------------------------------------

export interface TimeSlot { startAt: string; endAt: string }

export interface TimelineBlock<T> {
  item: T;
  /** Minutes from midnight, clipped to the day. */
  start: number;
  end: number;
  column: number;
  columns: number;
}

const DAY_MINUTES = 1440;
/** Short events are drawn this tall, so they need that much room. */
export const MIN_BLOCK_MINUTES = 25;

function minuteOfDay(at: number, day: Date): number {
  const from = startOfCalendarDay(day).getTime();
  const to = addCalendarDays(new Date(from), 1).getTime();
  if (at <= from) return 0;
  if (at >= to) return DAY_MINUTES;
  // Wall-clock minutes, so the grid stays right on a day the clocks change.
  const date = new Date(at);
  return date.getHours() * 60 + date.getMinutes();
}

export function slotOnDay(slot: TimeSlot, day: Date): { start: number; end: number } | null {
  const from = Date.parse(slot.startAt);
  const to = Date.parse(slot.endAt);
  const dayStart = startOfCalendarDay(day).getTime();
  const dayEnd = addCalendarDays(new Date(dayStart), 1).getTime();
  if (!(to > from) || to <= dayStart || from >= dayEnd) return null;
  const start = minuteOfDay(from, day);
  return { start, end: Math.max(start + 1, minuteOfDay(to, day)) };
}

/** Side-by-side columns for overlapping blocks; every block of a cluster shares its column count. */
export function layoutTimeline<T>(items: ReadonlyArray<{ item: T; start: number; end: number }>): TimelineBlock<T>[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const result: TimelineBlock<T>[] = [];
  let cluster: TimelineBlock<T>[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const block of cluster) block.columns = ends.length;
    result.push(...cluster);
    cluster = [];
    ends = [];
  };
  for (const entry of sorted) {
    const end = Math.max(entry.end, entry.start + MIN_BLOCK_MINUTES);
    if (ends.length && ends.every(taken => taken <= entry.start)) close();
    let column = ends.findIndex(taken => taken <= entry.start);
    if (column < 0) column = ends.length;
    ends[column] = end;
    cluster.push({ ...entry, column, columns: 1 });
  }
  close();
  return result;
}

export type TimelineItem<P> = { kind: 'event'; event: CalendarEvent } | { kind: 'proposal'; proposal: P };

export interface DayTimeline<P> {
  allDay: CalendarEvent[];
  blocks: TimelineBlock<TimelineItem<P>>[];
}

type Proposal = TimeSlot & { title?: string };

/** The proposal itself, when it is already in the calendar. */
const isProposal = (event: CalendarEvent, proposal: Proposal | null) => Boolean(proposal?.title) && lower(event.summary) === lower(proposal?.title)
  && Date.parse(event.startAt) === Date.parse(proposal?.startAt ?? '') && Date.parse(event.endAt) === Date.parse(proposal?.endAt ?? '');

export type ProposalAvailability =
  | { status: 'checking' | 'unknown' | 'free' }
  | { status: 'busy'; conflicts: CalendarEvent[] };

/**
 * Whether the proposed time is free. Every busy event counts, all-day and
 * multi-day ones too. Free is claimed only after the calendar was read.
 */
export function proposalAvailability(ownEvents: readonly CalendarEvent[], proposal: Proposal, read: 'loading' | 'ready' | 'missing'): ProposalAvailability {
  const conflicts = findCalendarConflicts(ownEvents.filter(event => !isProposal(event, proposal)), proposal.startAt, proposal.endAt)
    .map(conflict => conflict.event);
  if (conflicts.length > 0) return { status: 'busy', conflicts };
  return { status: read === 'ready' ? 'free' : read === 'loading' ? 'checking' : 'unknown' };
}

export function dayTimeline<P extends Proposal>(events: readonly CalendarEvent[], day: Date, proposal: P | null): DayTimeline<P> {
  // An invitation already in the calendar is drawn once, as the proposal.
  const ofDay = calendarEventsForDate([...events], day).filter(event => !isProposal(event, proposal));
  const spans = (event: CalendarEvent) => event.isAllDay || Date.parse(event.endAt) - Date.parse(event.startAt) >= 86_400_000;
  const items: Array<{ item: TimelineItem<P>; start: number; end: number }> = [];
  for (const event of ofDay) {
    const slot = spans(event) ? null : slotOnDay(event, day);
    if (slot) items.push({ item: { kind: 'event', event }, ...slot });
  }
  const proposed = proposal ? slotOnDay(proposal, day) : null;
  if (proposal && proposed) items.push({ item: { kind: 'proposal', proposal }, ...proposed });
  return { allDay: ofDay.filter(spans), blocks: layoutTimeline(items) };
}

/** The minute the timeline opens at: the proposal, else now, else the first event. */
export function timelineFocusMinute(blocks: ReadonlyArray<TimelineBlock<TimelineItem<unknown>>>, nowMinute: number | null): number {
  const proposal = blocks.find(block => block.item.kind === 'proposal');
  if (proposal) return proposal.start;
  if (nowMinute !== null) return nowMinute;
  return blocks[0]?.start ?? 8 * 60;
}
