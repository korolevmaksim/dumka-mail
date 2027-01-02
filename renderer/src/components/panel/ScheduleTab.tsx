import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, LoaderCircle, TriangleAlert } from 'lucide-react';
import { addCalendarDays, calendarDateKey, startOfCalendarDay } from '../../../../shared/calendarWorkspace';
import { formatTime, formatTimeRange, formatWeekdayDay } from '../../../../shared/dateFormat';
import type { CalendarEvent } from '../../../../shared/types';
import {
  agendaDayTitle, agendaEventTime, agendaLoadRange, dayTimeline, MIN_BLOCK_MINUTES, parseAgendaDay, proposalAvailability, slotOnDay, timelineFocusMinute,
} from '../../lib/calendarAgenda';
import type { ShellState } from '../../lib/shellState';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { ownEvents } from '../reader/time/slotAvailability';
import { goToCalendar } from '../shell/navigation';
import { Button, EmptyState, IconButton } from '../ui';
import { revealEvent } from './panelNavigation';
import { useAgenda } from './useAgenda';

const HOUR = 52;
const GUTTER = 52;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const y = (minute: number) => (minute / 60) * HOUR;

type Proposal = NonNullable<ShellState['scheduleProposal']>;

/** The calendar's own colour, or the theme's. */
export function eventColor(event: CalendarEvent, calendars: ReadonlyArray<{ id: string; accountId: string; backgroundColor: string }>): string {
  const color = calendars.find(item => item.accountId === event.accountId && item.id === event.calendarId)?.backgroundColor || '';
  return /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--info)';
}

export const colorStyle = (color: string) => ({ '--event': color }) as CSSProperties;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function ScheduleTab({ initialDay, proposal }: { initialDay: string | null; proposal: Proposal | null }) {
  const store = useAppStore();
  const now = useNow();
  const wanted = () => parseAgendaDay(initialDay) ?? parseAgendaDay(proposal?.startAt) ?? startOfCalendarDay(new Date());
  const [day, setDay] = useState(wanted);
  const [connecting, setConnecting] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const asked = `${initialDay}|${proposal?.startAt}|${proposal?.endAt}`;
  const [followed, setFollowed] = useState(asked);
  if (followed !== asked) { setFollowed(asked); setDay(wanted()); }

  const range = useMemo(() => agendaLoadRange(day, proposal), [day, proposal]);
  const { events, status, loaded, accounts, retry, primary } = useAgenda(range);
  const timeline = useMemo(() => dayTimeline(events, day, proposal), [events, day, proposal]);
  // The same calendars the conversation itself checks.
  const availability = useMemo(() => {
    if (!proposal) return null;
    const checked = proposal.accountId ? [proposal.accountId] : accounts;
    const own = checked.flatMap(id => ownEvents(store.calendarEvents, store.calendarLists, id));
    const read = checked.length > 0 && checked.every(id => loaded.includes(id));
    return proposalAvailability(own, proposal, read ? 'ready' : status === 'loading' ? 'loading' : 'missing');
  }, [proposal, accounts, loaded, status, store.calendarEvents, store.calendarLists]);
  const dayKey = calendarDateKey(day);
  const isToday = dayKey === calendarDateKey(now);
  const nowMinute = isToday ? now.getHours() * 60 + now.getMinutes() : null;
  const proposedHere = proposal ? slotOnDay(proposal, day) : null;
  const hasGrid = !(status === 'disconnected' && events.length === 0);

  // Scroll once per day shown; later refreshes leave the position alone.
  const focus = useRef(0);
  focus.current = timelineFocusMinute(timeline.blocks, nowMinute);
  const settled = status !== 'loading' || timeline.blocks.length > 0;
  useLayoutEffect(() => {
    if (settled && scroller.current) scroller.current.scrollTop = Math.max(0, y(Math.floor(focus.current / 60) * 60 - 60));
  }, [dayKey, asked, settled, hasGrid]);

  const connect = async () => {
    setConnecting(true);
    try {
      await store.authorizeGoogleIntegration('calendar', primary);
      retry();
    } catch (error) {
      console.error('Could not connect the calendar:', error);
      emitToast({ type: 'error', message: 'Could not connect Google Calendar.' });
    } finally {
      setConnecting(false);
    }
  };

  const open = (event: CalendarEvent) => revealEvent(store, event);
  const label = (event: CalendarEvent) => `${event.summary || '(No title)'}, ${agendaEventTime(event, now)}`;

  return (
    <div className="sp-day">
      <div className="sp-day-head">
        <h2 aria-live="polite">{agendaDayTitle(day, now)}</h2>
        {status === 'loading' && <LoaderCircle className="sp-spin" aria-label="Loading events" />}
        {!isToday && <Button size="sm" variant="ghost" onClick={() => setDay(startOfCalendarDay(new Date()))}>Today</Button>}
        <IconButton icon={ChevronLeft} label="Previous day" onClick={() => setDay(addCalendarDays(day, -1))} />
        <IconButton icon={ChevronRight} label="Next day" onClick={() => setDay(addCalendarDays(day, 1))} />
      </div>

      {status === 'failed' && (
        <p className="sp-day-note" data-tone="warning" role="status">
          <TriangleAlert aria-hidden="true" /><span>Could not refresh. Showing saved events.</span>
          <button type="button" className="ui-link" onClick={retry}>Try again</button>
        </p>
      )}
      {proposal && availability && hasGrid && (proposedHere ? (
        <p className="sp-day-note" data-tone={availability.status === 'busy' ? 'warning' : availability.status === 'free' ? 'success' : undefined} role="status">
          {availability.status === 'busy' ? <TriangleAlert aria-hidden="true" />
            : availability.status === 'free' ? <CircleCheck aria-hidden="true" /> : <CalendarDays aria-hidden="true" />}
          <span>{availability.status === 'busy'
            ? `Overlaps ${availability.conflicts.length === 1 ? availability.conflicts[0].summary || 'an event' : `${availability.conflicts.length} events`}`
            : availability.status === 'free' ? `You’re free ${formatTimeRange(proposal.startAt, proposal.endAt, now)}`
              : availability.status === 'checking' ? 'Checking this time…' : 'Could not check whether you are free'}</span>
        </p>
      ) : parseAgendaDay(proposal.startAt) && (
        <p className="sp-day-note">
          <CalendarDays aria-hidden="true" /><span>Proposed time is on {formatWeekdayDay(proposal.startAt, now)}</span>
          <button type="button" className="ui-link" onClick={() => setDay(parseAgendaDay(proposal.startAt) ?? day)}>Show</button>
        </p>
      ))}

      {!hasGrid ? (
        <EmptyState icon={CalendarDays} title="Calendar is not connected"
          actions={<Button variant="primary" disabled={connecting} onClick={() => void connect()}>{connecting ? 'Connecting…' : 'Connect calendar'}</Button>}>
          Connect Google Calendar to see your day next to your mail.
        </EmptyState>
      ) : <>
        {timeline.allDay.length > 0 && (
          <div className="sp-allday">
            {timeline.allDay.map(event => (
              <button key={`${event.accountId}:${event.calendarId}:${event.id}`} type="button" className="sp-event" data-short
                style={colorStyle(eventColor(event, store.calendarLists))} aria-label={label(event)} onClick={() => open(event)}>
                <b>{event.summary || '(No title)'}</b><small>{event.isAllDay ? 'All day' : agendaEventTime(event, now)}</small>
              </button>
            ))}
          </div>
        )}
        <div className="sp-day-scroll" ref={scroller}>
          <div className="sp-grid" style={{ height: y(1440) }}>
            {HOURS.map(hour => (
              <div key={hour} className="sp-hour" style={{ top: y(hour * 60) }} aria-hidden="true">
                {hour > 0 && <span>{formatTime(new Date(2000, 0, 1, hour))}</span>}
              </div>
            ))}
            {timeline.blocks.map(({ item, start, end, column, columns }) => {
              const minutes = Math.max(end - start, MIN_BLOCK_MINUTES);
              const share = `(100% - ${GUTTER + 8}px) / ${columns}`;
              const place = { top: y(start), height: y(minutes) - 2, left: `calc(${GUTTER}px + ${share} * ${column})`, width: `calc(${share} - 2px)` };
              const short = minutes < 50 || undefined;
              if (item.kind === 'proposal') {
                const title = item.proposal.title || 'Proposed';
                const when = formatTimeRange(item.proposal.startAt, item.proposal.endAt, now);
                return (
                  <div key="proposal" className="sp-event" data-proposal data-short={short} style={place} title={`${title}, ${when}`}>
                    <b>{title}</b><small>{when}</small>
                  </div>
                );
              }
              const { event } = item;
              return (
                <button key={`${event.accountId}:${event.calendarId}:${event.id}`} type="button" className="sp-event" data-short={short}
                  data-declined={event.selfResponseStatus === 'declined' || undefined} data-past={Date.parse(event.endAt) < now.getTime() || undefined}
                  style={{ ...place, ...colorStyle(eventColor(event, store.calendarLists)) }} title={label(event)} aria-label={label(event)}
                  onClick={() => open(event)}>
                  <b>{event.summary || '(No title)'}</b>{(!short || columns === 1) && <small>{agendaEventTime(event, now)}</small>}
                </button>
              );
            })}
            {nowMinute !== null && <div className="sp-now" style={{ top: y(nowMinute) }} role="img" aria-label={`Now, ${formatTime(now)}`} />}
          </div>
        </div>
        <div className="sp-day-foot">
          <span className="ui-meta">{status === 'ready' && timeline.blocks.every(block => block.item.kind !== 'event') && !timeline.allDay.length ? 'Nothing scheduled' : ''}</span>
          {store.workspaceView !== 'calendar' && <button type="button" className="ui-link" onClick={() => goToCalendar(store)}>Open calendar</button>}
        </div>
      </>}
    </div>
  );
}
