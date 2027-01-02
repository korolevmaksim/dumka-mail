import { useMemo, useState } from 'react';
import { CalendarCheck, CalendarPlus, Check, CircleCheck, MapPin, TriangleAlert, Users, Video } from 'lucide-react';
import type { CalendarAttendeeResponse, CalendarInvite } from '../../../shared/types';
import { calendarEventMatchesInvite, findCalendarInviteConflicts, type CalendarConflict } from '../../../shared/calendarAvailability';
import { withKey } from '../../../shared/appKeymap';
import { formatTime, formatTimeRange } from '../../../shared/dateFormat';
import { useAppStore } from '../stores/AppStore';
import { emitToast } from '../lib/toastBus';
import { showSchedule } from '../lib/shellState';
import { useInviteRsvp } from '../hooks/useInviteRsvp';
import { actionKeyHints, hintLabel } from '../lib/actionKeyHints';
import { dayStrip, daysAround, inviteDateBlock, inviteRepeat, inviteStart, inviteWhen, stripRange } from './reader/time/slotAvailability';
import { useCalendarRange } from './reader/time/useCalendarRange';
import { Button } from './ui';

interface CalendarInviteCardProps {
  invite: CalendarInvite;
  accountId: string;
}

/** "Thu, Nov 12, 14:00–14:45" or "Fri, Nov 13 · All day", in the app's shared vocabulary. */
export function inviteTimeLabel(invite: CalendarInvite, now: Date = new Date()): string {
  return inviteWhen(invite, now);
}

function conflictLabel(conflict: CalendarConflict): string {
  const { event } = conflict;
  return `${event.summary.trim() || 'An event'} (${event.isAllDay ? 'all day' : formatTimeRange(event.startAt, event.endAt)})`;
}

const ANSWERS: Array<{ status: Exclude<CalendarAttendeeResponse, 'needsAction'>; label: string; title: string; hint: 'acceptInvite' | 'declineInvite' | null }> = [
  { status: 'accepted', label: 'Yes', title: 'Yes, I will attend', hint: 'acceptInvite' },
  { status: 'tentative', label: 'Maybe', title: 'Maybe', hint: null },
  { status: 'declined', label: 'No', title: 'No, I will not attend', hint: 'declineInvite' },
];

const ONLINE = /meet|zoom|teams|webex|video|call|https?:\/\//i;

export function CalendarInviteCard({ invite, accountId }: CalendarInviteCardProps) {
  const store = useAppStore();
  const rsvp = useInviteRsvp();
  const [isAdding, setIsAdding] = useState(false);
  const [pendingResponse, setPendingResponse] = useState<CalendarAttendeeResponse | null>(null);
  const method = (invite.method || '').toUpperCase();
  const cancelled = method === 'CANCEL';
  const past = Date.parse(invite.endAt) < Date.now();

  const range = useMemo(() => {
    const start = new Date(invite.startAt);
    const end = new Date(invite.endAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    const strip = stripRange(invite);
    return daysAround([{ start: strip ? new Date(strip.startAt) : start, end: strip ? new Date(strip.endAt) : end }]);
  }, [invite]);
  // Per account: a unified inbox can show invites for an account other than the primary one.
  const calendar = useCalendarRange(accountId, range);
  const canUseCalendar = calendar.connected === true;
  const matching = useMemo(
    () => calendar.all.find(event => calendarEventMatchesInvite(event, invite) && Date.parse(event.startAt) === Date.parse(invite.startAt))
      || calendar.all.find(event => calendarEventMatchesInvite(event, invite)) || null,
    [calendar.all, invite],
  );
  const others = useMemo(() => calendar.events.filter(event => !calendarEventMatchesInvite(event, invite)), [calendar.events, invite]);
  const conflicts = useMemo(() => findCalendarInviteConflicts(others, invite, { maxConflicts: 3 }), [invite, others]);
  const strip = useMemo(() => (calendar.loaded && !cancelled ? dayStrip(invite, others) : null), [calendar.loaded, cancelled, invite, others]);

  async function respond(responseStatus: CalendarAttendeeResponse) {
    setPendingResponse(responseStatus);
    try {
      await store.respondToCalendarInvite(invite, responseStatus, accountId);
      emitToast({ type: 'success', message: 'Calendar response saved.' });
    } catch (error) {
      console.error('Calendar RSVP failed:', error);
      emitToast({ type: 'error', message: 'Could not update calendar response.' });
    } finally {
      setPendingResponse(null);
    }
  }

  async function addToCalendar() {
    setIsAdding(true);
    try {
      await store.addCalendarEvent(invite, accountId);
      emitToast({ type: 'success', message: 'Event added to calendar.' });
    } catch (error) {
      console.error('Calendar event add failed:', error);
      emitToast({ type: 'error', message: 'Could not add event to calendar.' });
    } finally {
      setIsAdding(false);
    }
  }

  const hints = actionKeyHints(store.settings.shortcuts);
  const currentAnswer = matching?.selfResponseStatus || null;
  const date = inviteDateBlock(invite);
  const repeat = inviteRepeat(invite.recurrenceRules);
  const guests = invite.attendees.map(attendee => attendee.displayName || attendee.email).join(', ');
  const PlaceIcon = invite.location && ONLINE.test(invite.location) ? Video : MapPin;
  const answerId = `invite-answer-${invite.uid}`;
  const showDay = () => showSchedule(inviteStart(invite).toISOString(),
    matching || invite.isAllDay ? null : { startAt: invite.startAt, endAt: invite.endAt, title: invite.summary, accountId });

  return (
    <section className="reader-invite" data-calendar-invite-card aria-label={`Invitation: ${invite.summary || '(no title)'}`}>
      <div className="reader-invite-head">
        {date && <div className="reader-invite-date" aria-hidden="true"><small>{date.month}</small><b>{date.day}</b></div>}
        <div className="min-w-0 flex-1">
          <h3>{invite.summary || '(no title)'}</h3>
          <p className="tabular-nums">{inviteTimeLabel(invite)}{repeat && ` · ${repeat}`}</p>
          {(invite.location || guests) && (
            <p className="ui-meta reader-invite-meta">
              {invite.location && <span title={invite.location}><PlaceIcon aria-hidden="true" /><span className="truncate">{invite.location}</span></span>}
              {guests && <span title={guests}><Users aria-hidden="true" /><span className="truncate">{guests}</span></span>}
            </p>
          )}
        </div>
      </div>

      {strip && (
        <button type="button" className="reader-strip print-hidden" onClick={showDay} title="Show this day in the side panel"
          aria-label="Show this day in the side panel" data-email-search-skip="">
          <span className="reader-strip-track">
            {strip.others.map(block => (
              <span key={block.key} className="reader-strip-block" style={{ left: `${block.left}%`, width: `${block.width}%` }}>{block.title}</span>
            ))}
            <span className="reader-strip-block" data-new="" style={{ left: `${strip.event.left}%`, width: `${strip.event.width}%` }}>{strip.event.title}</span>
          </span>
          <span className="reader-strip-ticks" style={{ gridTemplateColumns: `repeat(${strip.ticks.length}, 1fr)` }}>
            {strip.ticks.map(tick => <span key={tick.getTime()}>{formatTime(tick)}</span>)}
          </span>
        </button>
      )}

      {cancelled ? (
        <p className="reader-invite-status" data-tone="danger"><TriangleAlert aria-hidden="true" />This event was cancelled</p>
      ) : conflicts.length > 0 ? (
        <p className="reader-invite-status" data-tone="warning">
          <TriangleAlert aria-hidden="true" />
          <span>Overlaps {conflicts.map(conflictLabel).join(', ')}</span>
        </p>
      ) : calendar.loaded && !past ? (
        <p className="reader-invite-status" data-tone="success"><CircleCheck aria-hidden="true" />You’re free at this time</p>
      ) : matching ? (
        <p className="reader-invite-status" data-tone="success"><CalendarCheck aria-hidden="true" />Already in your calendar</p>
      ) : null}

      {calendar.connected !== null && (
        <div className="reader-invite-actions print-hidden" data-email-search-skip="">
          {!canUseCalendar ? (
            <>
              <span className="ui-muted flex-1">Connect Google Calendar to answer here.</span>
              <Button variant="primary" onClick={() => rsvp.connectCalendar(accountId)} data-invite-connect-calendar>Connect calendar</Button>
            </>
          ) : (
            <>
              <span id={answerId} className="ui-muted">Going?</span>
              <div role="group" aria-labelledby={answerId} className="reader-actions">
                {ANSWERS.map(answer => {
                  const hint = answer.hint ? hints[answer.hint] : null;
                  const pressed = currentAnswer === answer.status;
                  return (
                    <Button key={answer.status} variant={pressed ? 'primary' : 'secondary'} icon={pressed ? Check : undefined}
                      data-invite-answer={answer.status} disabled={Boolean(pendingResponse)} aria-pressed={pressed}
                      aria-keyshortcuts={hint?.aria} title={withKey(answer.title, hint && hintLabel(hint))}
                      onClick={() => void respond(answer.status)}>
                      {pendingResponse === answer.status ? 'Saving…' : answer.label}
                    </Button>
                  );
                })}
              </div>
              <span className="flex-1" />
              {matching ? (
                <button type="button" className="ui-link" data-invite-open-calendar onClick={() => store.openCalendarEvent(matching)}>Open in calendar</button>
              ) : (
                <>
                  <Button variant="ghost" icon={CalendarPlus} data-invite-add-calendar disabled={Boolean(pendingResponse) || isAdding}
                    onClick={() => void addToCalendar()}>{isAdding ? 'Adding…' : 'Add to calendar'}</Button>
                  <button type="button" className="ui-link" data-invite-open-calendar onClick={showDay}>Open day</button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
