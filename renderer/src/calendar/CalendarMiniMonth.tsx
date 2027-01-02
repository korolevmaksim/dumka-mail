import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CalendarEvent } from '../../../shared/types';
import { calendarDateKey, calendarEventCountsByDay, calendarMonthDays, startOfCalendarWeek } from '../../../shared/calendarWorkspace';
import { IconButton } from '../components/ui';
import { monthYearLabel, spokenDayLabel, weekdayInitials } from './calendarDateLabels';

export function CalendarMiniMonth({ anchor, selectedDate, events, weekStartsOn, highlightWeek, onSelect, onNavigate }: {
  anchor: Date;
  selectedDate: Date;
  events: CalendarEvent[];
  weekStartsOn: 0 | 1;
  highlightWeek: boolean;
  onSelect: (date: Date) => void;
  onNavigate: (delta: -1 | 1) => void;
}) {
  const days = useMemo(() => calendarMonthDays(anchor, weekStartsOn), [anchor, weekStartsOn]);
  const counts = useMemo(() => calendarEventCountsByDay(events, days.map(day => day.date)), [days, events]);
  const selectedKey = calendarDateKey(selectedDate);
  const weekKey = highlightWeek ? calendarDateKey(startOfCalendarWeek(anchor, weekStartsOn)) : null;
  const focusKey = days.some(day => day.key === selectedKey) ? selectedKey : days.find(day => day.inMonth)?.key;

  return (
    <section className="cal-mini" aria-label="Month">
      <div className="cal-mini-head">
        <h2>{monthYearLabel(anchor)}</h2>
        <IconButton icon={ChevronLeft} size="sm" label="Previous month" onClick={() => onNavigate(-1)} />
        <IconButton icon={ChevronRight} size="sm" label="Next month" onClick={() => onNavigate(1)} />
      </div>
      <div className="cal-mini-row" aria-hidden="true">
        {weekdayInitials(weekStartsOn).map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
      </div>
      {Array.from({ length: 6 }, (_, week) => days.slice(week * 7, week * 7 + 7)).map(week => (
        <div key={week[0].key} className="cal-mini-row" data-week={week[0].key === weekKey || undefined}>
          {week.map(day => {
            const count = counts.get(day.key) || 0;
            return (
              <button
                key={day.key}
                type="button"
                className="cal-mini-day"
                aria-pressed={day.key === selectedKey}
                aria-current={day.isToday ? 'date' : undefined}
                aria-label={`${spokenDayLabel(day.date)}${day.isToday ? ', today' : ''}${count > 0 ? `, ${count} ${count === 1 ? 'event' : 'events'}` : ''}`}
                data-out={day.inMonth ? undefined : 'true'}
                data-autofocus={day.key === focusKey || undefined}
                onClick={() => onSelect(day.date)}
              >
                {day.date.getDate()}
                {count > 0 && <i aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}
