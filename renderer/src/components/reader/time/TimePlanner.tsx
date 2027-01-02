// The stated deadline, what the calendar already has before it, and time
// blocked for the reply. Availability is read when this is opened; the calendar
// changes only through "Add to calendar" and "Remove".
import { useEffect, useId, useMemo, useState } from 'react';
import { CalendarPlus, Check, Clock3, X } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { useInviteRsvp } from '../../../hooks/useInviteRsvp';
import { emitToast } from '../../../lib/toastBus';
import { formatDuration, formatEventWhen, formatTime, formatWeekdayDay } from '../../../../../shared/dateFormat';
import type { CalendarEvent, MailThread } from '../../../../../shared/types';
import { Button, IconButton, Segmented } from '../../ui';
import { deadlineDetail, type Deadline } from '../facts/mentions';
import { SourceLink } from '../source/SourceLink';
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
  if (deadline.zoneStated) return `Due ${deadline.phrase}`;
  const day = sameDay(deadline.at, now) ? 'today' : formatWeekdayDay(deadline.at, now);
  return deadline.timeStated ? `Due ${day}, ${formatTime(deadline.at)}` : `Due ${day}`;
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
  onPreview?: (messageId: string, quote: string | null) => void;
}

export function TimePlanner({ thread, messageId, deadline, open, onOpenChange, onSource, onPreview }: TimePlannerProps) {
  const store = useAppStore();
  const rsvp = useInviteRsvp();
  const now = useNow();
  const panelId = useId();
  const [minutes, setMinutes] = useState<number>(HOLD_MINUTES[0]);
  const [picked, setPicked] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [adding, setAdding] = useState(false);

  // A deadline in another time zone cannot bound the plan; it is shown in words only.
  const limit = deadline && !deadline.zoneStated ? deadline.at : null;
  const passed = Boolean(limit && limit <= now);
  const hold = useTimeHold(thread, messageId, limit);
  const { record, availability, check } = hold;
  useEffect(() => {
    if (!adding || hold.busy) return;
    setAdding(false);
    if (record) onOpenChange(false);
  }, [adding, hold.busy, onOpenChange, record]);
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

  const held = record ? `Blocked ${formatEventWhen(record.startAt, record.endAt, now)}` : '';
  const title = deadline ? deadlineLabel(deadline, now) : held || 'Time for this reply';
  const aside = passed && !record ? 'Passed' : next && !record ? commitmentLabel(next, now) : '';

  return (
    <section className="reader-fact-group" aria-label="Time for this reply" data-reader-time>
      <div className="reader-fact">
        <Clock3 aria-hidden="true" data-tone={deadline && !passed ? 'warning' : undefined} />
        <div className="reader-fact-main">
          {deadline ? (
            <SourceLink messageId={deadline.messageId} quote={deadline.quote} onSource={onSource} onPreview={onPreview}
              title={`${deadlineDetail(deadline)}. Show where this is written`}>{title}</SourceLink>
          ) : <strong>{title}</strong>}
          {aside && <span className="ui-meta truncate">{aside}</span>}
        </div>
        <Button size="sm" icon={record ? Check : CalendarPlus} aria-expanded={open} aria-controls={open ? panelId : undefined}
          className={record ? 'reader-held' : undefined} onClick={() => onOpenChange(!open)} data-reader-block-time>
          {record ? (deadline ? held : 'Manage') : 'Block time'}
        </Button>
        {!deadline && !record && <IconButton icon={X} size="sm" label="Close" onClick={() => onOpenChange(false)} />}
      </div>
      {open && (
        <div id={panelId} className="reader-plan">
          {deadline && <p className="ui-meta">“{deadline.phrase}” · {deadlineDetail(deadline)}.</p>}
          {record ? (
            <>
              <p><strong>{holdTitle(thread.subject)}</strong><br />{formatEventWhen(record.startAt, record.endAt, now)} · No guests</p>
              <div className="reader-actions">
                <Button size="sm" disabled={hold.busy} onClick={() => void hold.remove()}>{hold.busy ? 'Removing…' : 'Remove'}</Button>
                {heldEvent && heldEvent.status !== 'missing' && (
                  <Button size="sm" variant="ghost" onClick={() => store.openCalendarEvent(heldEvent.event)}>Open in calendar</Button>
                )}
              </div>
            </>
          ) : connected === false ? (
            <div className="reader-actions">
              <span>Connect Google Calendar to see when you are free.</span>
              <Button size="sm" disabled={connecting} onClick={connect}>{connecting ? 'Connecting…' : 'Connect calendar'}</Button>
            </div>
          ) : availability.status === 'failed' ? (
            <div className="reader-actions" role="alert">
              <span>{availability.message} No times are suggested without it.</span>
              <Button size="sm" onClick={() => void check()}>Try again</Button>
            </div>
          ) : availability.status !== 'ready' ? (
            <p className="ui-meta" role="status">Checking your calendar…</p>
          ) : (
            <>
              <div>
                <Segmented label="Length" value={String(minutes)} onChange={value => setMinutes(Number(value))}
                  options={HOLD_MINUTES.map(value => ({ value: String(value), label: formatDuration(value) }))} />
              </div>
              {slot ? (
                <>
                  <div className="reader-actions" role="group" aria-label="Free times">
                    {slots.map(entry => (
                      <button key={entry.startAt} type="button" className="ui-chip" aria-pressed={entry === slot} onClick={() => setPicked(entry.startAt)}>
                        {formatEventWhen(entry.startAt, entry.endAt, now)}
                      </button>
                    ))}
                  </div>
                  <div className="reader-plan-approve">
                    <p>
                      <strong>{holdTitle(thread.subject)}</strong><br />
                      <span className="ui-meta">{formatEventWhen(slot.startAt, slot.endAt, now)} · {calendarName} · No guests · Linked to this conversation</span>
                    </p>
                    <Button size="sm" variant="primary" disabled={hold.busy} onClick={() => { setAdding(true); void hold.add({ startAt: slot.startAt, endAt: slot.endAt }); }}>
                      {hold.busy ? 'Adding…' : 'Add to calendar'}
                    </Button>
                  </div>
                </>
              ) : (
                <p className="ui-meta" role="status">
                  No free {formatDuration(minutes)} in your available hours{limit && !passed ? ' before then' : ''}. Try a shorter time, or look in the calendar.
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
