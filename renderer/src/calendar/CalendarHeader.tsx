import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, Globe, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Search, Upload, X } from 'lucide-react';
import type { CalendarEvent, CalendarWorkspaceView } from '../../../shared/types';
import { calendarCompactHeaderTitle, calendarHeaderTitle, calendarEventWhenLabel } from './calendarDateLabels';
import { calendarEventColor } from './calendarEventColors';
import {
  CAL_FOCUS,
  CAL_ICON_BUTTON,
  CAL_INPUT,
  CAL_LINK,
  CAL_PRIMARY_BUTTON,
  CAL_SELECT,
  CalendarKeyCap,
  CalendarSegmented,
} from './calendarUi';

export const CALENDAR_VIEW_OPTIONS: Array<{ id: CalendarWorkspaceView; label: string; shortcut: string }> = [
  { id: 'day', label: 'Day', shortcut: '1' },
  { id: 'week', label: 'Week', shortcut: '2' },
  { id: 'month', label: 'Month', shortcut: '3' },
  { id: 'agenda', label: 'Agenda', shortcut: '4' },
  { id: 'quarter', label: 'Quarter', shortcut: '5' },
  { id: 'year', label: 'Year', shortcut: '6' },
];

interface CalendarHeaderProps {
  anchor: Date;
  view: CalendarWorkspaceView;
  weekStartsOn: 0 | 1;
  sidebarOpen: boolean;
  secondaryTime: string | null;
  secondaryTimeZone: string;
  query: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchResults: CalendarEvent[];
  isSyncing: boolean;
  onToggleSidebar: () => void;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
  onChangeView: (view: CalendarWorkspaceView) => void;
  onChangeQuery: (query: string) => void;
  onSelectSearchResult: (event: CalendarEvent) => void;
  onRefresh: () => void;
  onImport: () => void;
  onCreate: () => void;
}

const PERIOD_NAMES: Record<CalendarWorkspaceView, string> = {
  day: 'day',
  week: 'week',
  month: 'month',
  agenda: 'month',
  quarter: 'quarter',
  year: 'year',
};

export function CalendarHeader(props: CalendarHeaderProps) {
  const title = calendarHeaderTitle(props.anchor, props.view, props.weekStartsOn);
  const compactTitle = calendarCompactHeaderTitle(props.anchor, props.view, props.weekStartsOn);
  const dragStyle = { WebkitAppRegion: 'drag' } as CSSProperties & { WebkitAppRegion: string };
  const noDragStyle = { WebkitAppRegion: 'no-drag' } as CSSProperties & { WebkitAppRegion: string };
  const period = PERIOD_NAMES[props.view];
  const [resultsDismissed, setResultsDismissed] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const hasSearchQuery = props.query.trim().length >= 2;
  const showResults = hasSearchQuery && !resultsDismissed;

  useEffect(() => {
    setResultsDismissed(false);
  }, [props.query]);

  useEffect(() => {
    if (!showResults) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!searchBoxRef.current?.contains(event.target as Node)) setResultsDismissed(true);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showResults]);

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && showResults) {
      event.preventDefault();
      searchBoxRef.current?.querySelector<HTMLElement>('[data-calendar-search-result]')?.focus();
    } else if (event.key === 'Escape' && showResults) {
      event.preventDefault();
      event.stopPropagation();
      setResultsDismissed(true);
    }
  }

  function onResultKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setResultsDismissed(true);
      props.searchInputRef.current?.focus();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    event.stopPropagation();
    const items = Array.from(searchBoxRef.current?.querySelectorAll<HTMLElement>('[data-calendar-search-result]') || []);
    const index = items.indexOf(event.currentTarget);
    if (event.key === 'ArrowUp' && index <= 0) {
      props.searchInputRef.current?.focus();
      return;
    }
    items[Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))]?.focus();
  }

  return (
    <header
      className="dm-calendar-header dm-toolbar @container flex min-h-[54px] h-[calc(var(--top-chrome-h)+14px)] shrink-0 items-center gap-2.5 border-b border-[var(--border)] bg-[var(--panel-bg)] px-3.5"
      style={dragStyle}
    >
      <button
        style={noDragStyle}
        type="button"
        onClick={props.onToggleSidebar}
        title={props.sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-label={props.sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-pressed={props.sidebarOpen}
        className={CAL_ICON_BUTTON}
      >
        {props.sidebarOpen
          ? <PanelLeftClose aria-hidden="true" className="h-[17px] w-[17px]" strokeWidth={1.75} />
          : <PanelLeftOpen aria-hidden="true" className="h-[17px] w-[17px]" strokeWidth={1.75} />}
      </button>

      <div style={noDragStyle} className="dm-calendar-nav-group inline-flex h-[34px] shrink-0 items-center overflow-hidden">
        <button
          type="button"
          onClick={props.onToday}
          title="Today (T)"
          aria-keyshortcuts="T"
          className={`inline-flex h-full cursor-pointer items-center gap-1.5 px-2.5 text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--hover-row)] ${CAL_FOCUS} focus-visible:-outline-offset-2`}
        >
          Today
          <span className="hidden @min-[1360px]:inline-flex"><CalendarKeyCap>T</CalendarKeyCap></span>
        </button>
        <span aria-hidden="true" className="h-4 w-px bg-[var(--border)]" />
        <button
          type="button"
          aria-label={`Previous ${period}`}
          title={`Previous ${period} (←)`}
          onClick={props.onPrevious}
          className={`inline-flex h-full w-8 cursor-pointer items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)] ${CAL_FOCUS} focus-visible:-outline-offset-2`}
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label={`Next ${period}`}
          title={`Next ${period} (→)`}
          onClick={props.onNext}
          className={`inline-flex h-full w-8 cursor-pointer items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)] ${CAL_FOCUS} focus-visible:-outline-offset-2`}
        >
          <ChevronRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-0.5">
        <h1
          title={title}
          className="dm-calendar-title min-w-0 truncate whitespace-nowrap text-[calc(17px*var(--font-scale))] @min-[960px]:text-[calc(20px*var(--font-scale))] @min-[1300px]:text-[calc(22px*var(--font-scale))] font-semibold leading-tight text-[var(--text-primary)]"
          aria-live="polite"
        >
          <span className="hidden @min-[760px]:inline">{title}</span>
          <span className="@min-[760px]:hidden">{compactTitle}</span>
        </h1>
        {props.secondaryTime && (
          <span
            className="hidden shrink-0 items-center gap-1.5 rounded-[var(--control-radius)] border border-[var(--border)] bg-[var(--rail-bg)] px-2 py-1 text-[calc(12px*var(--font-scale))] font-medium tabular-nums text-[var(--text-secondary)] @min-[1380px]:inline-flex"
            title={`Second time zone: ${props.secondaryTimeZone}`}
          >
            <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.75} />
            {props.secondaryTime}
          </span>
        )}
      </div>

      {/* Below 1300px (including 1120px laptops at 1.2x text scale) switch the 6-view bar
          to a compact dropdown so the period title never truncates while navigating. */}
      <div style={noDragStyle} className="hidden @min-[1300px]:flex">
        <CalendarSegmented
          label="Calendar view"
          options={CALENDAR_VIEW_OPTIONS.map(option => ({ id: option.id, label: option.label, title: `${option.label} (${option.shortcut})` }))}
          value={props.view}
          onChange={props.onChangeView}
        />
      </div>
      <select
        style={noDragStyle}
        value={props.view}
        onChange={event => props.onChangeView(event.target.value as CalendarWorkspaceView)}
        aria-label="Calendar view"
        className={`${CAL_SELECT} dm-cal-select-inline w-auto min-w-[104px] shrink-0 @min-[1300px]:hidden`}
      >
        {CALENDAR_VIEW_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>

      <div ref={searchBoxRef} style={noDragStyle} className="relative w-32 shrink-0 @min-[860px]:w-48 @min-[1300px]:w-44 @min-[1400px]:w-52">
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" strokeWidth={1.75} />
        <input
          ref={props.searchInputRef}
          value={props.query}
          onFocus={() => setResultsDismissed(false)}
          onChange={event => props.onChangeQuery(event.target.value)}
          onKeyDown={onSearchKeyDown}
          placeholder="Search events"
          aria-label="Search events"
          aria-keyshortcuts="/"
          aria-expanded={showResults}
          aria-controls="calendar-search-results"
          className={`${CAL_INPUT} dm-cal-search-input dm-control`}
        />
        {props.query ? (
          <button
            type="button"
            onClick={() => { props.onChangeQuery(''); props.searchInputRef.current?.focus(); }}
            aria-label="Clear search"
            title="Clear search"
            className={`absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-[var(--text-tertiary)] hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)] ${CAL_FOCUS}`}
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        ) : (
          <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 @min-[1380px]:inline-flex">
            <CalendarKeyCap>/</CalendarKeyCap>
          </span>
        )}
        {showResults && (
          <div
            id="calendar-search-results"
            className="dm-calendar-popover dm-overlay absolute right-0 top-[calc(100%+6px)] z-50 max-h-[360px] w-[min(360px,calc(100vw-32px))] overflow-y-auto p-1.5"
            aria-label="Search results"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-2.5 pb-1.5 pt-1 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">
              <span className="font-semibold">Search results</span>
              <span className="tabular-nums">{props.searchResults.length}</span>
            </div>
            {props.searchResults.length === 0 ? (
              <div className="flex flex-col items-start gap-1.5 px-2.5 py-3 text-[calc(13px*var(--font-scale))] text-[var(--text-secondary)]">
                <span>No events found.</span>
                <button
                  type="button"
                  onClick={() => { props.onChangeQuery(''); props.searchInputRef.current?.focus(); }}
                  className={CAL_LINK}
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="mt-1 flex flex-col gap-0.5">
                {props.searchResults.slice(0, 20).map(event => (
                  <button
                    key={`${event.accountId}:${event.calendarId}:${event.id}`}
                    type="button"
                    data-calendar-search-result
                    onClick={() => {
                      setResultsDismissed(true);
                      props.onSelectSearchResult(event);
                    }}
                    onKeyDown={onResultKeyDown}
                    className={`flex w-full min-w-0 cursor-pointer items-start gap-2.5 rounded-[var(--row-radius)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--hover-row)] ${CAL_FOCUS}`}
                  >
                    <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: calendarEventColor(event) }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[calc(13px*var(--font-scale))] font-semibold text-[var(--text-primary)]">{event.summary || '(no title)'}</span>
                      <span className="block truncate text-[calc(12px*var(--font-scale))] tabular-nums text-[var(--text-secondary)]">{calendarEventWhenLabel(event)} · {event.accountId}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div style={noDragStyle} className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={props.onRefresh}
          disabled={props.isSyncing}
          title={props.isSyncing ? 'Refreshing…' : 'Refresh calendars'}
          aria-label="Refresh"
          className={CAL_ICON_BUTTON}
        >
          <RefreshCw aria-hidden="true" className={`h-4 w-4 ${props.isSyncing ? 'animate-spin motion-reduce:animate-none' : ''}`} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={props.onImport}
          title="Import an event file (.ics)"
          aria-label="Import an event file"
          className={CAL_ICON_BUTTON}
        >
          <Upload aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
        </button>
        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[var(--border)]" />
        <button type="button" onClick={props.onCreate} title="New event (N)" aria-keyshortcuts="N" className={CAL_PRIMARY_BUTTON}>
          <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          <span className="hidden @min-[920px]:inline">New event</span>
          <span className="sr-only @min-[920px]:hidden">New event</span>
        </button>
      </div>
    </header>
  );
}
