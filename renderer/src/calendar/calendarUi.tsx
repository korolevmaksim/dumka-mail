// Controls of the calendar in Harbor's visual language: calm teal ink,
// hairline surfaces, crisp focus rings, and --font-scale responsive typography.
// Pure theme tokens only so light/dark, classic/soft, custom accents and
// density stay in sync with index.css.
import type { ReactNode } from 'react';
import './calendarHarbor.css';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]';

const BUTTON_BASE = `inline-flex min-h-[34px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--control-radius)] border px-3 py-1.5 text-[calc(13px*var(--font-scale))] font-medium leading-none transition-colors disabled:cursor-default disabled:opacity-45 motion-reduce:transition-none ${FOCUS}`;

/** Outlined secondary action button. */
export const CAL_BUTTON = `${BUTTON_BASE} border-[var(--strong-border)] bg-[var(--raised-surface)] text-[var(--text-primary)] hover:bg-[var(--hover-row)]`;

/** The one solid primary button of a surface (`New event`, `Save`, `Import`, `Connect Calendar`). */
export const CAL_PRIMARY_BUTTON = `${BUTTON_BASE} border-transparent bg-[var(--accent-fill)] font-semibold text-[var(--on-accent)] hover:opacity-90`;

/** Soft accent button (for primary-contextual actions like Join video call). */
export const CAL_ACCENT_BUTTON = `${BUTTON_BASE} border-[var(--cal-accent-ring)] bg-[var(--cal-accent-tint)] font-semibold text-[var(--cal-accent-text)] hover:opacity-90`;

/** Active/pressed state for toggleable action buttons (e.g. chosen RSVP answer). */
export const CAL_PRESSED_BUTTON = `${BUTTON_BASE} dm-calendar-btn-pressed font-semibold`;

/** Borderless text button (`More`, `Cancel`). */
export const CAL_QUIET_BUTTON = `${BUTTON_BASE} border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)]`;

/** Destructive action before confirmation. */
export const CAL_DANGER_BUTTON = `${BUTTON_BASE} border-[var(--strong-border)] bg-[var(--raised-surface)] text-[var(--danger-solid)] hover:bg-[var(--cal-danger-bg)] hover:border-[var(--cal-danger-border)]`;

/** Destructive action at confirmation. */
export const CAL_DANGER_FILL_BUTTON = `${BUTTON_BASE} border-transparent bg-[var(--danger-fill)] font-semibold text-[var(--on-accent)] hover:opacity-90`;

/** Compact 34 × 34 icon-only toolbar button; always pair with `title` and `aria-label`. */
export const CAL_ICON_BUTTON = `inline-flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--control-radius)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)] disabled:cursor-default disabled:opacity-45 motion-reduce:transition-none ${FOCUS}`;

/** 28 × 28 icon button for sidebar and panel headers. */
export const CAL_SMALL_ICON_BUTTON = `inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--control-radius)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)] disabled:cursor-default disabled:opacity-45 motion-reduce:transition-none ${FOCUS}`;

/** Inline text link in Harbor accent ink. */
export const CAL_LINK = `inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-[var(--row-radius)] text-[calc(13px*var(--font-scale))] font-medium text-[var(--cal-accent-text)] hover:underline ${FOCUS}`;

/** Form field input, select and textarea classes (Harbor 13px scaled, WCAG 1.4.11 control border). */
export const CAL_INPUT = 'dm-cal-input';
export const CAL_SELECT = 'dm-cal-select cursor-pointer';
export const CAL_TEXTAREA = 'dm-cal-textarea';

/** Field label above an input (12px metadata scale). */
export const CAL_FIELD_LABEL = 'text-[calc(12px*var(--font-scale))] font-medium text-[var(--text-secondary)]';

/** Section heading inside sidebar or inspector (12px metadata scale). */
export const CAL_SECTION_HEADING = 'text-[calc(12px*var(--font-scale))] font-semibold text-[var(--text-secondary)]';

export const CAL_FOCUS = FOCUS;

/** Key cap (`Today T`, `Yes Y`). Hidden from assistive tech; the button carries `aria-keyshortcuts`. */
export function CalendarKeyCap({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden="true"
      className="inline-flex min-w-[18px] items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--app-bg)] px-1 font-mono text-[calc(11px*var(--font-scale))] font-medium leading-[15px] text-[var(--text-secondary)]"
    >
      {children}
    </kbd>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  title?: string;
}

/** Segmented switch (view picker, RSVP). Buttons with `aria-pressed`. */
export function CalendarSegmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  className = '',
}: {
  label: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`dm-calendar-segmented inline-flex min-h-[34px] shrink-0 items-stretch gap-0.5 border p-[3px] ${className}`}
    >
      {options.map(option => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            title={option.title}
            onClick={() => onChange(option.id)}
            className={`dm-calendar-view-button inline-flex min-w-7 cursor-pointer items-center justify-center rounded-[calc(var(--control-radius)-2px)] px-2.5 py-1 text-[calc(13px*var(--font-scale))] leading-none transition-colors disabled:cursor-default disabled:opacity-45 motion-reduce:transition-none ${FOCUS} ${
              active
                ? 'font-semibold'
                : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
