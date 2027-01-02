import { useMemo } from 'react';
import { CalendarDays, Plus, SearchX } from 'lucide-react';
import type { CalendarEvent, CalendarListEntry } from '../../../shared/types';
import { addCalendarDays, calendarDateKey, calendarEventCountsByDay, calendarEventsForDate, calendarMonthDays, startOfCalendarDay } from '../../../shared/calendarWorkspace';
import { formatDay } from '../../../shared/dateFormat';
import { Button, EmptyState } from '../components/ui';
import { CalendarEventChip } from './CalendarEventChip';
import { calendarEventKey } from './calendarTimeLayout';
import { monthName, monthShortName, monthYearLabel, spokenDayLabel, weekdayInitials, weekdayShort } from './calendarDateLabels';
import './calendarUi';

interface CalendarAgendaViewProps {
  anchor: Date;
  events: CalendarEvent[];
  calendars: CalendarListEntry[];
  selectedEventKey: string | null;
  /** Set while a search narrows the events. */
  onClearSearch?: () => void;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onCreate: (date: Date) => void;
}

export function CalendarAgendaView({ anchor, events, calendars, selectedEventKey, onClearSearch, onSelectDate, onSelectEvent, onCreate }: CalendarAgendaViewProps) {
  const calendarById = useMemo(() => new Map(calendars.map(calendar => [`${calendar.accountId}:${calendar.id}`, calendar])), [calendars]);
  const populated = useMemo(() => Array.from({ length: 31 }, (_, index) => addCalendarDays(startOfCalendarDay(anchor), index))
    .map(date => ({ date, events: calendarEventsForDate(events, date) }))
    .filter(item => item.events.length > 0), [anchor, events]);
  const now = new Date();
  if (populated.length === 0) {
    return (
      <div className="cal-center">
        {onClearSearch ? (
          <EmptyState icon={SearchX} title="No events found" actions={<Button onClick={onClearSearch}>Clear search</Button>}>
            Nothing in the 31 days from {formatDay(anchor, now)} matches your search.
          </EmptyState>
        ) : (
          <EmptyState icon={CalendarDays} title="Nothing in the next 31 days" actions={<Button icon={Plus} onClick={() => onCreate(anchor)}>New event</Button>}>
            Your schedule is clear from {formatDay(anchor, now)}.
          </EmptyState>
        )}
      </div>
    );
  }
  const todayKey = calendarDateKey(now);
  const tomorrowKey = calendarDateKey(addCalendarDays(now, 1));
  return (
    <div className="cal-agenda">
      <ul aria-label="Upcoming events">
        {populated.map(({ date, events: dayEvents }, index) => {
          const key = calendarDateKey(date);
          const isToday = key === todayKey;
          const name = isToday ? 'Today' : key === tomorrowKey ? 'Tomorrow' : weekdayShort(date);
          const newMonth = index === 0 || populated[index - 1].date.getMonth() !== date.getMonth();
          return (
            <li key={key} className="cal-agenda-day">
              <button
                type="button"
                className="cal-agenda-date cal-focus"
                onClick={() => onSelectDate(date)}
                title={`View ${spokenDayLabel(date)}`}
                aria-label={`${spokenDayLabel(date)}${isToday ? ', today' : ''}`}
                aria-current={isToday ? 'date' : undefined}
              >
                <b>{date.getDate()}</b>
                <span>{name}</span>
                {newMonth && <span>{date.getFullYear() === now.getFullYear() ? monthShortName(date) : `${monthShortName(date)} ${date.getFullYear()}`}</span>}
              </button>
              <div>
                {dayEvents.map(event => (
                  <CalendarEventChip
                    key={calendarEventKey(event)}
                    event={event}
                    calendar={calendarById.get(`${event.accountId}:${event.calendarId}`)}
                    variant="row"
                    selected={calendarEventKey(event) === selectedEventKey}
                    draggable={false}
                    onSelect={onSelectEvent}
                  />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface CalendarOverviewProps {
  anchor: Date;
  events: CalendarEvent[];
  mode: 'quarter' | 'year';
  weekStartsOn: 0 | 1;
  onSelectDate: (date: Date) => void;
  onCreate: (date: Date) => void;
}

export function CalendarOverviewView({ anchor, events, mode, weekStartsOn, onSelectDate, onCreate }: CalendarOverviewProps) {
  const year = anchor.getFullYear();
  const startMonth = mode === 'quarter' ? Math.floor(anchor.getMonth() / 3) * 3 : 0;
  const months = useMemo(() => Array.from({ length: mode === 'quarter' ? 3 : 12 }, (_, index) => {
    const month = new Date(year, startMonth + index, 1);
    return { month, days: calendarMonthDays(month, weekStartsOn) };
  }), [mode, startMonth, weekStartsOn, year]);
  const counts = useMemo(
    () => calendarEventCountsByDay(events, months.flatMap(item => item.days.filter(day => day.inMonth).map(day => day.date))),
    [events, months],
  );
  const initials = weekdayInitials(weekStartsOn);
  return (
    <div className="cal-overview" data-mode={mode}>
      {months.map(({ month, days }) => (
        <section key={month.toISOString()} aria-label={monthYearLabel(month)} className="ui-card">
          <Button variant="ghost" size="sm" className="cal-overview-title" title={`Open ${formatDay(month)}`} onClick={() => onSelectDate(month)}>
            {mode === 'quarter' ? monthYearLabel(month) : monthName(month)}
          </Button>
          <div className="cal-mini-row" aria-hidden="true">
            {initials.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
          </div>
          <div className="cal-mini-row">
            {days.map(day => {
              const count = day.inMonth ? counts.get(day.key) || 0 : 0;
              const load = count > 0 ? `${count} ${count === 1 ? 'event' : 'events'}` : '';
              return (
                <button
                  type="button"
                  key={day.key}
                  className="cal-mini-day cal-focus"
                  onClick={() => onSelectDate(day.date)}
                  onDoubleClick={() => onCreate(day.date)}
                  title={load ? `${spokenDayLabel(day.date)} · ${load}` : spokenDayLabel(day.date)}
                  aria-label={`${spokenDayLabel(day.date)}${day.isToday ? ', today' : ''}${load ? `, ${load}` : ''}`}
                  aria-current={day.isToday ? 'date' : undefined}
                  data-out={day.inMonth ? undefined : 'true'}
                  data-load={count > 0 ? Math.min(3, Math.ceil(count / 2)) : undefined}
                >
                  {day.date.getDate()}
                  {count > 0 && !day.isToday && <i aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
