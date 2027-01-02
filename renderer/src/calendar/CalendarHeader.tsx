import { useState, type ReactNode, type RefObject } from 'react';
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Download, Ellipsis, Globe, Keyboard, LoaderCircle, Plus, RefreshCw, Settings, Upload } from 'lucide-react';
import type { CalendarEvent, CalendarListEntry, CalendarWorkspaceView } from '../../../shared/types';
import { Button, Dialog, IconButton, Kbd, MenuItem, MenuLabel, MenuSeparator, Popover, Tag, usePopover } from '../components/ui';
import { calendarCompactHeaderTitle, calendarHeaderTitle, calendarToolbarTitle, splitTitleYear } from './calendarDateLabels';
import { calendarHeaderLayout } from './calendarLayout';
import { CALENDAR_VIEW_OPTIONS } from './calendarShortcuts';
import { CalendarSearch } from './CalendarSearch';
import './calendarUi';

export { CALENDAR_VIEW_OPTIONS };

interface CalendarHeaderProps {
  anchor: Date;
  view: CalendarWorkspaceView;
  weekStartsOn: 0 | 1;
  /** Width of the workspace in pixels; 0 before it is measured. */
  width?: number;
  fontScale?: number;
  /** Navigation shown in a popover when the app sidebar cannot hold it. */
  navigation?: (close: () => void) => ReactNode;
  navigationAttention?: boolean;
  secondaryTime: string | null;
  secondaryTimeZone: string;
  query: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchResults: CalendarEvent[];
  calendars?: CalendarListEntry[];
  isSyncing: boolean;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
  onChangeView: (view: CalendarWorkspaceView) => void;
  onChangeQuery: (query: string) => void;
  onSelectSearchResult: (event: CalendarEvent) => void;
  onRefresh: () => void;
  onImport: () => void;
  /** Absent while no event is open. */
  onExport?: () => void;
  onOpenSettings?: () => void;
  /** Absent when the app sidebar holds the New event button. */
  onCreate?: () => void;
}

const PERIOD_NAMES: Record<CalendarWorkspaceView, string> = {
  day: 'day', week: 'week', month: 'month', agenda: 'week', quarter: 'quarter', year: 'year',
};

const KEYS: Array<[string, string[]]> = [
  ['New event', ['N', 'C']],
  ['Go to today', ['T']],
  ['Previous or next period', ['←', '→']],
  ['Search events', ['/']],
  ['Day, week, month, agenda', ['D', 'W', 'M', 'A']],
  ['Any view, quarter and year included', ['1–6']],
  ['Move the open event by 15 min', ['⌥←', '⌥→']],
  ['Shorten or lengthen the open event', ['⌥↑', '⌥↓']],
  ['Close the event', ['Esc']],
];

const viewKey = (option: (typeof CALENDAR_VIEW_OPTIONS)[number]) => option.letter?.toUpperCase() || option.shortcut;

function ViewPicker({ view, collapsed, onChange }: { view: CalendarWorkspaceView; collapsed: boolean; onChange: (view: CalendarWorkspaceView) => void }) {
  const menu = usePopover();
  const current = CALENDAR_VIEW_OPTIONS.find(option => option.id === view) || CALENDAR_VIEW_OPTIONS[0];
  const listed = collapsed ? CALENDAR_VIEW_OPTIONS : CALENDAR_VIEW_OPTIONS.filter(option => option.overflow);
  return (
    <>
      {collapsed ? (
        <Button size="sm" aria-haspopup="menu" aria-label={`Calendar view: ${current.label}`} {...menu.triggerProps}>
          {current.label}<ChevronDown aria-hidden="true" />
        </Button>
      ) : (
        <div role="group" aria-label="Calendar view" className="ui-seg cal-views">
          {CALENDAR_VIEW_OPTIONS.filter(option => !option.overflow).map(option => (
            <button key={option.id} type="button" aria-pressed={option.id === view} title={`${option.label} (${viewKey(option)})`}
              onClick={() => onChange(option.id)}>{option.label}</button>
          ))}
          <button type="button" aria-haspopup="menu" data-active={current.overflow || undefined}
            aria-label={current.overflow ? `${current.label}, more views` : 'More views'} title="Quarter and year" {...menu.triggerProps}>
            {current.overflow && current.label}<ChevronDown aria-hidden="true" />
          </button>
        </div>
      )}
      {menu.anchor && (
        <Popover anchor={menu.anchor} onClose={menu.close} label="Calendar views" align="end" menu>
          {listed.map(option => (
            <MenuItem key={option.id} checked={option.id === view} shortcut={viewKey(option)}
              onSelect={() => { menu.anchor?.focus(); menu.close(); onChange(option.id); }}>{option.label}</MenuItem>
          ))}
        </Popover>
      )}
    </>
  );
}

export function CalendarHeader(props: CalendarHeaderProps) {
  const nav = usePopover();
  const more = usePopover();
  const [keysOpen, setKeysOpen] = useState(false);
  const layout = calendarHeaderLayout(props.width || 0, props.fontScale, (props.navigation ? 1 : 0) + (props.onCreate ? 1 : 0));
  const title = calendarHeaderTitle(props.anchor, props.view, props.weekStartsOn);
  const shown = splitTitleYear(layout.compactTitle ? calendarCompactHeaderTitle(props.anchor, props.view, props.weekStartsOn) : calendarToolbarTitle(props.anchor, props.view, props.weekStartsOn));
  const period = PERIOD_NAMES[props.view];
  const run = (action: () => void) => () => { more.anchor?.focus(); more.close(); action(); };

  return (
    <header className="ui-toolbar dm-calendar-header" data-lead={props.navigation ? 'true' : undefined} data-compact={layout.compactTitle || undefined}>
      {props.navigation && (
        <IconButton icon={CalendarRange} className="cal-nav-toggle" label="Calendars and dates" aria-haspopup="dialog"
          data-attention={props.navigationAttention || undefined} {...nav.triggerProps} />
      )}
      {props.navigation && nav.anchor && (
        <Popover anchor={nav.anchor} onClose={nav.close} label="Calendars and dates" width={264} className="cal-nav-pop">
          {props.navigation(nav.close)}
        </Popover>
      )}

      <h1 className="ui-title dm-calendar-title" title={title} aria-live="polite">
        {shown.main}{shown.year && <> <span>{shown.year}</span></>}
      </h1>
      <div className="cal-steps">
        <IconButton icon={ChevronLeft} label={`Previous ${period}`} title={`Previous ${period} (←)`} onClick={props.onPrevious} />
        <Button size="sm" title="Today (T)" aria-keyshortcuts="T" onClick={props.onToday}>Today</Button>
        <IconButton icon={ChevronRight} label={`Next ${period}`} title={`Next ${period} (→)`} onClick={props.onNext} />
      </div>
      {props.secondaryTime && layout.showSecondaryTime && (
        <Tag icon={Globe} className="cal-zone" title={`Second time zone: ${props.secondaryTimeZone}`}>{props.secondaryTime}</Tag>
      )}
      <span className="cal-spacer" />

      <CalendarSearch query={props.query} inputRef={props.searchInputRef} results={props.searchResults} calendars={props.calendars}
        collapsed={layout.collapsedSearch} onChange={props.onChangeQuery} onSelect={props.onSelectSearchResult} />
      <ViewPicker view={props.view} collapsed={layout.collapsedViews} onChange={props.onChangeView} />
      <IconButton icon={props.isSyncing ? LoaderCircle : Ellipsis} className={props.isSyncing ? 'cal-syncing' : undefined}
        label="More calendar actions" title={props.isSyncing ? 'Refreshing…' : 'More calendar actions'} aria-haspopup="menu" {...more.triggerProps} />
      {props.onCreate && (layout.collapsedSearch
        ? <IconButton icon={Plus} label="New event" title="New event (N)" aria-keyshortcuts="N" onClick={props.onCreate} />
        : <Button variant="primary" icon={Plus} title="New event (N)" aria-keyshortcuts="N" onClick={props.onCreate}>New event</Button>)}

      {more.anchor && (
        <Popover anchor={more.anchor} onClose={more.close} label="Calendar actions" align="end" width={250} menu>
          {props.secondaryTime && !layout.showSecondaryTime && <MenuLabel>Now {props.secondaryTime}</MenuLabel>}
          <MenuItem icon={RefreshCw} disabled={props.isSyncing} onSelect={run(props.onRefresh)}>{props.isSyncing ? 'Refreshing…' : 'Refresh calendars'}</MenuItem>
          <MenuItem icon={Upload} onSelect={run(props.onImport)}>Import .ics file…</MenuItem>
          <MenuItem icon={Download} disabled={!props.onExport} detail={props.onExport ? undefined : 'Open an event first'}
            onSelect={run(() => props.onExport?.())}>Export event as .ics…</MenuItem>
          <MenuSeparator />
          <MenuItem icon={Keyboard} onSelect={run(() => setKeysOpen(true))}>Keyboard shortcuts</MenuItem>
          {props.onOpenSettings && <MenuItem icon={Settings} onSelect={run(props.onOpenSettings)}>Calendar settings</MenuItem>}
        </Popover>
      )}
      {keysOpen && (
        <Dialog title="Calendar shortcuts" onClose={() => setKeysOpen(false)}>
          <dl className="cal-keys">
            {KEYS.map(([label, keys]) => [<dt key={label}>{label}</dt>, <dd key={`${label}-keys`}>{keys.map(key => <Kbd key={key}>{key}</Kbd>)}</dd>])}
          </dl>
        </Dialog>
      )}
    </header>
  );
}
