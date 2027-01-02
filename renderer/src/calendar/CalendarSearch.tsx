import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import type { CalendarEvent, CalendarListEntry } from '../../../shared/types';
import { IconButton, placePopover, type PopoverPlacement } from '../components/ui';
import { calendarEventWhenLabel } from './calendarDateLabels';
import { calendarEventColor } from './calendarEventColors';
import { eventColorStyle } from './CalendarEventChip';

interface CalendarSearchProps {
  query: string;
  inputRef: RefObject<HTMLInputElement | null>;
  results: CalendarEvent[];
  calendars?: CalendarListEntry[];
  /** The field waits behind a button. */
  collapsed: boolean;
  onChange: (query: string) => void;
  onSelect: (event: CalendarEvent) => void;
}

export function CalendarSearch({ query, inputRef, results, calendars = [], collapsed, onChange, onSelect }: CalendarSearchProps) {
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<PopoverPlacement | null>(null);
  const inside = (node: Node | null) => Boolean(node && (boxRef.current?.contains(node) || listRef.current?.contains(node)));
  const showResults = query.trim().length >= 2 && !dismissed;
  const opened = collapsed && (expanded || query !== '');

  useEffect(() => setDismissed(false), [query]);
  useEffect(() => { if (expanded) inputRef.current?.focus(); }, [expanded, inputRef]);
  useEffect(() => {
    if (!showResults) return;
    const onPointerDown = (event: MouseEvent) => {
      const node = event.target as Node;
      if (!boxRef.current?.contains(node) && !listRef.current?.contains(node)) setDismissed(true);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showResults]);

  // The list is portalled so the time grid's sticky header cannot cover it.
  useLayoutEffect(() => {
    const box = boxRef.current;
    const list = listRef.current;
    if (!showResults || !box || !list) { setPlace(null); return; }
    const update = () => setPlace(placePopover(box.getBoundingClientRect(), { width: list.offsetWidth, height: list.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight }, 'end'));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [showResults, results.length, collapsed]);

  function clear() {
    onChange('');
    inputRef.current?.focus();
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && showResults) {
      event.preventDefault();
      listRef.current?.querySelector<HTMLElement>('[data-calendar-search-result]')?.focus();
    } else if (event.key === 'Escape' && showResults) {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    } else if (event.key === 'Escape' && !query) {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.blur();
      setExpanded(false);
    }
  }

  function onResultKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
      inputRef.current?.focus();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    event.stopPropagation();
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-calendar-search-result]') || []);
    const index = items.indexOf(event.currentTarget);
    if (event.key === 'ArrowUp' && index <= 0) {
      inputRef.current?.focus();
      return;
    }
    items[Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))]?.focus();
  }

  if (collapsed && !opened) {
    return (
<IconButton icon={Search} label="Search events" title="Search events (/)" data-calendar-search-toggle aria-keyshortcuts="/" onClick={() => setExpanded(true)} />
    );
  }

  const box = (
    <div
      ref={boxRef}
      className="cal-search"
      data-opened={opened || undefined}
      onBlur={event => {
        if (opened && !inside(event.relatedTarget as Node | null)) setExpanded(false);
      }}
    >
      <div className="ui-search">
        <Search aria-hidden="true" />
        <input
          ref={inputRef}
          value={query}
          onFocus={() => { setDismissed(false); if (collapsed) setExpanded(true); }}
          onChange={event => onChange(event.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder="Search events"
          aria-label="Search events"
          aria-keyshortcuts="/"
          aria-expanded={showResults}
          aria-controls="calendar-search-results"
        />
        {(query || opened) && (
          <IconButton icon={X} size="sm" label="Clear search" onClick={() => {
            if (opened) { onChange(''); setExpanded(false); } else clear();
          }} />
        )}
      </div>
      {showResults && portal(
        <div ref={listRef} id="calendar-search-results" className="ui-pop cal-results" aria-label="Search results"
          style={{ left: place?.left ?? 0, top: place?.top ?? 0, opacity: place ? undefined : 0 }}
          onMouseDown={event => { if (!(event.target as Element).closest('button')) event.preventDefault(); }}>
          <div className="ui-menu-label cal-results-head">
            <span>Search results</span>
            <span>{results.length}</span>
          </div>
          {results.length === 0 ? (
            <div className="cal-results-empty">
              <span>No events found.</span>
              <button type="button" className="ui-link" onClick={clear}>Clear search</button>
            </div>
          ) : results.slice(0, 20).map(event => (
            <button
              key={`${event.accountId}:${event.calendarId}:${event.id}`}
              type="button"
              className="ui-menu-item"
              data-calendar-search-result
              onClick={() => { setDismissed(true); setExpanded(false); onSelect(event); }}
              onKeyDown={onResultKeyDown}
            >
              <i className="cal-dot" aria-hidden="true" style={eventColorStyle(calendarEventColor(event, calendars.find(item => item.accountId === event.accountId && item.id === event.calendarId)))} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{event.summary || '(No title)'}</span>
                <span className="ui-meta block truncate">{calendarEventWhenLabel(event)} · {event.accountId}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
  return box;
}

function portal(node: ReactElement) {
  return typeof document === 'undefined' ? node : createPortal(node, document.body);
}
