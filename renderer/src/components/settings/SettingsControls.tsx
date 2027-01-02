// Settings controls on top of the shared ones in `components/ui`.
import { useEffect, useState, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertCircle, Check, Trash2 } from 'lucide-react';
import { IconButton, Tag, cx } from '../ui';
import { clampNumber, normalizeClock } from './settingsValues';

/** The shared switch, with the labelling attributes a settings row needs. */
export function Toggle({ checked, onChange, disabled = false, id, ariaLabel, ariaLabelledBy, ariaDescribedBy }: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      className="ui-switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
    />
  );
}

/** Marks an account setting that differs from the app default. */
export function SettingSourceBadge({ source }: { source: 'app' | 'account' }) {
  return (
    <span data-setting-source={source} hidden={source !== 'account'}>
      {source === 'account' && <Tag tone="accent">This account only</Tag>}
    </span>
  );
}

export interface SelectOption<T extends string | number> { value: T; label: string }

type NativeSelect = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'> & { ref?: Ref<HTMLSelectElement> };

export function Select<T extends string | number>({ value, options, onChange, full = false, className, ...rest }: NativeSelect & {
  value: T; options: ReadonlyArray<SelectOption<T>>; onChange: (next: T) => void; full?: boolean;
}) {
  return (
    <select
      {...rest}
      className={cx('ui-input', full ? 'st-select-full' : 'st-select', className)}
      value={String(value)}
      onChange={event => {
        const option = options.find(candidate => String(candidate.value) === event.target.value);
        if (option) onChange(option.value);
      }}
    >
      {options.map(option => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
    </select>
  );
}

type NativeInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'width'> & { ref?: Ref<HTMLInputElement> };

export function TextInput({ value, onChange, width, className, type = 'text', ...rest }: NativeInput & {
  value: string; onChange: (next: string) => void; width?: 'md' | 'sm' | 'grow';
}) {
  return (
    <input
      {...rest}
      type={type}
      value={value}
      onChange={event => onChange(event.target.value)}
      className={cx('ui-input', width === 'grow' ? 'st-grow' : width && `st-input-${width}`, className)}
    />
  );
}

export function TextArea({ value, onChange, className, rows = 3, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string; onChange: (next: string) => void;
}) {
  return <textarea rows={rows} {...rest} value={value} onChange={event => onChange(event.target.value)} className={cx('ui-input', className)} />;
}

/** A whole number. A value in range applies at once; anything else is brought into range on blur or Enter. */
export function NumberInput({ value, min, max, step = 1, unit, onChange, ...rest }: Omit<NativeInput, 'min' | 'max' | 'step'> & {
  value: number; min: number; max: number; step?: number; unit?: string; onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(current => (current !== '' && Number(current) === value ? current : String(value))), [value]);
  const commit = () => {
    const next = clampNumber(draft, min, max, value);
    setDraft(String(next));
    if (next !== value) onChange(next);
  };
  return (
    <>
      <input
        {...rest}
        type="number"
        className="ui-input st-input-sm"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={event => {
          setDraft(event.target.value);
          const typed = Number(event.target.value);
          if (event.target.value !== '' && Number.isInteger(typed) && typed >= min && typed <= max) onChange(typed);
        }}
        onBlur={commit}
        onKeyDown={event => { if (event.key === 'Enter') commit(); }}
      />
      {unit && <span className="st-unit">{unit}</span>}
    </>
  );
}

/** A 24-hour time, "22:00". Stored once it is a valid time. */
export function TimeInput({ value, onChange, placeholder = '09:00', ...rest }: NativeInput & {
  value: string; onChange: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(current => (normalizeClock(current) === normalizeClock(value) ? current : value)), [value]);
  const invalid = normalizeClock(draft) === null;
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      maxLength={5}
      placeholder={placeholder}
      title={invalid ? 'Use 24-hour time, like 22:00' : rest.title}
      aria-invalid={invalid || undefined}
      className="ui-input st-input-time"
      value={draft}
      onChange={event => {
        const next = event.target.value;
        setDraft(next);
        const clock = normalizeClock(next);
        if (clock && /^\d{2}:\d{2}$/.test(next.trim())) onChange(clock);
      }}
      onBlur={() => {
        const clock = normalizeClock(draft);
        if (clock) {
          setDraft(clock);
          if (clock !== value) onChange(clock);
        } else {
          setDraft(value);
        }
      }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    />
  );
}

export function DeleteButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return <IconButton icon={Trash2} label={label} className="st-danger-icon" onClick={onClick} disabled={disabled} />;
}

export function LinkButton({ children, onClick, disabled, icon, ...rest }: {
  children: ReactNode; onClick: () => void; disabled?: boolean; icon?: ReactNode; 'aria-label'?: string; 'aria-expanded'?: boolean;
}) {
  return <button type="button" className="ui-link" onClick={onClick} disabled={disabled} {...rest}>{icon}{children}</button>;
}

export function StatusText({ tone = 'neutral', children, title }: {
  tone?: 'neutral' | 'success' | 'error' | 'warning'; children: ReactNode; title?: string;
}) {
  const Icon = tone === 'success' ? Check : tone === 'neutral' ? null : AlertCircle;
  return (
    <span className="st-status" data-tone={tone} title={title} role={tone === 'error' ? 'alert' : 'status'}>
      {Icon && <Icon aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
}

export function ProgressBar({ percent, label, done = false }: { percent: number; label: string; done?: boolean }) {
  return (
    <div className="st-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-tone={done ? 'success' : undefined}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

export function Metrics({ label, items }: { label: string; items: Array<{ label: string; value: string; warn?: boolean }> }) {
  return (
    <div className="st-metrics" role="group" aria-label={label}>
      {items.map(item => (
        <div key={item.label} className="st-metric" data-tone={item.warn ? 'warning' : undefined}>
          <b>{item.value}</b><span>{item.label}</span>
        </div>
      ))}
    </div>
  );
}
