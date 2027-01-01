// Calendar side of "Plan time". Reading availability and every write happen only
// on a button press, for the account the conversation belongs to.
import { useCallback, useRef, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { formatEventWhen } from '../../../../../shared/dateFormat';
import type { CalendarBusyInterval, MailThread } from '../../../../../shared/types';
import { forgetHoldRecord, getHoldRecord, saveHoldRecord, useHoldRecord } from './holdRecords';
import {
  holdCalendarId, holdInput, holdRecord, overlapsBusy, ownCalendars, pendingBusy, planHorizon, unreadCalendars, resolveHoldForRemoval,
  type HoldRecord,
} from './timePlan';

export interface Availability {
  busy: CalendarBusyInterval[];
  checkedAt: Date;
}

type AvailabilityState = { status: 'idle' | 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; value: Availability };

class AvailabilityError extends Error {}

export function useTimeHold(thread: MailThread, messageId: string | null, deadline: Date | null) {
  const store = useAppStore();
  const storeRef = useRef(store);
  storeRef.current = store;
  const { accountId, id: threadId, subject } = thread;
  const record = useHoldRecord(accountId, threadId);
  const [availability, setAvailability] = useState<AvailabilityState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const checkRef = useRef(0);

  const readBusy = useCallback(async (now: Date): Promise<Availability> => {
    const current = storeRef.current;
    const settings = current.settings.calendar;
    let calendars = ownCalendars(current.calendarLists, accountId);
    if (calendars.length === 0) calendars = ownCalendars(await current.syncCalendarLists(accountId), accountId);
    const result = await current.queryCalendarFreeBusy({
      ...planHorizon(settings, now, deadline),
      attendees: [],
      calendarIds: calendars.filter(calendar => !calendar.primary).map(calendar => calendar.id),
    }, accountId);
    const unread = unreadCalendars(result, calendars);
    if (unread.length > 0) throw new AvailabilityError(`Could not read ${unread.join(', ')}.`);
    return { busy: [...result.busy, ...pendingBusy(storeRef.current.calendarEvents, accountId)], checkedAt: now };
  }, [accountId, deadline]);

  const check = useCallback(async () => {
    const request = ++checkRef.current;
    setError('');
    setAvailability({ status: 'loading' });
    try {
      const value = await readBusy(new Date());
      if (request === checkRef.current) setAvailability({ status: 'ready', value });
    } catch (cause) {
      console.error('Could not read calendar availability:', cause);
      if (request !== checkRef.current) return;
      setAvailability({
        status: 'failed',
        message: cause instanceof AvailabilityError ? cause.message : 'Your calendar could not be read.',
      });
    }
  }, [readBusy]);

  const exclusive = useCallback(async (task: () => Promise<void>, failure: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      console.error(failure, cause);
      setError(failure);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const removeRecord = useCallback(async (target: HoldRecord): Promise<string | null> => {
    const isCurrent = () => getHoldRecord(target.accountId, target.threadId)?.eventId === target.eventId;
    if (!isCurrent()) return 'This hold is no longer current. Nothing was removed.';
    const lookup = await resolveHoldForRemoval(
      target, subject, window.electronAPI.listCalendarEvents, storeRef.current.syncCalendarAgenda,
    );
    if (!isCurrent()) return 'This hold is no longer current. Nothing was removed.';
    if (lookup.status === 'changed') return 'This event was changed after you added it, so it was not removed. Open it in Calendar.';
    if (lookup.status === 'missing') {
      forgetHoldRecord(target);
      return 'The hold is no longer at this time. Nothing was removed.';
    }
    const local = lookup.event.id.startsWith('local-');
    if (!local && !lookup.event.etag) return 'This event could not be verified. Open it in Calendar.';
    await storeRef.current.deleteCalendarEvent(lookup.event, accountId, {
      sendUpdates: 'none', etag: lookup.event.etag,
      localUpdatedAt: local ? lookup.event.updatedAt : undefined,
    });
    forgetHoldRecord(target);
    return null;
  }, [accountId, subject]);

  const remove = useCallback(() => exclusive(async () => {
    const target = getHoldRecord(accountId, threadId);
    if (!target) return;
    const problem = await removeRecord(target);
    if (problem) setError(problem);
    else emitToast({ type: 'success', message: 'Hold removed.' });
  }, 'The hold could not be checked or removed. Look in Calendar before you try again.'), [accountId, exclusive, removeRecord, threadId]);

  const add = useCallback((slot: { startAt: string; endAt: string }) => exclusive(async () => {
    if (getHoldRecord(accountId, threadId)) return;
    const now = new Date();
    if (Date.parse(slot.startAt) < now.getTime()) {
      setError('That time has passed. Pick another one.');
      void check();
      return;
    }
    // Something may have been booked since the times were shown.
    const value = await readBusy(now);
    if (overlapsBusy(value.busy, slot.startAt, slot.endAt)) {
      setAvailability({ status: 'ready', value });
      setError('That time was just taken. Pick another one.');
      return;
    }
    const current = storeRef.current;
    const calendarId = holdCalendarId(ownCalendars(current.calendarLists, accountId), current.settings.calendar);
    const event = await current.createCalendarEvent(holdInput({ subject, calendarId, ...slot, threadId, messageId }), accountId);
    const created = holdRecord(event, threadId);
    saveHoldRecord(created);
    emitToast({
      type: 'success',
      message: `Held ${formatEventWhen(created.startAt, created.endAt)}.`,
      actionLabel: 'Undo',
      duration: 8000,
      // Works after the conversation is closed too, so it reports on its own.
      onAction: () => {
        void removeRecord(created)
          .then(problem => emitToast(problem ? { type: 'warning', message: problem } : { type: 'success', message: 'Hold removed.' }))
          .catch(cause => {
            console.error('Could not remove the hold:', cause);
            emitToast({ type: 'error', message: 'The hold could not be checked or removed. Look in Calendar.' });
          });
      },
    });
  }, 'The hold was not confirmed. Look in Calendar before you try again.'), [accountId, check, exclusive, messageId, readBusy, removeRecord, subject, threadId]);

  return { record, availability, busy, error, check, add, remove };
}

export type TimeHold = ReturnType<typeof useTimeHold>;
