import { SearchFiltersPanel } from './SearchFiltersPanel';
import { serializeSearchQuery, updateSearchFilters } from '../../../../shared/searchFilters';
import { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { SlidersHorizontal, AlertTriangle, Check, LoaderCircle, Paperclip, Search, Sparkles, X } from 'lucide-react';
import { parseSearchQuery } from '../../../../shared/search';
import { createSearchCommitController, type SearchCommitController } from './searchCommitController';
import { getSearchIndicatorState } from './searchIndicator';
import { IconButton, Kbd, Popover } from '../ui';
import { browsedLabel } from '../../../../shared/labels';
import { askAboutMailbox } from '../../lib/askDumka';

export const SearchCockpitBar = forwardRef<HTMLInputElement>((_props, ref) => {
  const store = useAppStore();
  // Before an account is connected there is nothing to search and no sync to report.
  const noAccount = store.accounts.length === 0;
  const inMail = store.workspaceView !== 'calendar' && !store.settingsOpen;
  const { searchQuery, searchStatus, setSearchQuery, settingsOpen, setSettingsOpen, cleanupOpen, setCleanupOpen, setWorkspaceView } = store;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftQuery, setDraftQuery] = useState(searchQuery);
  const filtersButtonRef = useRef<HTMLButtonElement | null>(null);
  const committedQueryRef = useRef(searchQuery);
  const commitRef = useRef<(value: string) => void>(() => undefined);
  const controllerRef = useRef<SearchCommitController | null>(null);
  if (controllerRef.current === null) {
    controllerRef.current = createSearchCommitController((value) => commitRef.current(value));
  }
  const commitController = controllerRef.current;

  committedQueryRef.current = searchQuery;
  commitRef.current = (value: string) => {
    if (value !== committedQueryRef.current) {
      if (value.trim()) {
        if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
        if (store.mailboxView === 'drafts') store.setMailboxView('inbox');
      }
      setSearchQuery(value);
    }
  };

  useEffect(() => {
    commitController.cancel();
    setDraftQuery(searchQuery);
  }, [commitController, searchQuery]);

  useEffect(() => () => {
    commitController.cancel();
  }, [commitController]);

  const commitSearchImmediately = useCallback((value: string) => {
    commitController.cancel();
    setDraftQuery(value);
    commitRef.current(value);
    if (value.trim()) { setSettingsOpen(false); setCleanupOpen(false); setWorkspaceView('mail'); }
  }, [commitController, setSettingsOpen, setCleanupOpen, setWorkspaceView]);

  const scheduleSearchCommit = useCallback((value: string) => {
    setDraftQuery(value);
    commitController.schedule(value);
  }, [commitController]);

  const askMailbox = useCallback(() => {
    const query = draftQuery.trim();
    if (!query || store.aiPanelLoading) return;
    commitController.flush(draftQuery);
    askAboutMailbox(`Find mail matching: ${query}`);
  }, [commitController, draftQuery, store]);

  const parsedSearch = parseSearchQuery(draftQuery);
  const showSearchIntelligence = inMail && draftQuery.trim().length > 0;
  const searchIndicator = getSearchIndicatorState({
    draftQuery,
    committedQuery: searchQuery,
    searchState: searchStatus,
  });

  const removeSearchField = (key: string) => {
    const next = { ...parsedSearch };
    delete next[key as keyof Omit<typeof next, 'textTerms'>];
    commitSearchImmediately(serializeSearchQuery(next));
  };

  const browsed = browsedLabel(parsedSearch, store.labelDefinitions);
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const weekAgoValue = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;
  const chips: Array<{ key: string; label: string; remove: string }> = [];
  if (parsedSearch.from) chips.push({ key: 'from', label: `From: ${parsedSearch.from}`, remove: 'Remove sender filter' });
  if (parsedSearch.domain) chips.push({ key: 'domain', label: `Domain: ${parsedSearch.domain}`, remove: 'Remove domain filter' });
  if (parsedSearch.hasAttachment !== undefined) chips.push({ key: 'hasAttachment', label: parsedSearch.hasAttachment ? 'Has files' : 'No files', remove: 'Remove attachment filter' });
  if (parsedSearch.isUnread !== undefined) chips.push({ key: 'isUnread', label: parsedSearch.isUnread ? 'Unread' : 'Read', remove: 'Remove read status filter' });
  if (parsedSearch.label) chips.push({ key: 'label', label: `Label: ${parsedSearch.label.toLowerCase()}`, remove: 'Remove label filter' });
  if (parsedSearch.inSplit) chips.push({ key: 'inSplit', label: `In: ${parsedSearch.inSplit}`, remove: 'Remove mailbox filter' });
  if (parsedSearch.after) chips.push({ key: 'after', label: parsedSearch.after === weekAgoValue ? 'Past week' : `After ${parsedSearch.after}`, remove: 'Remove start date filter' });
  if (parsedSearch.before) chips.push({ key: 'before', label: `Before ${parsedSearch.before}`, remove: 'Remove end date filter' });
  const add = (patch: Parameters<typeof updateSearchFilters>[1]) => commitSearchImmediately(updateSearchFilters(draftQuery, patch));

  return (
    <div className="shell-search">
      <div className="ui-search" role="search">
        <Search aria-hidden="true" />
        <input
          ref={ref}
          type="text"
          placeholder="Search mail and files"
          aria-label="Search mail and files"
          disabled={noAccount}
          value={draftQuery}
          onChange={(e) => {
            const nextQuery = e.target.value;
            scheduleSearchCommit(nextQuery);
            if (nextQuery && settingsOpen) setSettingsOpen(false);
            if (nextQuery && cleanupOpen) setCleanupOpen(false);
            if (nextQuery) setWorkspaceView('mail');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (e.metaKey || e.ctrlKey) askMailbox();
              else { commitController.flush(draftQuery); e.currentTarget.blur(); }
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              if (draftQuery) commitSearchImmediately('');
              else e.currentTarget.blur();
            }
          }}
          onBlur={() => commitController.flush(draftQuery)}
        />
        {searchIndicator.kind !== 'none' && (
          <span aria-live="polite" title={searchIndicator.title ?? searchIndicator.label} className="flex shrink-0 items-center">
            {searchIndicator.kind === 'searching' ? <LoaderCircle size={14} className="animate-spin" />
              : searchIndicator.kind === 'error' ? <AlertTriangle size={14} className="text-[var(--warning-solid)]" />
                : <Check size={14} className="text-[var(--success-solid)]" />}
            <span className="sr-only">{searchIndicator.label}</span>
          </span>
        )}
        {draftQuery.trim() && draftQuery === searchQuery && (
          <IconButton icon={Sparkles} size="sm" className="shell-search-ask" onClick={askMailbox} disabled={store.aiPanelLoading}
            label="Ask Dumka to search the mailbox" title="Ask Dumka about this (⌘↩)" />
        )}
        {draftQuery ? <IconButton icon={X} size="sm" label="Clear search" onClick={() => commitSearchImmediately('')} /> : <Kbd>/</Kbd>}
        <IconButton ref={filtersButtonRef} icon={SlidersHorizontal} size="sm" label="Search filters and saved searches" disabled={noAccount}
          aria-expanded={filtersOpen} aria-haspopup="dialog" onClick={() => setFiltersOpen(open => !open)} />
      </div>
      {filtersOpen && filtersButtonRef.current && (
        <Popover anchor={filtersButtonRef.current} onClose={() => setFiltersOpen(false)} label="Search filters" width={380} className="shell-filters">
          <SearchFiltersPanel key={store.activeAccount?.id} query={draftQuery} onChange={commitSearchImmediately} />
        </Popover>
      )}
      {showSearchIntelligence && !browsed && (
        <div className="shell-chips" role="group" aria-label="Search filters">
          {chips.map(chip => (
            <button key={chip.key} type="button" className="ui-chip" data-active="true" aria-label={`${chip.label}. ${chip.remove}`} title={chip.remove}
              onClick={() => removeSearchField(chip.key)}><span className="truncate">{chip.label}</span><X aria-hidden="true" /></button>
          ))}
          {parsedSearch.hasAttachment === undefined && <button type="button" className="ui-chip" onClick={() => add({ hasAttachment: true })}><Paperclip aria-hidden="true" />Has files</button>}
          {parsedSearch.isUnread === undefined && <button type="button" className="ui-chip" onClick={() => add({ isUnread: true })}>Unread</button>}
          {!parsedSearch.after && !parsedSearch.before && <button type="button" className="ui-chip" onClick={() => add({ after: weekAgoValue })}>Past week</button>}
        </div>
      )}
    </div>
  );
});

SearchCockpitBar.displayName = 'SearchCockpitBar';
