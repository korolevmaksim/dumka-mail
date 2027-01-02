import { useMemo, useState, type ReactNode } from 'react';
import { formatTime, formatWeekdayDay } from '../../../../shared/dateFormat';
import { Clock } from 'lucide-react';
import { Button, MenuLabel, MenuSeparator } from '../ui';
import { ComposeMenuItem } from './ComposeMenuItem';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';

interface SendLaterMenuProps {
  onSchedule: (date: Date) => void;
  onClose?: () => void;
  align?: 'left' | 'right';
  floating?: boolean;
  /** Other ways to send, above the times. */
  before?: ReactNode;
}

function nextAt(hour: number, minute: number, dayOffset = 0): Date {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= Date.now()) {
    date.setDate(date.getDate() + 1);
  }
  return date;
}

function nextWeekdayAt(weekday: number, hour: number, minute: number): Date {
  const date = new Date();
  const daysUntil = (weekday - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + daysUntil);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function toDatetimeLocalValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function fromDatetimeLocalValue(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function SendLaterMenu({ onSchedule, onClose, align = 'right', floating = true, before }: SendLaterMenuProps) {
  // Esc closes this menu, not the draft behind it. Embedded (non-floating) it
  // belongs to its parent menu, which owns Esc.
  useEscapeLayer(floating, onClose);
  const [customValue, setCustomValue] = useState(() => toDatetimeLocalValue(nextAt(9, 0, 1)));
  const [error, setError] = useState('');
  const presets = useMemo(() => [
    { label: 'Tomorrow morning', date: nextAt(9, 0, 1) },
    { label: 'Tomorrow afternoon', date: nextAt(14, 0, 1) },
    { label: 'Next Monday', date: nextWeekdayAt(1, 9, 0) },
  ], []);

  const schedule = (date: Date | null) => {
    if (!date || date.getTime() <= Date.now()) {
      setError('Choose a future time.');
      return;
    }
    onSchedule(date);
    onClose?.();
  };
  return (
    <div className={floating ? 'compose-menu' : undefined} data-align={align} role="group" aria-label="Send later">
      {before && <>{before}<MenuSeparator /></>}
      <MenuLabel>Send later</MenuLabel>
      {presets.map(preset => (
        <ComposeMenuItem key={preset.label} icon={Clock} hint={`${formatWeekdayDay(preset.date)}, ${formatTime(preset.date)}`}
          onSelect={() => schedule(preset.date)}>{preset.label}</ComposeMenuItem>
      ))}
      <MenuSeparator />
      <div className="compose-form">
        <label className="compose-form-label">
          Custom time
          <input type="datetime-local" className="ui-input" value={customValue}
            onChange={(event) => { setCustomValue(event.target.value); setError(''); }} />
        </label>
        {error && <div role="alert" className="compose-error">{error}</div>}
        <Button size="sm" onClick={() => schedule(fromDatetimeLocalValue(customValue))}>Schedule send</Button>
      </div>
    </div>
  );
}
