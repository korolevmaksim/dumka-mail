import { useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarEvent } from '../../../../../shared/types';
import { useAppStore } from '../../../stores/AppStore';
import { useInviteRsvp } from '../../../hooks/useInviteRsvp';
import { ownEvents, type TimeRange } from './slotAvailability';

const FRESH_MS = 2 * 60_000;
const recent = new Map<string, number>();

export interface LoadedCalendar {
  /** null while it is being found out. */
  connected: boolean | null;
  /** The range that was read successfully; null until then and after a failure. */
  loaded: TimeRange | null;
  failed: boolean;
  /** The account's own events. */
  events: CalendarEvent[];
  /** Every cached event of the account. */
  all: CalendarEvent[];
}

/** Reads one range of the account's calendar, read-only, when there is something to compare with it. */
export function useCalendarRange(accountId: string, range: TimeRange | null, wanted = true): LoadedCalendar {
  const store = useAppStore();
  const rsvp = useInviteRsvp();
  const connected = wanted ? rsvp.calendarConnected(accountId) : null;
  const startAt = range?.startAt ?? '';
  const endAt = range?.endAt ?? '';
  const key = connected && startAt && endAt ? `${accountId}|${startAt}|${endAt}` : '';
  const [result, setResult] = useState<{ key: string; ok: boolean } | null>(null);
  const sync = useRef(store.syncCalendarAgenda);
  sync.current = store.syncCalendarAgenda;
  const hasCalendars = store.calendarLists.some(calendar => calendar.accountId === accountId);
  const hasCalendarsRef = useRef(hasCalendars);
  hasCalendarsRef.current = hasCalendars;

  useEffect(() => {
    if (!key) return;
    let active = true;
    const seen = recent.get(key);
    if (seen && Date.now() - seen < FRESH_MS && hasCalendarsRef.current) {
      setResult({ key, ok: true });
      return;
    }
    sync.current(accountId, { startAt, endAt }).then(() => {
      if (recent.size > 50) recent.clear();
      recent.set(key, Date.now());
      if (active) setResult({ key, ok: true });
    }).catch(error => {
      console.error('Could not read the calendar:', error);
      if (active) setResult({ key, ok: false });
    });
    return () => { active = false; };
  }, [accountId, endAt, key, startAt]);

  const ok = Boolean(key) && result?.key === key && result.ok;
  const loaded = useMemo(() => (ok ? { startAt, endAt } : null), [endAt, ok, startAt]);
  const events = useMemo(() => ownEvents(store.calendarEvents, store.calendarLists, accountId), [accountId, store.calendarEvents, store.calendarLists]);
  const all = useMemo(() => store.calendarEvents.filter(event => event.accountId === accountId), [accountId, store.calendarEvents]);
  return { connected, loaded, failed: Boolean(key) && result?.key === key && !result.ok, events, all };
}
