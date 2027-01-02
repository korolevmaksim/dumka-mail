import { Video } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { CalendarEvent, CalendarListEntry } from '../../../shared/types';
import { Avatar } from '../components/ui';
import { calendarOtherParticipants, calendarParticipantDisplayName, calendarParticipantsAccessibleLabel } from './calendarParticipants';
import { calendarEventColor, eventColorVars } from './calendarEventColors';
import { calendarEventTimeLabel, calendarEventWhenLabel, clockLabel } from './calendarDateLabels';
import './calendarViews.css';

export const CALENDAR_EVENT_DRAG_TYPE = 'application/x-dumka-calendar-event';

interface CalendarEventChipProps {
  event: CalendarEvent;
  calendar?: CalendarListEntry;
  /**
   * `block`: fills its positioned parent in the time grid. `chip`: a tinted bar
   * in the all-day row and across month cells. `line`: a dot and one line in a
   * month cell. `row`: a roomier line for the agenda.
   */
  variant?: 'block' | 'chip' | 'line' | 'row';
  twoLines?: boolean;
  /** Height of a block in pixels; decides how much of the event it shows. */
  height?: number;
  selected?: boolean;
  draggable?: boolean;
  /** Bars spanning several days: square the edge that continues. */
  continuesBefore?: boolean;
  continuesAfter?: boolean;
  onSelect: (event: CalendarEvent) => void;
}

export function calendarEventIsWritable(calendar?: CalendarListEntry): boolean {
  return calendar?.accessRole === 'writer' || calendar?.accessRole === 'owner';
}

export function eventColorStyle(color: string): CSSProperties {
  return eventColorVars(color) as CSSProperties;
}

export function calendarEventAccessibleLabel(event: CalendarEvent, calendar?: CalendarListEntry): string {
  return [
    event.summary || '(No title)',
    calendarEventWhenLabel(event),
    calendar ? `${calendar.summary} calendar` : null,
    event.location,
    calendarParticipantsAccessibleLabel(event),
    event.selfResponseStatus === 'declined' ? 'you declined'
      : event.selfResponseStatus === 'tentative' ? 'you answered maybe'
        : event.selfResponseStatus === 'needsAction' ? 'not answered yet' : null,
    event.status === 'pending' ? 'waiting to sync' : null,
  ].filter(Boolean).join(', ');
}

const flag = (on: boolean) => (on ? 'true' : undefined);

export function CalendarEventChip({
  event,
  calendar,
  variant = 'chip',
  twoLines = false,
  height = 0,
  selected = false,
  draggable = true,
  continuesBefore = false,
  continuesAfter = false,
  onSelect,
}: CalendarEventChipProps) {
  const title = event.summary || '(No title)';
  const when = calendarEventWhenLabel(event);
  const pending = event.status === 'pending';
  const tall = variant === 'block' && height >= 80;
  const others = variant === 'row' && event.attendees.length > 0 ? calendarOtherParticipants(event) : [];
  const range = variant === 'row' ? calendarEventTimeLabel(event) : '';

  return (
    <button
      type="button"
      className="dm-calendar-event cal-focus"
      draggable={draggable && calendarEventIsWritable(calendar)}
      onDragStart={dragEvent => {
        dragEvent.dataTransfer.effectAllowed = 'move';
        dragEvent.dataTransfer.setData(CALENDAR_EVENT_DRAG_TYPE, JSON.stringify({
          accountId: event.accountId, calendarId: event.calendarId, eventId: event.id,
        }));
      }}
      onClick={clickEvent => { clickEvent.stopPropagation(); onSelect(event); }}
      onDoubleClick={clickEvent => clickEvent.stopPropagation()}
      title={[title, when, calendar?.summary, event.location, pending ? 'Waiting to sync' : null].filter(Boolean).join(' · ')}
      aria-label={calendarEventAccessibleLabel(event, calendar)}
      aria-current={selected ? 'true' : undefined}
      data-variant={variant}
      data-short={flag(variant === 'block' && !twoLines)}
      data-tall={flag(tall)}
      data-declined={flag(event.selfResponseStatus === 'declined')}
      data-invite={flag(event.selfResponseStatus === 'needsAction')}
      data-pending={flag(pending)}
      data-past={flag(variant === 'block' && Date.parse(event.endAt) < Date.now())}
      data-before={flag(continuesBefore)}
      data-after={flag(continuesAfter)}
      style={eventColorStyle(calendarEventColor(event, calendar))}
    >
      {variant === 'block' && (
        <>
          <b>{title}</b>
          <small>{twoLines ? calendarEventTimeLabel(event) : clockLabel(event.startAt)}</small>
          {twoLines && height >= 60 && event.location && <small>{event.location}</small>}
        </>
      )}
      {variant === 'chip' && (
        <>
          {!event.isAllDay && <small>{clockLabel(event.startAt)}</small>}
          <b>{title}</b>
        </>
      )}
      {variant === 'line' && (
        <>
          <i className="cal-dot" aria-hidden="true" />
          <small>{clockLabel(event.startAt)}</small>
          <b>{title}</b>
        </>
      )}
      {variant === 'row' && (
        <>
          <i className="cal-dot" aria-hidden="true" />
          <small data-long={flag(range.length > 11)}>{range}</small>
          <b>{title}</b>
          {(event.location || calendar?.summary) && <span className="cal-row-meta">{event.location || calendar?.summary}</span>}
          {event.conferenceUrl && <Video aria-hidden="true" />}
          {others.length > 0 && (
            <span className="cal-stack" aria-hidden="true">
              {others.slice(0, 3).map(person => <Avatar key={person.email} name={calendarParticipantDisplayName(person)} seed={person.email} size={22} />)}
              {others.length > 3 && <em>+{others.length - 3}</em>}
            </span>
          )}
        </>
      )}
    </button>
  );
}
