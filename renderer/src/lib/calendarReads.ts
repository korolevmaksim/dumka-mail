// Which stretches of each account's calendar were read successfully lately.
// Saved events alone do not show that a time is free.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { expandCalendarCreateOccurrences } from '../../../shared/calendarAvailability';
import { addCalendarDays, startOfCalendarDay } from '../../../shared/calendarWorkspace';
import type { CalendarEventRecurrence } from '../../../shared/types';

export interface CalendarSpan { startAt: string; endAt: string }

const FRESH_MS = 10 * 60_000;
const LIMIT = 60;
const DELAY_MS = 300;

let reads: Array<{ accountId: string; start: number; end: number; at: number }> = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function noteCalendarRead(accountId: string, span: CalendarSpan, now = Date.now()) {
  reads = [{ accountId, start: Date.parse(span.startAt), end: Date.parse(span.endAt), at: now }, ...reads].slice(0, LIMIT);
  changed();
}

/** A failed read leaves what was known about that time in doubt. */
export function dropCalendarReads(accountId: string, span: CalendarSpan) {
  const start = Date.parse(span.startAt);
  const end = Date.parse(span.endAt);
  reads = reads.filter(read => read.accountId !== accountId || read.end <= start || read.start >= end);
  changed();
}

export function forgetCalendarReads() {
  reads = [];
  changed();
}

export function calendarWasRead(accountId: string, span: CalendarSpan, now = Date.now()): boolean {
  const start = Date.parse(span.startAt);
  const end = Date.parse(span.endAt);
  return reads.some(read => read.accountId === accountId && now - read.at < FRESH_MS && read.start <= start && read.end >= end);
}

/** From the first occurrence of an event to the end of the last one checked for overlaps. */
export function eventCheckSpan(times: CalendarSpan, recurrence: CalendarEventRecurrence): CalendarSpan | null {
  const occurrences = expandCalendarCreateOccurrences(times.startAt, times.endAt, recurrence, { horizonDays: 90, maxOccurrences: 24 });
  if (occurrences.length === 0) return null;
  return { startAt: occurrences[0].startAt, endAt: occurrences[occurrences.length - 1].endAt };
}

/** Whole days around a span, so moving an event within a day reads nothing again. */
export function wholeDays(span: CalendarSpan): CalendarSpan {
  return {
    startAt: startOfCalendarDay(new Date(span.startAt)).toISOString(),
    endAt: addCalendarDays(startOfCalendarDay(new Date(Date.parse(span.endAt) - 1)), 1).toISOString(),
  };
}

/** Whether the account's calendar was read for `span`; reads it when it was not. */
export function useCalendarRead(accountId: string, span: CalendarSpan | null, read?: (accountId: string, span: CalendarSpan) => Promise<unknown>): boolean {
  const known = () => Boolean(accountId && span && calendarWasRead(accountId, span));
  const isRead = useSyncExternalStore(subscribe, known, known);
  const readRef = useRef(read);
  readRef.current = read;
  const days = span ? wholeDays(span) : null;
  const startAt = days?.startAt;
  const endAt = days?.endAt;

  useEffect(() => {
    if (isRead || !accountId || !startAt || !endAt || !readRef.current) return;
    const timer = window.setTimeout(() => {
      readRef.current?.(accountId, { startAt, endAt }).catch(error => console.warn('Could not read the calendar for this time:', error));
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [accountId, startAt, endAt, isRead]);

  return isRead;
}
