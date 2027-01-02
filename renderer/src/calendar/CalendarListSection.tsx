import { useId, useState } from 'react';
import { Bell, BellOff, Check, ListFilter, Plus, Trash2 } from 'lucide-react';
import type { Account, CalendarListEntry, CalendarSettings } from '../../../shared/types';
import { Button, IconButton, MenuItem, MenuLabel, MenuSeparator, Popover, usePopover } from '../components/ui';
import { calendarListColor } from './calendarEventColors';
import { eventColorStyle } from './CalendarEventChip';

export interface CalendarListSectionProps {
  accounts: Account[];
  accountEmail: string;
  calendars: CalendarListEntry[];
  mutationAccount: string;
  settings: CalendarSettings;
  isSyncing?: boolean;
  onAccountChange: (email: string) => void;
  onAuthorize: () => void;
  onApplyCalendarSet: (setId: string) => void;
  onCreateCalendarSet: (name?: string) => void;
  onDeleteCalendarSet: () => void;
  onToggleCalendar: (accountId: string, calendarId: string) => void;
  onToggleCalendarAlerts: (accountId: string, calendarId: string) => void;
}

export function CalendarListSection(props: CalendarListSectionProps) {
  const id = useId();
  const menu = usePopover();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const { settings, calendars, accounts } = props;
  const multiAccount = accounts.length > 1;
  const hasSets = settings.calendarSets.length > 0 || calendars.length > 1;
  const activeSet = settings.calendarSets.find(set => set.id === settings.activeCalendarSetId);
  const scope = [multiAccount && props.accountEmail !== 'unified' ? props.accountEmail : null, activeSet?.name].filter(Boolean).join(' · ');
  const groups = [...new Set(calendars.map(calendar => calendar.accountId))];
  const hidden = settings.hiddenCalendarIds || [];
  const muted = settings.mutedNotificationCalendarKeys || [];

  const close = () => { menu.close(); setNaming(false); setName(''); };
  const pick = (action: () => void) => () => { menu.anchor?.focus(); close(); action(); };
  const save = () => {
    if (!name.trim()) return;
    props.onCreateCalendarSet(name.trim());
    menu.anchor?.focus();
    close();
  };
  const trigger = { 'aria-haspopup': 'menu' as const, 'aria-expanded': menu.open, onClick: (event: { currentTarget: HTMLButtonElement }) => {
    setNaming(false); setName(''); menu.triggerProps.onClick(event);
  } };

  return (
    <section aria-labelledby={id}>
      <div className="cal-nav-head">
        <h2 id={id}>Calendars</h2>
        {(multiAccount || hasSets) && <IconButton icon={ListFilter} size="sm" label="Accounts and calendar sets" active={Boolean(scope)} {...trigger} />}
      </div>
      {scope && (
        <button type="button" className="cal-scope" title={`Showing ${scope}`} {...trigger}><span>{scope}</span></button>
      )}

      {calendars.length === 0 && (
        <div className="cal-nav-note">
          {props.isSyncing ? 'Loading calendars…' : 'No calendars connected.'}
          {!props.isSyncing && props.mutationAccount && <div><Button size="sm" onClick={props.onAuthorize}>Connect calendar</Button></div>}
        </div>
      )}

      {groups.map(accountId => (
        <div key={accountId}>
          {props.accountEmail === 'unified' && (groups.length > 1 || multiAccount) && <div className="cal-nav-sub" title={accountId}>{accountId}</div>}
          <ul>
            {calendars.filter(calendar => calendar.accountId === accountId).map(calendar => {
              const key = `${calendar.accountId}:${calendar.id}`;
              const visible = !hidden.includes(key) && !hidden.includes(calendar.id);
              const alertsMuted = muted.includes(key);
              return (
                <li key={key} className="cal-list-row">
                  <label title={[calendar.summary, calendar.primary ? 'Main calendar' : null, calendar.accountId].filter(Boolean).join(' · ')}>
                    <input type="checkbox" className="sr-only" checked={visible} onChange={() => props.onToggleCalendar(calendar.accountId, calendar.id)} />
                    <span className="cal-check" aria-hidden="true" data-on={visible || undefined} style={eventColorStyle(calendarListColor(calendar))}>
                      {visible && <Check />}
                    </span>
                    <span>{calendar.summary}</span>
                  </label>
                  <IconButton
                    icon={alertsMuted ? BellOff : Bell}
                    size="sm"
                    className="cal-reveal"
                    active={alertsMuted}
                    label={`${alertsMuted ? 'Turn alerts on' : 'Mute alerts'} for ${calendar.summary}`}
                    title={alertsMuted ? 'Turn alerts on for this calendar' : 'Mute alerts for this calendar'}
                    onClick={() => props.onToggleCalendarAlerts(calendar.accountId, calendar.id)}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {menu.anchor && !naming && (
        <Popover key="menu" anchor={menu.anchor} onClose={close} label="Accounts and calendar sets" width={260} menu>
          {multiAccount && (
            <>
              <MenuLabel>Account</MenuLabel>
              <MenuItem checked={props.accountEmail === 'unified'} onSelect={pick(() => props.onAccountChange('unified'))}>All accounts</MenuItem>
              {accounts.map(account => (
                <MenuItem key={account.id} checked={props.accountEmail === account.email} onSelect={pick(() => props.onAccountChange(account.email))}>{account.email}</MenuItem>
              ))}
            </>
          )}
          {multiAccount && hasSets && <MenuSeparator />}
          {hasSets && (
            <>
              <MenuLabel>Calendar set</MenuLabel>
              <MenuItem checked={!settings.activeCalendarSetId} onSelect={pick(() => props.onApplyCalendarSet(''))}>All calendars</MenuItem>
              {settings.calendarSets.map(set => (
                <MenuItem key={set.id} checked={settings.activeCalendarSetId === set.id} onSelect={pick(() => props.onApplyCalendarSet(set.id))}>{set.name}</MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem icon={Plus} onSelect={() => setNaming(true)}>Save shown calendars as a set…</MenuItem>
              {activeSet && <MenuItem icon={Trash2} tone="danger" onSelect={pick(props.onDeleteCalendarSet)}>Delete “{activeSet.name}”</MenuItem>}
            </>
          )}
        </Popover>
      )}
      {menu.anchor && naming && (
        <Popover key="name" anchor={menu.anchor} onClose={close} label="New calendar set" width={260}>
          <form className="cal-set-form" onSubmit={event => { event.preventDefault(); save(); }}>
            <label className="cal-field">
              <span className="cal-field-label">Name for the calendars shown now</span>
              <input className="ui-input" value={name} placeholder="Calendar set name" aria-label="Calendar set name" onChange={event => setName(event.target.value)} />
            </label>
            <div>
              <Button size="sm" variant="ghost" onClick={pick(() => undefined)}>Cancel</Button>
              <Button size="sm" variant="primary" type="submit" disabled={!name.trim()}>Save set</Button>
            </div>
          </form>
        </Popover>
      )}
    </section>
  );
}
