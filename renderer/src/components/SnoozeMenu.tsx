import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarClock, CalendarRange, Clock, Sofa, Sun, Sunrise, Sunset, X, type LucideIcon } from 'lucide-react';
import { normalizeClockInput, parseReminderInput } from '../../../shared/reminderInput';
import { describeReminder, describeSnoozeOption, reminderDate, snoozeOptions, type SnoozeOption } from '../../../shared/reminders';
import { useEscapeLayer } from '../hooks/useEscapeLayer';
import { Button, cx, IconButton, MenuSeparator, placePopover, type PopoverPlacement } from './ui';
import './common/menus.css';

const ICONS: Record<SnoozeOption['id'], LucideIcon> = {
  laterToday: Sunrise, thisEvening: Sunset, tomorrow: Sun, thisWeekend: Sofa, nextWeek: CalendarRange,
};

const pad2 = (value: number) => String(value).padStart(2, '0');
const toDateInputValue = (date: Date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const toTimeInputValue = (date: Date) => `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

function dateFromInputs(dateValue: string, timeValue: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const time = normalizeClockInput(timeValue);
  if (!dateMatch || !time) return null;
  const [year, month, day] = [Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3])];
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date(year, month, day, hours, minutes, 0, 0);
  const exact = date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
    && date.getHours() === hours && date.getMinutes() === minutes;
  return exact ? date : null;
}

/** The Snooze button that opened the menu, when it was opened with one. */
function snoozeTrigger(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const element = document.activeElement;
  if (!(element instanceof HTMLButtonElement) || element.closest('[data-thread-row]')) return null;
  const name = `${element.getAttribute('aria-label') || ''} ${element.title} ${element.textContent || ''}`;
  return /snooze/i.test(name) ? element : null;
}

interface Choice { key: string; title: string; hint?: string; icon: LucideIcon; date: Date }

// Snooze picker. The field takes focus: arrows and Enter choose a preset, typed
// text ("fri 14:00") is understood, and an exact date and time can be set.
export function SnoozeMenu({
  onPick,
  onClose,
  align = 'right',
  floating = false,
  targetSubject,
}: {
  onPick: (date: Date) => void | Promise<void>;
  onClose: () => void;
  align?: 'left' | 'right';
  floating?: boolean;
  targetSubject?: string;
}) {
  // Esc closes the picker first, wherever focus is (also inside the composer).
  useEscapeLayer(true, onClose);
  const now = useMemo(() => new Date(), []);
  const presets = useMemo(() => snoozeOptions(now), [now]);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const statusId = useId();
  const listId = useId();
  const [opener] = useState(() => (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const [anchor] = useState(() => (floating ? snoozeTrigger() : null));
  const [place, setPlace] = useState<PopoverPlacement | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);
  const defaultCustomDate = useMemo(() => reminderDate('tomorrow', now) || new Date(now.getTime() + 86_400_000), [now]);
  const [customDate, setCustomDate] = useState(() => toDateInputValue(defaultCustomDate));
  const [customTime, setCustomTime] = useState(() => toTimeInputValue(defaultCustomDate));
  const parsed = useMemo(() => parseReminderInput(query, now), [query, now]);
  const customDateTime = useMemo(() => dateFromInputs(customDate, customTime), [customDate, customTime]);
  const customIsFuture = Boolean(customDateTime && customDateTime.getTime() > Date.now());

  const choices = useMemo<Choice[]>(() => {
    const typed = query.trim().toLowerCase();
    const matching = presets
      .filter(preset => !typed || (preset.title.toLowerCase().includes(typed) && preset.date.getTime() !== parsed?.getTime()))
      .map(preset => ({ key: preset.id, title: preset.title, hint: describeSnoozeOption(preset.date, now), icon: ICONS[preset.id], date: preset.date }));
    return parsed ? [{ key: 'typed', title: describeReminder(parsed, now), icon: Clock, date: parsed }, ...matching] : matching;
  }, [presets, parsed, query, now]);
  const active = choices[Math.min(activeIndex, choices.length - 1)];

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    if (!floating) return;
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [floating, opener]);

  useEffect(() => { if (custom) dateRef.current?.focus({ preventScroll: true }); }, [custom]);

  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (!anchor || !surface) return;
    const update = () => setPlace(placePopover(anchor.getBoundingClientRect(),
      { width: surface.offsetWidth, height: surface.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(surface);
    return () => observer.disconnect();
  }, [anchor]);

  const pick = async (date: Date) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onPick(date);
      onClose();
    } catch (error) {
      console.error('Failed to snooze:', error);
      setIsSubmitting(false);
      setSubmitError('Could not snooze. Please try again.');
    }
  };

  const pickCustom = () => {
    if (!customDateTime || customDateTime.getTime() <= Date.now()) {
      setSubmitError('Choose a date and time in the future.');
      return;
    }
    void pick(customDateTime);
  };

  const openCustom = () => {
    if (parsed) { setCustomDate(toDateInputValue(parsed)); setCustomTime(toTimeInputValue(parsed)); }
    setCustom(true);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.target !== inputRef.current) {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); pickCustom(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (choices.length) setActiveIndex((Math.min(activeIndex, choices.length - 1) + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (active) void pick(active.date);
    else setSubmitError('Enter a time like “tomorrow 10:00” or pick a date.');
  };

  const centered = floating && !anchor;
  const surface = (
    <div
      ref={surfaceRef}
      // `dm-overlay` lets the composer's popover host this menu.
      className={cx('ui-pop menu-surface', !floating && 'dm-overlay menu-anchored', centered && 'menu-floating')}
      data-align={floating ? undefined : align}
      style={anchor ? { width: 340, left: place?.left ?? 0, top: place?.top ?? 0 } : undefined}
      onClick={e => e.stopPropagation()}
      onKeyDown={handleKeyDown}
      role="dialog"
      aria-modal={centered || undefined}
      aria-label="Snooze"
      aria-busy={isSubmitting}
      aria-describedby={isSubmitting || submitError ? statusId : undefined}
    >
      {(centered || targetSubject) && (
        <div className="menu-head">
          <div>
            <strong>Snooze until</strong>
            {targetSubject && <span className="ui-meta" title={targetSubject}>{targetSubject}</span>}
          </div>
          <IconButton icon={X} size="sm" label="Close" onClick={onClose} />
        </div>
      )}
      <div className="ui-search menu-input">
        <Clock aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Snooze until"
          aria-expanded={choices.length > 0}
          aria-controls={listId}
          aria-activedescendant={active ? `${listId}-${active.key}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Try “fri 14:00” or “in 3 days”"
          value={query}
          onChange={e => { setQuery(e.target.value); setActiveIndex(0); setSubmitError(null); }}
        />
      </div>
      {(isSubmitting || submitError) && (
        <div id={statusId} role="status" aria-live="polite" className="menu-status" data-error={submitError ? true : undefined}>
          {submitError || 'Snoozing…'}
        </div>
      )}
      <div id={listId} role="listbox" aria-label="Times" className="menu-list">
        {choices.map((choice, index) => (
          <button key={choice.key} id={`${listId}-${choice.key}`} type="button" role="option" tabIndex={-1}
            className="ui-menu-item" aria-selected={choice === active} data-active={choice === active || undefined}
            disabled={isSubmitting} onMouseMove={() => setActiveIndex(index)} onMouseDown={e => e.preventDefault()}
            onClick={() => void pick(choice.date)}>
            <choice.icon aria-hidden="true" />
            <span className="menu-text">{choice.title}</span>
            {choice.hint ? <span className="ui-meta shrink-0">{choice.hint}</span> : <kbd aria-hidden="true">↵</kbd>}
          </button>
        ))}
      </div>
      {choices.length === 0 && !submitError && <p className="menu-note">Try “tomorrow 10:00”, “mon” or “in 2 hours”.</p>}
      <MenuSeparator />
      {custom ? (
        <div className="snooze-custom">
          <div className="snooze-custom-fields">
            <input ref={dateRef} type="date" className="ui-input" aria-label="Date" min={toDateInputValue(now)}
              value={customDate} disabled={isSubmitting} onChange={e => { setCustomDate(e.target.value); setSubmitError(null); }} />
            <input type="text" inputMode="numeric" className="ui-input" aria-label="Time" placeholder="09:00" maxLength={8}
              value={customTime} disabled={isSubmitting} autoComplete="off"
              onFocus={e => e.currentTarget.select()}
              onBlur={() => setCustomTime(value => normalizeClockInput(value) ?? value)}
              onChange={e => { setCustomTime(e.target.value); setSubmitError(null); }} />
          </div>
          <div className="snooze-custom-foot">
            <span className="ui-meta truncate" data-error={customIsFuture ? undefined : true}>
              {!customDateTime ? 'Enter a date and a time like 14:30' : customIsFuture ? describeReminder(customDateTime, now) : 'This time has passed'}
            </span>
            <Button variant="primary" size="sm" disabled={!customIsFuture || isSubmitting} onClick={pickCustom}>Snooze</Button>
          </div>
        </div>
      ) : (
        <button type="button" className="ui-menu-item" disabled={isSubmitting} onClick={openCustom}>
          <CalendarClock aria-hidden="true" /><span className="menu-text">Pick date and time…</span>
        </button>
      )}
    </div>
  );

  if (!floating) return surface;
  return centered
    ? <div className="ui-scrim menu-scrim" onClick={onClose}>{surface}</div>
    : <><div className="fixed inset-0 z-[110]" aria-hidden="true" onClick={onClose} />{surface}</>;
}
