// Small building blocks of the calendar, on top of the shared controls in `components/ui`.
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cx, IconButton } from '../components/ui';
import './calendarHarbor.css';
import './calendarViews.css';
import './calendarPanels.css';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  title?: string;
}

/** Segmented choice that may have no value yet and may be disabled (RSVP). */
export function CalendarSegmented<T extends string>({ label, options, value, onChange, disabled = false, className }: {
  label: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx('ui-seg cal-seg', className)}>
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={option.id === value} disabled={disabled}
          title={option.title} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Top row of the event panel: an optional heading, actions, and Close. */
export function CalendarPanelHeader({ id, title, onClose, children }: { id?: string; title?: string; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="cal-panel-head">
      {title ? <h2 id={id}>{title}</h2> : <span className="flex-1" />}
      {children}
      <IconButton icon={X} label="Close" title="Close (Esc)" onClick={onClose} />
    </div>
  );
}

export function CalendarField({ label, htmlFor, children, hint, className }: {
  label: string; htmlFor: string; children: ReactNode; hint?: ReactNode; className?: string;
}) {
  return (
    <div className={cx('cal-field', className)}>
      <label htmlFor={htmlFor} className="cal-field-label">{label}</label>
      {children}
      {hint}
    </div>
  );
}
