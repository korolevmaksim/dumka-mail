// Date and time fields of the event form. The native date and time inputs
// render in the system locale ("12.11.2026", "2:00 PM"), so these show the
// app's own vocabulary instead: "Thu, Nov 12" and 24-hour "14:00".
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatWeekdayDay } from '../../../shared/dateFormat';
import { addCalendarDays, calendarMonthDays } from '../../../shared/calendarWorkspace';
import { localDateInputValue } from '../../../shared/calendarCreate';
import { parseClockInput, quarterHourTimes } from '../lib/calendarEventFormHelpers';
import { monthYearLabel, spokenDayLabel, weekdayInitials } from './calendarDateLabels';
import { IconButton, Popover } from '../components/ui';
import './calendarUi';

function dateFromInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date : null;
}

interface CalendarDateFieldProps {
  label: string;
  /** `YYYY-MM-DD` */
  value: string;
  min?: string;
  align?: 'left' | 'right';
  weekStartsOn: 0 | 1;
  onChange: (value: string) => void;
}

export function CalendarDateField({ label, value, min, align = 'left', weekStartsOn, onChange }: CalendarDateFieldProps) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const selected = dateFromInput(value) || new Date();
  const [focused, setFocused] = useState<Date>(selected);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const minKey = min && dateFromInput(min) ? min : null;
  const days = calendarMonthDays(focused, weekStartsOn);
  const focusedKey = localDateInputValue(focused);
  const open = anchor !== null;

  // Focus follows the day while moving with the keyboard inside the grid. The
  // month buttons keep their own focus so they can be pressed repeatedly.
  useEffect(() => {
    const active = document.activeElement;
    if (!open || !(gridRef.current?.contains(active) || active === document.body)) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focusedKey}"]`)?.focus();
  }, [focusedKey, open]);

  function openPicker() {
    setFocused(selected);
    setAnchor(triggerRef.current);
  }

  function closePicker() {
    setAnchor(null);
    triggerRef.current?.focus();
  }

  function choose(date: Date) {
    const key = localDateInputValue(date);
    if (minKey && key < minKey) return;
    onChange(key);
    closePicker();
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const step = moves[event.key];
    let next: Date | null = null;
    if (step !== undefined) next = addCalendarDays(focused, step);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      next = new Date(focused.getFullYear(), focused.getMonth() + (event.key === 'PageUp' ? -1 : 1), Math.min(focused.getDate(), 28), 12);
    }
    if (!next) return;
    event.preventDefault();
    // A disabled day cannot take focus, so the keyboard stops at the first allowed one.
    const floor = minKey && localDateInputValue(next) < minKey ? dateFromInput(minKey) : null;
    setFocused(floor || next);
  }

  return (
    <div className="cal-field">
      <span id={`${id}-label`} className="cal-field-label">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => (open ? setAnchor(null) : openPicker())}
        onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); openPicker(); } }}
        className="ui-input cal-date-trigger"
      >
        <span id={`${id}-value`}>{formatWeekdayDay(selected)}</span>
        <CalendarDays aria-hidden="true" />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label={`Choose ${label.toLowerCase()}`}
          align={align === 'right' ? 'end' : 'start'} width={264} className="cal-date-pop">
          <div className="cal-mini-head">
            <span aria-live="polite">{monthYearLabel(focused)}</span>
            <IconButton icon={ChevronLeft} size="sm" label="Previous month" onClick={() => setFocused(current => new Date(current.getFullYear(), current.getMonth() - 1, 1, 12))} />
            <IconButton icon={ChevronRight} size="sm" label="Next month" onClick={() => setFocused(current => new Date(current.getFullYear(), current.getMonth() + 1, 1, 12))} />
          </div>
          <div className="cal-mini-row" aria-hidden="true">
            {weekdayInitials(weekStartsOn).map((initial, index) => <span key={`${initial}-${index}`}>{initial}</span>)}
          </div>
          <div ref={gridRef} className="cal-mini-row" onKeyDown={onGridKeyDown}>
            {days.map(day => {
              const key = localDateInputValue(day.date);
              return (
                <button
                  key={day.key}
                  type="button"
                  className="cal-mini-day"
                  data-date={key}
                  data-autofocus={key === focusedKey || undefined}
                  data-out={day.inMonth ? undefined : 'true'}
                  tabIndex={key === focusedKey ? 0 : -1}
                  disabled={Boolean(minKey && key < minKey)}
                  aria-pressed={key === value}
                  aria-current={day.isToday ? 'date' : undefined}
                  aria-label={`${spokenDayLabel(day.date)}${day.isToday ? ', today' : ''}`}
                  onClick={() => choose(day.date)}
                >
                  {day.date.getDate()}
                </button>
              );
            })}
          </div>
        </Popover>
      )}
    </div>
  );
}

const TIME_SUGGESTIONS = quarterHourTimes();

interface CalendarTimeFieldProps {
  label: string;
  /** `HH:MM`, 24-hour */
  value: string;
  onChange: (value: string) => void;
  /** Told whenever the text stops or starts being a time, so the form cannot save a time the person did not type. */
  onValidityChange?: (valid: boolean) => void;
}

/** 24-hour time typed or picked from quarter hours; invalid input is kept and flagged until fixed. */
export function CalendarTimeField({ label, value, onChange, onValidityChange }: CalendarTimeFieldProps) {
  const id = useId();
  const [text, setText] = useState(value);
  const invalid = text.trim() !== '' && parseClockInput(text) === null;
  const validityRef = useRef(onValidityChange);
  validityRef.current = onValidityChange;

  useEffect(() => setText(value), [value]);
  useEffect(() => {
    validityRef.current?.(!invalid);
    return () => validityRef.current?.(true);
  }, [invalid]);

  function commit() {
    const parsed = parseClockInput(text);
    if (parsed) {
      setText(parsed);
      if (parsed !== value) onChange(parsed);
    } else if (!text.trim()) {
      setText(value);
    }
  }

  return (
    <label className="cal-field" htmlFor={`${id}-input`}>
      <span className="cal-field-label">{label}</span>
      <input
        id={`${id}-input`}
        value={text}
        inputMode="numeric"
        autoComplete="off"
        list={`${id}-times`}
        placeholder="14:00"
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={event => {
          setText(event.target.value);
          const parsed = parseClockInput(event.target.value);
          // Picking from the list or typing a full "14:30" applies at once.
          if (parsed && /^\d{1,2}:\d{2}$/.test(event.target.value.trim()) && parsed !== value) onChange(parsed);
        }}
        onBlur={commit}
        onKeyDown={event => { if (event.key === 'Enter') commit(); }}
        className="ui-input cal-time"
      />
      <datalist id={`${id}-times`}>
        {TIME_SUGGESTIONS.map(time => <option key={time} value={time} />)}
      </datalist>
      {invalid && <span id={`${id}-error`} className="cal-error">Use 24-hour time, like 14:30.</span>}
    </label>
  );
}
