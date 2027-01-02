import { useId, useState, type ReactNode } from 'react';
import { BookmarkPlus, ChevronDown, TriangleAlert } from 'lucide-react';
import type { CalendarConflict } from '../../../shared/calendarAvailability';
import { Button, Switch } from '../components/ui';
import { conflictTimeLabel, EVENT_COLOR_OPTIONS, reminderOptions } from '../lib/calendarEventFormHelpers';
import { CalendarField } from './calendarUi';

export function CalendarToggle({ label, checked, onChange, disabled, beside }: {
  label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; beside?: boolean;
}) {
  return (
    <label className="cal-toggle" data-beside={beside || undefined}>
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
      <span aria-hidden="true">{label}</span>
    </label>
  );
}

export function CalendarOverlaps({ conflicts }: { conflicts: CalendarConflict[] }) {
  if (conflicts.length === 0) return null;
  return (
    <div role="status" className="ui-banner cal-overlaps flex-nowrap items-start" data-tone="warning">
      <TriangleAlert aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <b>{conflicts.length === 1 ? 'Overlaps another event' : `Overlaps ${conflicts.length} events`}</b>
        <ul>
          {conflicts.map(conflict => (
            <li key={`${conflict.event.calendarId}:${conflict.event.id}`}>
              <span>{conflict.event.summary || '(No title)'}</span>
              <span>{conflictTimeLabel(conflict)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export type Transparency = 'opaque' | 'transparent';
export type Visibility = 'default' | 'public' | 'private' | 'confidential';
export type SendUpdates = 'all' | 'externalOnly' | 'none';

function Choice<T extends string>({ id, label, value, options, onChange, className }: {
  id: string; label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (value: T) => void; className?: string;
}) {
  return (
    <CalendarField label={label} htmlFor={id} className={className}>
      <select id={id} className="ui-input" value={value} onChange={event => {
        const next = options.find(([option]) => option === event.target.value);
        if (next) onChange(next[0]);
      }}>
        {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
      </select>
    </CalendarField>
  );
}

export function CalendarMoreOptions(props: {
  reminderMinutes: number; onReminder: (minutes: number) => void;
  transparency: Transparency; onTransparency: (value: Transparency) => void;
  visibility: Visibility; onVisibility: (value: Visibility) => void;
  colorId: string; onColor: (value: string) => void;
  sendUpdates: SendUpdates; onSendUpdates: (value: SendUpdates) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" icon={ChevronDown} className="cal-disclose" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? 'Fewer options' : 'More options'}
      </Button>
      {open && (
        <div id={id} className="cal-two">
          <CalendarField label="Reminder" htmlFor={`${id}-reminder`}>
            <select id={`${id}-reminder`} className="ui-input" value={props.reminderMinutes} onChange={event => props.onReminder(Number(event.target.value))}>
              {reminderOptions(props.reminderMinutes).map(([minutes, text]) => <option key={minutes} value={minutes}>{text}</option>)}
            </select>
          </CalendarField>
          <Choice<Transparency> id={`${id}-busy`} label="Show me as" value={props.transparency} onChange={props.onTransparency}
            options={[['opaque', 'Busy'], ['transparent', 'Free']]} />
          <Choice<Visibility> id={`${id}-visibility`} label="Visibility" value={props.visibility} onChange={props.onVisibility}
            options={[['default', 'Calendar default'], ['public', 'Public'], ['private', 'Private'], ['confidential', 'Confidential']]} />
          <Choice<string> id={`${id}-color`} label="Color" value={props.colorId} onChange={props.onColor}
            options={[['', 'Calendar color'], ...EVENT_COLOR_OPTIONS]} />
          <Choice<SendUpdates> id={`${id}-notify`} className="cal-wide" label="Email guests about this change" value={props.sendUpdates} onChange={props.onSendUpdates}
            options={[['all', 'Email all guests'], ['externalOnly', 'Only guests outside my organization'], ['none', "Don't email guests"]]} />
        </div>
      )}
    </>
  );
}

export function CalendarTemplateSaver({ suggestedName, onSave }: { suggestedName: string; onSave: (name: string) => void }) {
  const id = useId();
  const [name, setName] = useState<string | null>(null);
  if (name === null) {
    return <Button variant="ghost" size="sm" icon={BookmarkPlus} className="cal-disclose" onClick={() => setName(suggestedName)}>Save as a template</Button>;
  }
  const save = () => {
    if (!name.trim()) return;
    onSave(name.trim());
    setName(null);
  };
  return (
    <div className="ui-inset cal-inline-form">
      <CalendarField label="Template name" htmlFor={id}>
        <input id={id} className="ui-input" value={name} autoFocus placeholder="Template name" onChange={event => setName(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); save(); }
            else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setName(null); }
          }} />
      </CalendarField>
      <div>
        <Button size="sm" variant="ghost" onClick={() => setName(null)}>Cancel</Button>
        <Button size="sm" variant="primary" disabled={!name.trim()} onClick={save}>Save template</Button>
      </div>
    </div>
  );
}

export const CalendarRow = ({ children }: { children: ReactNode }) => <div className="cal-two">{children}</div>;
