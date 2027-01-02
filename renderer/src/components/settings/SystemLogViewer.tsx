import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronRight, CirclePause, CirclePlay, Copy, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { formatTime, formatWeekdayDay } from '../../../../shared/dateFormat';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { Banner, Button, EmptyState, IconButton, Tag, type Tone } from '../ui';
import { DeleteButton, Select } from './SettingsControls';
import { countLabel, formatCount } from './settingsValues';
import {
  SYSTEM_LOG_LEVELS,
  type SystemLogEntry,
  type SystemLogLevel,
  type SystemLogOrder,
  type SystemLogStats,
} from '../../../../shared/systemLogs';

const LEVEL_LABELS: Record<SystemLogLevel, string> = {
  info: 'Info',
  warning: 'Warning',
  error: 'Error',
};

const LEVEL_TONES: Record<SystemLogLevel, Tone> = { info: 'info', warning: 'warning', error: 'danger' };

/** Logs need seconds and milliseconds to tell close events apart. */
function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return `${formatTime(date)}:${String(date.getSeconds()).padStart(2, '0')}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

function dayLabel(iso: string): string {
  return formatWeekdayDay(iso);
}

function matchesFilters(entry: SystemLogEntry, levels: SystemLogLevel[], source: string, search: string): boolean {
  if (!levels.includes(entry.level)) return false;
  if (source && entry.source !== source) return false;
  const needle = search.trim().toLocaleLowerCase();
  if (!needle) return true;
  return `${entry.source} ${entry.message}`.toLocaleLowerCase().includes(needle);
}

export function SystemLogViewer({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<SystemLogEntry[]>([]);
  const [levels, setLevels] = useState<SystemLogLevel[]>([...SYSTEM_LOG_LEVELS]);
  const [source, setSource] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<SystemLogOrder>('desc');
  const [stats, setStats] = useState<SystemLogStats | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [paused, setPaused] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadLatest = useCallback(async (resetScroll = true) => {
    setLoading(true);
    try {
      const [page, nextStats] = await Promise.all([
        window.electronAPI.listSystemLogs({
          levels,
          source,
          search: debouncedSearch,
          limit: 300,
          order: sortOrder,
        }),
        window.electronAPI.getSystemLogStats(),
      ]);
      setEntries(page.entries);
      setHasMore(page.hasMore);
      setStats(nextStats);
      setUnseen(0);
      if (resetScroll) {
        window.requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = sortOrder === 'desc' ? 0 : scrollRef.current.scrollHeight;
          }
        });
      }
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, levels, source, sortOrder]);

  useEffect(() => {
    void loadLatest(true);
  }, [loadLatest]);

  useEffect(() => window.electronAPI.onSystemLogEntry(entry => {
    setStats(previous => {
      if (!previous) return previous;
      return {
        ...previous,
        total: previous.total + 1,
        [entry.level]: previous[entry.level] + 1,
        newestAt: entry.occurredAt,
        oldestAt: previous.oldestAt || entry.occurredAt,
        sources: previous.sources.includes(entry.source)
          ? previous.sources
          : [...previous.sources, entry.source].sort((a, b) => a.localeCompare(b)),
      };
    });
    if (paused) {
      setUnseen(count => count + 1);
      return;
    }
    if (!matchesFilters(entry, levels, source, debouncedSearch)) return;

    if (sortOrder === 'desc') {
      setEntries(previous => [entry, ...previous.slice(0, 999)]);
      window.requestAnimationFrame(() => {
        if (scrollRef.current && scrollRef.current.scrollTop < 60) {
          scrollRef.current.scrollTop = 0;
        }
      });
    } else {
      setEntries(previous => [...previous.slice(-999), entry]);
      window.requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  }), [debouncedSearch, levels, paused, source, sortOrder]);

  const loadOlder = useCallback(async () => {
    const lastId = entries.length > 0 ? entries[entries.length - 1].id : undefined;
    if (!lastId || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    try {
      const page = await window.electronAPI.listSystemLogs({
        levels,
        source,
        search: debouncedSearch,
        beforeId: lastId,
        limit: 300,
        order: sortOrder,
      });
      setEntries(previous => [...previous, ...page.entries]);
      setHasMore(page.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  }, [debouncedSearch, entries, hasMore, levels, loadingOlder, source, sortOrder]);

  const handleScroll = () => {
    if (!scrollRef.current) return;
    setShowScrollTop(sortOrder === 'desc' && scrollRef.current.scrollTop > 200);
  };

  const scrollToTop = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  };

  const copyLogEntry = (entry: SystemLogEntry) => {
    const detailsStr = entry.details ? `\nDetails: ${JSON.stringify(entry.details, null, 2)}` : '';
    const text = `[${entry.occurredAt}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}${detailsStr}`;
    void navigator.clipboard.writeText(text);
    setCopiedId(entry.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const groupedEntries = useMemo(() => {
    let previousDay = '';
    return entries.map(entry => {
      const day = dayLabel(entry.occurredAt);
      const showDay = day !== previousDay;
      previousDay = day;
      return { entry, day, showDay };
    });
  }, [entries]);

  const toggleLevel = (level: SystemLogLevel) => {
    setLevels(previous => previous.includes(level)
      ? previous.filter(candidate => candidate !== level)
      : SYSTEM_LOG_LEVELS.filter(candidate => candidate === level || previous.includes(candidate)));
  };

  useEscapeLayer(true, () => (clearConfirm ? setClearConfirm(false) : onClose()));

  return (
    <div className="st-logs" data-log-viewer>
      <div className="st-line" data-between>
        <span className="st-desc" role="status">
          {paused ? `Paused${unseen ? ` · ${unseen} new` : ''}` : 'Updating live'}
          {stats ? ` · ${countLabel(stats.total, 'event')}` : ''}
        </span>
        <div className="st-line">
          <Button size="sm" icon={ArrowUpDown} onClick={() => setSortOrder(current => (current === 'desc' ? 'asc' : 'desc'))}
            title={sortOrder === 'desc' ? 'Show oldest first' : 'Show newest first'}>
            {sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}
          </Button>
          <Button size="sm" icon={paused ? CirclePlay : CirclePause} onClick={() => {
            if (paused) void loadLatest(true);
            setPaused(value => !value);
          }}>{paused ? 'Resume' : 'Pause'}</Button>
          <IconButton icon={RefreshCw} label="Refresh logs" className={loading ? 'st-spin' : undefined} onClick={() => void loadLatest(true)} />
          <DeleteButton label="Clear logs" onClick={() => setClearConfirm(true)} />
        </div>
      </div>

      {clearConfirm && (
        <Banner tone="danger" icon={Trash2} role="alert" actions={(
          <>
            <Button size="sm" autoFocus onClick={() => setClearConfirm(false)}>Cancel</Button>
            <Button size="sm" variant="dangerSolid" onClick={() => {
              void window.electronAPI.clearSystemLogs().then(() => loadLatest(true));
              setClearConfirm(false);
            }}>Clear logs</Button>
          </>
        )}>Clear all logs? This cannot be undone.</Banner>
      )}

      <div className="st-line">
        <div className="ui-search">
          <Search aria-hidden="true" />
          <input type="text" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search logs" aria-label="Search logs" />
          {search && <IconButton icon={X} size="sm" label="Clear search" onClick={() => setSearch('')} />}
        </div>
        <Select aria-label="Filter by source" value={source} onChange={setSource}
          options={[{ value: '', label: 'All sources' }, ...(stats?.sources || []).map(candidate => ({ value: candidate, label: candidate }))]} />
        <div className="st-line" role="group" aria-label="Levels">
          {SYSTEM_LOG_LEVELS.map(level => (
            <button key={level} type="button" className="ui-chip" data-level={level} aria-pressed={levels.includes(level)} onClick={() => toggleLevel(level)}>
              <span className="st-log-dot" aria-hidden="true" />
              {LEVEL_LABELS[level]} <span className="tabular-nums">{formatCount(stats?.[level] ?? 0)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="ui-card st-log-frame">
        <div ref={scrollRef} onScroll={handleScroll} className="st-log-scroll">
          {!loading && groupedEntries.length === 0 && (
            <EmptyState icon={Search} title="No matching events">Try another level, source or search.</EmptyState>
          )}
          {groupedEntries.map(({ entry, day, showDay }) => {
            const expanded = expandedId === entry.id;
            const hasDetails = Boolean(entry.details && Object.keys(entry.details).length > 0);
            const text = <><small>{entry.source}{hasDetails && (expanded ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />)}</small><span>{entry.message}</span></>;
            return (
              <div key={entry.id}>
                {showDay && <div className="st-log-day">{day}</div>}
                <div className="st-log">
                  <time dateTime={entry.occurredAt}>{timeLabel(entry.occurredAt)}</time>
                  <Tag tone={LEVEL_TONES[entry.level]}>{LEVEL_LABELS[entry.level]}</Tag>
                  {hasDetails
                    ? <button type="button" className="st-log-text" aria-expanded={expanded} onClick={() => setExpandedId(expanded ? null : entry.id)}>{text}</button>
                    : <div className="st-log-text">{text}</div>}
                  <IconButton icon={copiedId === entry.id ? Check : Copy} size="sm" label="Copy log entry" onClick={() => copyLogEntry(entry)} />
                </div>
                {expanded && entry.details && (
                  <dl className="st-log-details st-mono">
                    {Object.entries(entry.details).map(([key, value]) => (
                      <div key={key} className="contents">
                        <dt>{key}</dt>
                        <dd>{String(value)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            );
          })}
          {hasMore && (
            <div className="st-log-more">
              <Button size="sm" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? 'Loading…' : 'Load older events'}</Button>
            </div>
          )}
        </div>
        {showScrollTop && <Button size="sm" variant="primary" icon={ArrowUp} className="st-log-jump" onClick={scrollToTop}>Jump to newest</Button>}
      </div>
    </div>
  );
}
