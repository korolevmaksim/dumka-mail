// The building blocks of every settings page: groups, cards, rows, fields and
// disclosures. A row is a title, one line that says what the setting does in
// its current state, and the control on the right.
import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Kbd, Segmented } from '../../ui';
import { Select, Toggle, type SelectOption } from '../SettingsControls';
import { useRevealable } from '../settingsContext';

type DataAttributes = { [key: `data-${string}`]: string | boolean | undefined };

/** Several groups that one older settings tab used to hold. */
export function SettingsAnchor({ anchor, children, ...rest }: { anchor: string; children: ReactNode } & DataAttributes) {
  return <div className="st-stack" data-settings-anchor={anchor} {...rest}>{children}</div>;
}

export function SettingsCard({ children, label, ...rest }: { children: ReactNode; label?: string } & DataAttributes) {
  return <div role={label ? 'group' : undefined} aria-label={label} className="ui-card st-card" {...rest}>{children}</div>;
}

export function SettingsGroup({ title, note, actions, anchor, children, ...rest }: {
  title?: string; note?: ReactNode; actions?: ReactNode; anchor?: string; children: ReactNode;
} & DataAttributes) {
  const titleId = useId();
  return (
    <section className="st-group" aria-labelledby={title ? titleId : undefined} data-settings-anchor={anchor} {...rest}>
      {(title || actions) && (
        <div className="st-group-head">
          {title && <h3 id={titleId} className="st-group-title">{title}</h3>}
          {actions && <div className="st-group-actions">{actions}</div>}
        </div>
      )}
      {note && <p className="st-group-note">{note}</p>}
      {children}
    </section>
  );
}

/** Free-form content inside a card. */
export function SettingsBlock({ children, inset = false, ...rest }: { children: ReactNode; inset?: boolean } & HTMLAttributes<HTMLDivElement> & DataAttributes) {
  return <div className="st-block" data-inset={inset || undefined} {...rest}>{children}</div>;
}

export function SettingsEmpty({ children }: { children: ReactNode }) {
  return <p className="st-empty">{children}</p>;
}

export interface RowIds { titleId: string; descriptionId: string; controlId: string }

export interface SettingRowProps {
  rowKey: string;
  title: string;
  description?: ReactNode;
  /** Renders the control; receives ids so it can be labelled and described. */
  control?: (ids: RowIds) => ReactNode;
  /** Title becomes a `<label>` for the control (selects, inputs). */
  labelForControl?: boolean;
  /** Shown before the text (an avatar or icon). */
  leading?: ReactNode;
  /** Shown after the title (a tag). */
  badge?: ReactNode;
  disabled?: boolean;
  compact?: boolean;
  clamp?: boolean;
  children?: ReactNode;
  attrs?: DataAttributes & Pick<HTMLAttributes<HTMLDivElement>, 'id' | 'style' | 'draggable' | 'onDragStart' | 'onDragOver' | 'onDragEnter' | 'onDragEnd' | 'onDrop'>;
}

export function SettingRow({ rowKey, title, description, control, labelForControl = false, leading, badge, disabled, compact, clamp, children, attrs }: SettingRowProps) {
  const titleId = useId();
  const descriptionId = useId();
  const controlId = useId();
  const heading = labelForControl
    ? <label id={titleId} htmlFor={controlId} className="st-title">{title}</label>
    : <span id={titleId} className="st-title">{title}</span>;
  const text = (
    <div className="st-row-text">
      {badge ? <div className="st-title-line">{heading}{badge}</div> : heading}
      {description && <span id={descriptionId} className="st-desc" data-clamp={clamp || undefined}>{description}</span>}
    </div>
  );
  return (
    <div
      {...attrs}
      className="st-row"
      data-setting-row={rowKey}
      data-disabled={disabled || undefined}
      data-compact={compact || undefined}
      role="group"
      aria-labelledby={titleId}
    >
      <div className="st-row-main">
        {leading ? <div className="st-row-lead">{leading}{text}</div> : text}
        {control && <div className="st-ctl">{control({ titleId, descriptionId, controlId })}</div>}
      </div>
      {children}
    </div>
  );
}

type RowBase = Omit<SettingRowProps, 'control' | 'labelForControl'>;

/** A row whose control is a switch; `description` describes the state the switch is in. */
export function SettingToggleRow({ checked, onChange, before, ...row }: RowBase & {
  checked: boolean; onChange: (value: boolean) => void; before?: ReactNode;
}) {
  return (
    <SettingRow
      {...row}
      control={({ titleId, descriptionId, controlId }) => (
        <>
          {before}
          <Toggle id={controlId} checked={checked} onChange={onChange} disabled={row.disabled}
            ariaLabelledBy={titleId} ariaDescribedBy={row.description ? descriptionId : undefined} />
        </>
      )}
    />
  );
}

export function SettingSelectRow<T extends string | number>({ value, options, onChange, before, ...row }: RowBase & {
  value: T; options: ReadonlyArray<SelectOption<T>>; onChange: (value: T) => void; before?: ReactNode;
}) {
  return (
    <SettingRow
      {...row}
      labelForControl
      control={({ descriptionId, controlId }) => (
        <>
          {before}
          <Select id={controlId} value={value} options={options} onChange={onChange} disabled={row.disabled}
            aria-describedby={row.description ? descriptionId : undefined} />
        </>
      )}
    />
  );
}

export function SettingSegmentedRow<T extends string>({ value, options, onChange, ...row }: RowBase & {
  value: T; options: ReadonlyArray<{ value: T; label: ReactNode; title?: string }>; onChange: (value: T) => void;
}) {
  return <SettingRow {...row} control={() => <Segmented label={row.title} value={value} options={options} onChange={onChange} />} />;
}

/** A labelled form field. With `htmlFor` the label points at that control; without it the label wraps it. */
export function Field({ label, hint, htmlFor, hintId, group = false, children }: {
  label: string; hint?: ReactNode; htmlFor?: string; hintId?: string; group?: boolean; children: ReactNode;
}) {
  const hintNode = hint ? <span id={hintId} className="st-desc">{hint}</span> : null;
  if (htmlFor || group) {
    return (
      <div className="st-field" role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
        {htmlFor ? <label htmlFor={htmlFor} className="st-field-label">{label}</label> : <span className="st-field-label">{label}</span>}
        {children}
        {hintNode}
      </div>
    );
  }
  const wrapped = (
    <label className="st-field">
      <span className="st-field-label">{label}</span>
      {children}
    </label>
  );
  return hintNode ? <div className="st-field">{wrapped}{hintNode}</div> : wrapped;
}

/** Collapsed content. `holds` lists what inside it can be asked for, which opens it. */
export function SettingsDisclosure({ anchor, title = 'Advanced', summary, holds = [], children }: {
  anchor: string; title?: string; summary?: string; holds?: readonly string[]; children: ReactNode;
}) {
  const [open, setOpen] = useRevealable([anchor, ...holds]);
  const bodyId = useId();
  return (
    <section className="st-disclosure" data-settings-anchor={anchor} data-settings-disclosure={anchor}>
      <button type="button" className="st-disclosure-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
        <ChevronRight aria-hidden="true" />
        <span>{title}{summary && <> <small>{summary}</small></>}</span>
      </button>
      <div id={bodyId} className="st-disclosure-body" hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}

/** Key caps for a binding such as `⌘⇧E / E` (alternatives) or `G/⇧G`. */
export function KeyCaps({ keys }: { keys: string }) {
  return (
    <span className="st-keys">
      {keys.split(' / ').map((alternative, index) => (
        <span key={`${alternative}-${index}`} className="st-keys">
          {index > 0 && <span className="st-desc">or</span>}
          <Kbd>{alternative}</Kbd>
        </span>
      ))}
    </span>
  );
}
