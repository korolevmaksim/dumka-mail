import React from 'react';

// Harbor type scale, all responsive to --font-scale: 13px regular UI,
// 12px metadata. Page titles live in SettingsPageParts. Colors and radii use
// the theme variables so the Harbor palette in index.css applies everywhere.

// Premium iOS-style switch (replaces raw <input type=checkbox>).
// Harbor: 34x20 track, 16px thumb, --accent-fill when on.
export function Toggle({
  checked,
  onChange,
  disabled = false,
  id,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
}: {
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
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      // The track is 34×20; the invisible `before` extends the hit area to at least 40×28.
      className={`relative inline-flex h-[20px] w-[34px] shrink-0 items-center rounded-full transition-colors duration-150 cursor-pointer before:absolute before:-inset-x-[3px] before:-inset-y-[4px] before:content-[''] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-2 ${
        checked ? 'bg-[var(--accent-fill)]' : 'bg-[var(--control-border)]'
      }`}
    >
      <span
        className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-[16px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

// A labelled settings row with a trailing switch, density-aware height.
export function SettingsToggleRow({
  title,
  desc,
  checked,
  onChange,
  disabled = false,
}: {
  title: string;
  desc?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 min-h-[var(--settings-row-min-h)] py-[var(--settings-row-py)]">
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)]">{title}</span>
        {desc && <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] font-normal">{desc}</span>}
      </div>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

// Accent-icon pane header (icon + title + subtitle).
export function SettingsPaneHeader({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-start gap-2.5 mb-1">
      <span className="flex items-center justify-center w-[30px] h-[30px] rounded-[var(--control-radius)] bg-[var(--accent-surface)] shrink-0 mt-0.5">
        <Icon className="w-[16px] h-[16px] text-[var(--accent-solid)]" />
      </span>
      <div className="flex flex-col">
        <h2 className="text-[calc(17px*var(--font-scale))] font-semibold text-[var(--text-primary)] leading-tight">{title}</h2>
        {subtitle && <p className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );
}

/** Marks whether an account setting follows the app default or is set for this account. */
export function SettingSourceBadge({ source }: { source: 'app' | 'account' }) {
  const customised = source === 'account';
  return (
    <span
      data-setting-source={source}
      className={`inline-flex shrink-0 items-center rounded-[5px] border px-1.5 py-0.5 text-[calc(12px*var(--font-scale))] font-medium leading-none ${
        customised
          ? 'border-[var(--accent-solid)] bg-[var(--accent-surface)] text-[var(--accent-solid)]'
          : 'border-dashed border-[var(--strong-border)] text-[var(--text-secondary)]'
      }`}
    >
      {customised ? 'Customised' : 'App default'}
    </span>
  );
}

/** Shared focus ring + sizing for small settings buttons. Harbor: control-radius, 13px. */
export const SETTINGS_BUTTON_CLASS = 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--control-radius)] border border-[var(--border)] bg-[var(--panel-bg)] px-3 h-[var(--settings-control-h)] text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)] cursor-pointer transition-colors hover:border-[var(--strong-border)] hover:bg-[var(--hover-row)] disabled:cursor-default disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-2';

/** The one filled button of a settings form. Uses --accent-fill with --on-accent text. */
export const SETTINGS_PRIMARY_BUTTON_CLASS = 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--control-radius)] border border-transparent bg-[var(--accent-fill)] px-3.5 h-[var(--settings-control-h)] text-[calc(13px*var(--font-scale))] font-semibold text-[var(--on-accent)] cursor-pointer transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-2';

/** Danger-variant outlined button for destructive actions. */
export const SETTINGS_DANGER_BUTTON_CLASS = 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--control-radius)] border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] bg-[var(--panel-bg)] px-3 h-[var(--settings-control-h)] text-[calc(13px*var(--font-scale))] font-medium text-[var(--danger-solid)] cursor-pointer transition-colors hover:border-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] disabled:cursor-default disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-2';

export const SETTINGS_SELECT_CLASS = 'shrink-0 cursor-pointer rounded-[var(--control-radius)] border border-[var(--control-border)] bg-[var(--panel-bg)] px-2 h-[var(--settings-control-h)] text-[calc(13px*var(--font-scale))] text-[var(--text-primary)] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-2 disabled:opacity-50';

export const SETTINGS_INPUT_CLASS = 'w-full rounded-[var(--control-radius)] border border-[var(--control-border)] bg-[var(--panel-bg)] px-2.5 h-[var(--settings-control-h)] text-[calc(13px*var(--font-scale))] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-solid)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-1 disabled:opacity-50';
