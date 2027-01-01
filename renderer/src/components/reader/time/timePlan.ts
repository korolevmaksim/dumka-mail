// Time held for a reply: free slots from the account's own calendars and the
// record that lets "Remove hold" delete that one event and nothing else.
import {
  findAvailabilitySlotsFromBusyIntervals,
  type CalendarAvailabilitySlot,
} from '../../../../../shared/calendarAvailability';
import type {
  CalendarBusyInterval,
  CalendarEvent,
  CalendarEventCreateInput,
  CalendarFreeBusyResult,
  CalendarListEntry,
  CalendarSettings,
} from '../../../../../shared/types';

export const HOLD_MINUTES = [15, 30, 60] as const;
const MINUTE = 60_000;
const SLOT_LIMIT = 3;

export type HoldCalendarSettings = Pick<
  CalendarSettings,
  'availabilityLookaheadDays' | 'availabilityStartTime' | 'availabilityEndTime' | 'availabilitySlotStepMinutes' | 'workingDays' | 'defaultCalendarId'
>;

/** The account's calendars it can write to: where the person's own time is. */
export function ownCalendars(calendars: readonly CalendarListEntry[], accountId: string): CalendarListEntry[] {
  return calendars.filter(calendar => calendar.accountId === accountId && !calendar.deleted
    && (calendar.primary || calendar.selected) && (calendar.accessRole === 'owner' || calendar.accessRole === 'writer'));
}

export function holdCalendarId(calendars: readonly CalendarListEntry[], settings: Pick<HoldCalendarSettings, 'defaultCalendarId'>): string {
  return (calendars.find(calendar => calendar.id === settings.defaultCalendarId) ?? calendars.find(calendar => calendar.primary))?.id ?? 'primary';
}

export function blocksTime(event: CalendarEvent): boolean {
  return event.status !== 'cancelled' && event.transparency !== 'transparent' && event.selfResponseStatus !== 'declined';
}

/** Names of own calendars whose availability could not be read; a slot must not be offered as free then. */
export function unreadCalendars(result: CalendarFreeBusyResult, calendars: readonly CalendarListEntry[]): string[] {
  const failed = new Set(result.calendars.filter(calendar => calendar.errors?.length).map(calendar => calendar.id.toLowerCase()));
  const answered = new Set(result.calendars.map(calendar => calendar.id.toLowerCase()));
  return calendars
    .filter(calendar => {
      const ids = calendar.primary ? [calendar.id.toLowerCase(), 'primary'] : [calendar.id.toLowerCase()];
      return ids.some(id => failed.has(id)) || !ids.some(id => answered.has(id));
    })
    .map(calendar => calendar.summary);
}

/** Events created here while offline are not in Google's answer yet. */
export function pendingBusy(events: readonly CalendarEvent[], accountId: string): CalendarBusyInterval[] {
  return events
    .filter(event => event.accountId === accountId && event.id.startsWith('local-') && blocksTime(event))
    .map(({ calendarId, startAt, endAt }) => ({ calendarId, startAt, endAt }));
}

export function planHorizon(settings: HoldCalendarSettings, now: Date, deadline: Date | null): { timeMin: string; timeMax: string } {
  const days = Math.max(1, Math.floor(settings.availabilityLookaheadDays || 5));
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const useDeadline = deadline && deadline > now && deadline < end;
  return { timeMin: now.toISOString(), timeMax: (useDeadline ? deadline : end).toISOString() };
}

export function freeHoldSlots(
  busy: readonly CalendarBusyInterval[],
  settings: HoldCalendarSettings,
  minutes: number,
  now: Date,
  deadline: Date | null,
): CalendarAvailabilitySlot[] {
  const limit = deadline && deadline > now ? deadline.getTime() : Number.POSITIVE_INFINITY;
  const step = Math.min(30, Math.max(15, minutes));
  const working = settings.workingDays?.length ? new Set(settings.workingDays) : null;
  return findAvailabilitySlotsFromBusyIntervals(
    [...busy],
    { ...settings, defaultMeetingDurationMinutes: minutes, availabilitySlotStepMinutes: step },
    now,
    1000,
  )
    .filter(slot => Date.parse(slot.startAt) >= now.getTime() && Date.parse(slot.endAt) <= limit)
    .filter(slot => !working || working.has(new Date(slot.startAt).getDay()))
    .slice(0, SLOT_LIMIT);
}

export function overlapsBusy(busy: readonly CalendarBusyInterval[], startAt: string, endAt: string): boolean {
  return busy.some(interval => Date.parse(interval.startAt) < Date.parse(endAt) && Date.parse(interval.endAt) > Date.parse(startAt));
}

export function holdTitle(subject: string): string {
  return `Reply: ${subject.trim() || '(no subject)'}`;
}

/** A hold never has guests, a meeting link or notifications to other people. */
export function holdInput(input: {
  subject: string; calendarId: string; startAt: string; endAt: string; threadId: string; messageId: string | null;
}): CalendarEventCreateInput {
  return {
    calendarId: input.calendarId,
    summary: holdTitle(input.subject),
    startAt: input.startAt,
    endAt: input.endAt,
    attendees: [],
    conferenceProvider: 'none',
    recurrence: 'none',
    isAllDay: false,
    sendUpdates: 'none',
    transparency: 'opaque',
    sourceThreadId: input.threadId,
    sourceMessageId: input.messageId,
  };
}

/** Kept after a restart. No mail text: only what identifies the event. */
export interface HoldRecord {
  accountId: string;
  threadId: string;
  calendarId: string;
  eventId: string;
  etag?: string;
  startAt: string;
  endAt: string;
}

export function holdRecord(event: CalendarEvent, threadId: string): HoldRecord {
  const { accountId, calendarId, id, startAt, endAt } = event;
  return { accountId, threadId, calendarId, eventId: id, startAt, endAt, etag: event.etag ?? undefined };
}

function sameMoment(a: string, b: string): boolean {
  return Date.parse(a) === Date.parse(b);
}

/** True only while the event is still exactly what was approved. */
export function isUntouchedHold(event: CalendarEvent, record: HoldRecord, subject: string): boolean {
  return event.accountId === record.accountId
    && event.calendarId === record.calendarId
    && (!record.etag || event.etag === record.etag)
    && (!event.sourceThreadId || event.sourceThreadId === record.threadId)
    && sameMoment(event.startAt, record.startAt)
    && sameMoment(event.endAt, record.endAt)
    && event.summary === holdTitle(subject)
    && event.attendees.length === 0
    && !event.isAllDay
    && !event.recurringEventId
    && !event.recurrenceRules?.length
    && !event.description?.trim()
    && !event.location?.trim()
    && !event.conferenceUrl;
}

export type HoldLookup =
  | { status: 'found'; event: CalendarEvent }
  | { status: 'changed'; event: CalendarEvent }
  | { status: 'missing' };

/**
 * The event behind a record. One created offline gets a new id once it reaches
 * Google; it is taken only when a single untouched event matches.
 */
export function findHold(events: readonly CalendarEvent[], record: HoldRecord, subject: string): HoldLookup {
  const own = events.filter(event => event.accountId === record.accountId && event.calendarId === record.calendarId && event.status !== 'cancelled');
  const exact = own.find(event => event.id === record.eventId);
  if (exact) return { status: isUntouchedHold(exact, record, subject) ? 'found' : 'changed', event: exact };
  if (!record.eventId.startsWith('local-')) return { status: 'missing' };
  const matches = own.filter(event => !event.id.startsWith('local-') && isUntouchedHold(event, record, subject)
    && event.sourceThreadId === record.threadId);
  return matches.length === 1 ? { status: 'found', event: matches[0] } : { status: 'missing' };
}

/** The next thing on the calendar before the deadline, from what is already cached. */
export function nextCommitment(events: readonly CalendarEvent[], accountId: string, now: Date, until: Date): CalendarEvent | null {
  return events
    .filter(event => event.accountId === accountId && !event.isAllDay && blocksTime(event)
      && Date.parse(event.endAt) > now.getTime() && Date.parse(event.startAt) < until.getTime())
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0] ?? null;
}

export function withinMinutes(startAt: string, endAt: string, margin = 1): { startAt: string; endAt: string } {
  return {
    startAt: new Date(Date.parse(startAt) - margin * MINUTE).toISOString(),
    endAt: new Date(Date.parse(endAt) + margin * MINUTE).toISOString(),
  };
}

/** Undo can outlive the reader. A queued creation may already have a Google ID
 * even if the original renderer and its toast still hold the local event. */
export async function resolveHoldForRemoval(
  record: HoldRecord,
  subject: string,
  list: (accountId: string, startAt: string, endAt: string) => Promise<CalendarEvent[]>,
  sync: (accountId: string, range: { startAt: string; endAt: string }) => Promise<CalendarEvent[]>,
): Promise<HoldLookup> {
  const range = withinMinutes(record.startAt, record.endAt);
  let current = record;
  if (record.eventId.startsWith('local-')) {
    const events = await list(record.accountId, range.startAt, range.endAt);
    const cached = findHold(events, record, subject);
    if (cached.status === 'changed') return cached;
    if (cached.status === 'found') {
      if (cached.event.id === record.eventId) return cached;
      current = holdRecord(cached.event, record.threadId);
    }
  }
  return findHold(await sync(record.accountId, range), current, subject);
}
