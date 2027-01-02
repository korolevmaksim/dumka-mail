import type { CalendarEvent, CalendarEventCreateInput, CalendarEventUpdateInput, CalendarLocalTask, CalendarWorkspaceView, MailThread, ReplyPipelineState } from '../../../shared/types';
import { calendarHeaderTitle, secondaryClockLabel } from './calendarDateLabels';

/** Header title for a view; see `calendarHeaderTitle`. */
export function calendarWorkspaceTitle(anchor: Date, view: CalendarWorkspaceView, weekStartsOn: 0 | 1 = 1): string {
  return calendarHeaderTitle(anchor, view, weekStartsOn);
}

export function restoredCalendarAnchor(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date();
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date : new Date();
}

export function localCalendarDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function resolveCalendarAccountScope(persistedScope: string, accountEmails: string[]): string {
  if (persistedScope === 'unified') return 'unified';
  if (accountEmails.includes(persistedScope)) return persistedScope;
  return accountEmails.length > 0 ? 'unified' : '';
}

export function calendarEventFormKey(mode: 'create' | 'edit', event: CalendarEvent | null, session: number): string {
  return `${mode}:${event?.accountId || 'new'}:${event?.id || 'draft'}:${session}`;
}

/** "14:30 Tokyo" (24-hour) for a second time zone; null when the zone is unknown. */
export function secondaryCalendarTimeLabel(timeZone: string, now: Date = new Date()): string | null {
  return secondaryClockLabel(timeZone, now);
}

export function calendarEventUpdateInput(
  event: CalendarEvent,
  patch: Partial<Pick<CalendarEventUpdateInput, 'startAt' | 'endAt' | 'startDate' | 'endDate'>> = {},
): CalendarEventUpdateInput {
  return {
    eventId: event.id,
    calendarId: event.calendarId,
    summary: event.summary,
    description: event.description,
    location: event.location,
    startAt: patch.startAt || event.startAt,
    endAt: patch.endAt || event.endAt,
    attendees: event.attendees.map(attendee => attendee.email),
    conferenceProvider: 'none',
    recurrence: 'none',
    timeZone: event.timeZone,
    isAllDay: event.isAllDay,
    startDate: patch.startDate || event.startDate,
    endDate: patch.endDate || event.endDate,
    sendUpdates: 'all',
    transparency: event.transparency || 'opaque',
    visibility: event.visibility || 'default',
    colorId: event.colorId,
    reminders: event.reminders || undefined,
    recurringEventId: event.recurringEventId,
    originalStartAt: event.originalStartAt,
    mutationScope: 'single',
    etag: event.etag,
  };
}

export function calendarDuplicateInput(event: CalendarEvent, calendarId: string): CalendarEventCreateInput {
  return {
    calendarId,
    summary: `${event.summary} copy`,
    description: event.description,
    location: event.location,
    startAt: event.startAt,
    endAt: event.endAt,
    attendees: event.attendees.map(attendee => attendee.email),
    conferenceProvider: 'none',
    timeZone: event.timeZone,
    isAllDay: event.isAllDay,
    startDate: event.startDate,
    endDate: event.endDate,
    sendUpdates: 'none',
    transparency: event.transparency || 'opaque',
    visibility: event.visibility || 'default',
    colorId: event.colorId,
    reminders: event.reminders || undefined,
    sourceThreadId: event.sourceThreadId,
    sourceMessageId: event.sourceMessageId,
  };
}

/** Snoozed conversations and reply follow-ups of the accounts in scope, soonest first. */
export function calendarMailTasks(
  threads: readonly MailThread[],
  pipelineItems: readonly ReplyPipelineState[],
  scope: string,
): CalendarLocalTask[] {
  const inScope = (accountId: string) => scope === 'unified' || accountId === scope;
  const reminders: CalendarLocalTask[] = threads
    .filter(thread => inScope(thread.accountId) && thread.reminderAt)
    .map(thread => ({ kind: 'task', id: `reminder:${thread.accountId}:${thread.id}`, accountId: thread.accountId, threadId: thread.id, title: thread.subject, dueAt: thread.reminderAt as string, priority: 50, source: 'threadReminder', status: 'pending' }));
  const pipeline: CalendarLocalTask[] = pipelineItems
    .filter(item => inScope(item.accountId) && (item.dueAt || item.snoozedUntil) && !['resolved', 'suppressed'].includes(item.status))
    .map(item => {
      const thread = threads.find(candidate => candidate.accountId === item.accountId && candidate.id === item.threadId);
      return { kind: 'task', id: `pipeline:${item.accountId}:${item.threadId}`, accountId: item.accountId, threadId: item.threadId, title: thread?.subject || 'Reply follow-up', dueAt: item.dueAt || item.snoozedUntil as string, priority: item.priority, source: 'replyPipeline', status: 'pending' };
    });
  return [...reminders, ...pipeline].sort((left, right) => Date.parse(left.dueAt) - Date.parse(right.dueAt));
}
