// The stated deadline, what the calendar already has before it, and a hold for
// writing the reply. The calendar is read when this is opened and changed only
// by "Add hold" and "Remove hold".
import { useEffect, useId, useMemo, useState } from 'react';
import { ChevronRight, Clock } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { useInviteRsvp } from '../../../hooks/useInviteRsvp';
import { emitToast } from '../../../lib/toastBus';
import { formatDuration, formatEventWhen, formatTime, formatWeekdayDay } from '../../../../../shared/dateFormat';
import type { CalendarEvent, MailThread } from '../../../../../shared/types';
import { deadlineDetail, type Deadline } from '../facts/mentions';
import { findHold, freeHoldSlots, HOLD_MINUTES, holdCalendarId, holdTitle, nextCommitment, ownCalendars } from './timePlan';
import { useTimeHold } from './useTimeHold';

const MINUTE = 60_000;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

export function deadlineLabel(deadline: Deadline, now: Date): string {
  // Another time zone is named: repeat the words instead of a converted time.
  if (deadline.zoneStated) return `Needed ${deadline.phrase}`;
  if (!deadline.timeStated) return sameDay(deadline.at, now) ? 'Needed today' : `Needed by ${formatWeekdayDay(deadline.at, now)}`;
  return `Needed by ${formatTime(deadline.at)}${sameDay(deadline.at, now) ? '' : `, ${formatWeekdayDay(deadline.at, now)}`}`;
}

export function commitmentLabel(event: CalendarEvent, now: Date): string {
  const title = event.summary.trim() || 'An event';
  return Date.parse(event.startAt) <= now.getTime()
    ? `${title} ends at ${formatTime(event.endAt)}`
    : `${title} starts at ${sameDay(new Date(event.startAt), now) ? formatTime(event.startAt) : formatEventWhen(event.startAt, event.startAt, now)}`;
}

interface TimePlannerProps {
  thread: MailThread;
  messageId: string | null;
  deadline: Deadline | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSource: (messageId: string, quote: string) => void;
}

export function TimePlanner({ thread, messageId, deadline, open, onOpenChange, onSource }: TimePlannerProps) {
  const store = useAppStore();
  const rsvp = useInviteRsvp();
  const now = useNow();
  const panelId = useId();
  const [minutes, setMinutes] = useState<number>(HOLD_MINUTES[0]);
  const [picked, setPicked] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  // A deadline in another time zone cannot bound the plan; it is shown in words only.
  const limit = deadline && !deadline.zoneStated ? deadline.at : null;
  const passed = Boolean(limit && limit <= now);
  const hold = useTimeHold(thread, messageId, limit);
  const { record, availability, check } = hold;
  const connected = open ? rsvp.calendarConnected(thread.accountId) : null;

  useEffect(() => {
    if (open && connected && !record) void check();
  }, [check, connected, open, record]);

  const settings = store.settings.calendar;
  const calendars = useMemo(() => ownCalendars(store.calendarLists, thread.accountId), [store.calendarLists, thread.accountId]);
  const slots = useMemo(
    () => (availability.status === 'ready' ? freeHoldSlots(availability.value.busy, settings, minutes, now, limit) : []),
    [availability, limit, minutes, now, settings],
  );
  const slot = slots.find(entry => entry.startAt === picked) ?? slots[0] ?? null;
  const calendarId = holdCalendarId(calendars, settings);
  const calendarName = calendars.find(calendar => calendar.id === calendarId)?.summary || thread.accountId;
  const next = limit && !passed ? nextCommitment(store.calendarEvents, thread.accountId, now, limit) : null;
  const heldEvent = record ? findHold(store.calendarEvents, record, thread.subject) : null;

  if (!deadline && !record && !open) return null;

  const connect = () => {
    setConnecting(true);
    store.authorizeGoogleIntegration('calendar', thread.accountId)
      .then(() => emitToast({ type: 'success', message: 'Calendar connected.' }))
      .catch(error => {
        console.error('Calendar connection failed:', error);
        emitToast({ type: 'error', message: 'Calendar was not connected.' });
      })
      .finally(() => setConnecting(false));
  };

  const title = record
    ? `Time held ${formatEventWhen(record.startAt, record.endAt, now)}`
    : deadline ? deadlineLabel(deadline, now) : 'Time for this reply';
  const aside = passed && !record ? 'This time has passed' : next ? commitmentLabel(next, now) : '';

  return (
    <section className="reader-time print-hidden" aria-label="Time for this reply" data-reader-time>
      <button
        type="button"
        className="reader-time-strip"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={deadline ? deadlineDetail(deadline) : undefined}
        onClick={() => onOpenChange(!open)}
      >
        <Clock aria-hidden="true" />
        <strong>{title}</strong>
        <span>{aside}</span>
        <em>{record ? 'Manage' : 'Plan time'} <ChevronRight aria-hidden="true" /></em>
      </button>
      {open && (
        <div id={panelId} className="reader-time-plan">
          {deadline && (
            <p className="reader-note">
              <button type="button" className="reader-link" onClick={() => onSource(deadline.messageId, deadline.quote)}>“{deadline.phrase}”</button>
              {' '}{deadlineDetail(deadline)}.
            </p>
          )}
          {record ? (
            <>
              <p><strong>{holdTitle(thread.subject)}</strong><br />{formatEventWhen(record.startAt, record.endAt, now)} · No guests</p>
              <div className="reader-actions">
                <button type="button" className="reader-choice" disabled={hold.busy} onClick={() => void hold.remove()}>
                  {hold.busy ? 'Removing…' : 'Remove hold'}
                </button>
                {heldEvent && heldEvent.status !== 'missing' && (
                  <button type="button" className="reader-skip" onClick={() => store.openCalendarEvent(heldEvent.event)}>Open in Calendar</button>
                )}
              </div>
            </>
          ) : connected === false ? (
            <div className="reader-actions">
              <span>Connect Google Calendar to see when you are free.</span>
              <button type="button" className="reader-choice" disabled={connecting} onClick={connect}>{connecting ? 'Connecting…' : 'Connect Calendar'}</button>
            </div>
          ) : availability.status === 'failed' ? (
            <div className="reader-actions" role="alert">
              <span>{availability.message} No times are suggested without it.</span>
              <button type="button" className="reader-choice" onClick={() => void check()}>Try again</button>
            </div>
          ) : availability.status !== 'ready' ? (
            <p className="reader-note" role="status">Checking your calendar…</p>
          ) : (
            <>
              <div className="reader-actions" role="group" aria-label="Length">
                {HOLD_MINUTES.map(value => (
                  <button key={value} type="button" className="reader-choice" aria-pressed={minutes === value} onClick={() => setMinutes(value)}>
                    {formatDuration(value)}
                  </button>
                ))}
              </div>
              {slot ? (
                <>
                  <div className="reader-actions" role="group" aria-label="Free times">
                    {slots.map(entry => (
                      <button
                        key={entry.startAt}
                        type="button"
                        className="reader-choice"
                        aria-pressed={entry === slot}
                        onClick={() => setPicked(entry.startAt)}
                      >
                        {formatEventWhen(entry.startAt, entry.endAt, now)}
                      </button>
                    ))}
                  </div>
                  <div className="reader-time-approve">
                    <p>
                      <strong>{holdTitle(thread.subject)}</strong><br />
                      {formatEventWhen(slot.startAt, slot.endAt, now)} · {calendarName} · No guests · Linked to this conversation
                    </p>
                    <button
                      type="button"
                      className="reader-primary"
                      disabled={hold.busy}
                      onClick={() => void hold.add({ startAt: slot.startAt, endAt: slot.endAt })}
                    >
                      {hold.busy ? 'Adding…' : 'Add hold'}
                    </button>
                  </div>
                </>
              ) : (
                <p className="reader-note" role="status">
                  No free {formatDuration(minutes)} in your available hours{limit && !passed ? ' before then' : ''}. Try a shorter time, or look in Calendar.
                </p>
              )}
            </>
          )}
          {hold.error && <p className="reader-error" role="alert">{hold.error}</p>}
        </div>
      )}
    </section>
  );
}
