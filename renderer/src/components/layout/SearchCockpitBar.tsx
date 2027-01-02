import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { AlertTriangle, Bookmark, LoaderCircle, Paperclip, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { browsedLabel, labelMatchesSearchQuery } from '../../../../shared/labels';
import { parseSearchQuery, type ParsedSearchQuery } from '../../../../shared/search';
import {
  removeSearchFilter, resolveSavedSearch, searchDateDaysAgo, searchFilterChips, updateSearchFilters,
} from '../../../../shared/searchFilters';
import { suggestSearchPeople } from '../../../../shared/searchPeople';
import { askAboutMailbox } from '../../lib/askDumka';
import { Avatar, IconButton, Kbd, Popover } from '../ui';
import { SearchFiltersPanel } from './SearchFiltersPanel';
import { createSearchCommitController, type SearchCommitController } from './searchCommitController';
import { getSearchIndicatorState } from './searchIndicator';
import { personName, useSearchPeople } from './search/useSearchPeople';
import './search/search.css';

export function SearchCockpitBar({ ref }: { ref?: Ref<HTMLInputElement> }) {
  const store = useAppStore();
  // Before an account is connected there is nothing to search and no sync to report.
  const noAccount = store.accounts.length === 0;
  const inMail = store.workspaceView !== 'calendar' && !store.settingsOpen;
  const { searchQuery, searchStatus, setSearchQuery, settingsOpen, setSettingsOpen, cleanupOpen, setCleanupOpen, setWorkspaceView } = store;
  const [filters, setFilters] = useState<'filters' | 'save' | null>(null);
  const [draftQuery, setDraftQuery] = useState(searchQuery);
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const filtersButtonRef = useRef<HTMLButtonElement | null>(null);
  const attach = useCallback((node: HTMLInputElement | null) => {
    inputRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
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

  const askMailbox = useCallback(() => {
    const query = draftQuery.trim();
    if (!query || store.aiPanelLoading) return;
    commitController.flush(draftQuery);
    askAboutMailbox(`Find mail matching: ${query}`);
  }, [commitController, draftQuery, store.aiPanelLoading]);

  const parsed = useMemo(() => parseSearchQuery(draftQuery), [draftQuery]);
  const hasQuery = draftQuery.trim().length > 0;
  const indicator = getSearchIndicatorState({ draftQuery, committedQuery: searchQuery, searchState: searchStatus });
  const browsed = browsedLabel(parsed, store.labelDefinitions);

  const people = useSearchPeople(typing || Boolean(parsed.from?.includes('@')));
  const suggestions = useMemo(() => (typing && !filters ? suggestSearchPeople(people, draftQuery) : []), [typing, filters, people, draftQuery]);
  const suggesting = suggestions.length > 0;
  const choose = (query: string) => {
    setTyping(false);
    setActive(-1);
    commitSearchImmediately(query);
    // After this render, so leaving the field does not commit the earlier text.
    window.requestAnimationFrame(() => inputRef.current?.blur());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (suggesting && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      // -1 is the field itself, so Enter keeps its usual meaning there.
      const count = suggestions.length + 1;
      setActive(current => ((current + 1 + (e.key === 'ArrowDown' ? 1 : -1) + count) % count) - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // The field loses focus here; the mailbox must not take this Enter as well.
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey) askMailbox();
      else if (suggestions[active]) choose(suggestions[active].query);
      else { commitController.flush(draftQuery); e.currentTarget.blur(); }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (suggesting && active >= 0) { setTyping(false); setActive(-1); }
      else if (draftQuery) commitSearchImmediately('');
      else e.currentTarget.blur();
    }
  };

  const label = parsed.label;
  const chips = searchFilterChips(parsed, {
    from: personName(people, parsed.from),
    label: label ? store.labelDefinitions.find(item => labelMatchesSearchQuery(item.id, label, [item]))?.name : null,
  });
  const add = (patch: Partial<ParsedSearchQuery>) => commitSearchImmediately(updateSearchFilters(draftQuery, patch));
  const isSaved = hasQuery && store.savedMailSearches.some(saved => resolveSavedSearch(saved) === draftQuery);
  const status = indicator.title ? `${indicator.label} ${indicator.title}` : indicator.label;
  const closeFilters = () => setFilters(null);

  return (
    <div className="shell-search">
      <div className="search-wrap">
        <div ref={fieldRef} className="ui-search search-box" role="search">
          <span className="search-status" data-kind={indicator.kind} title={status || undefined}>
            {indicator.kind === 'searching' ? <LoaderCircle aria-hidden="true" className="animate-spin" />
              : indicator.kind === 'error' ? <AlertTriangle aria-hidden="true" /> : <Search aria-hidden="true" />}
            <span className="sr-only" aria-live="polite">{indicator.label}</span>
          </span>
          <input
            ref={attach}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggesting}
            aria-controls={suggesting ? listId : undefined}
            aria-activedescendant={suggestions[active] ? `${listId}-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder="Search mail and files"
            aria-label="Search mail and files"
            disabled={noAccount}
            value={draftQuery}
            onChange={(e) => {
              const nextQuery = e.target.value;
              setDraftQuery(nextQuery);
              setTyping(true);
              setActive(-1);
              commitController.schedule(nextQuery);
              if (nextQuery && settingsOpen) setSettingsOpen(false);
              if (nextQuery && cleanupOpen) setCleanupOpen(false);
              if (nextQuery) setWorkspaceView('mail');
            }}
            onKeyDown={onKeyDown}
            onFocus={() => setFilters(null)}
            onBlur={() => { setTyping(false); setActive(-1); commitController.flush(draftQuery); }}
          />
          {hasQuery && (
            <IconButton icon={Sparkles} size="sm" className="shell-search-ask" onClick={askMailbox} disabled={store.aiPanelLoading}
              label="Ask Dumka to search the mailbox" title="Ask Dumka about this (⌘↩)" />
          )}
          {draftQuery
            ? <IconButton icon={X} size="sm" label="Clear search" onClick={() => { commitSearchImmediately(''); inputRef.current?.focus(); }} />
            : <Kbd>/</Kbd>}
          <IconButton ref={filtersButtonRef} icon={SlidersHorizontal} size="sm" label="Search filters and saved searches" disabled={noAccount}
            active={chips.length > 0 && !browsed} aria-expanded={filters !== null} aria-haspopup="dialog"
            onClick={() => setFilters(open => (open ? null : 'filters'))} />
        </div>
        {suggesting && (
          <div id={listId} role="listbox" aria-label="Suggested people" className="ui-pop search-suggest">
            {suggestions.map(({ person, query }, index) => (
              <button key={person.email} id={`${listId}-${index}`} type="button" role="option" tabIndex={-1}
                aria-selected={index === active} data-active={index === active || undefined} className="ui-menu-item"
                onMouseDown={event => event.preventDefault()} onClick={() => choose(query)}>
                <Avatar name={person.name} seed={person.email} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">Mail and files from {person.name}</span>
                  {person.name !== person.email && <span className="ui-meta block truncate">{person.email}</span>}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {filters && fieldRef.current && (
        <Popover anchor={fieldRef.current} onClose={closeFilters} label="Search filters" width={360} className="shell-filters search-pop">
          <SearchFiltersPanel key={store.activeAccount?.id} query={draftQuery} onChange={commitSearchImmediately}
            startSaving={filters === 'save'}
            onDone={() => { closeFilters(); filtersButtonRef.current?.focus({ preventScroll: true }); }} />
        </Popover>
      )}
      {inMail && hasQuery && !browsed && (
        <div className="shell-chips" role="group" aria-label="Search filters">
          {chips.map(chip => (
            <button key={chip.key} type="button" className="ui-chip" data-active="true" aria-label={`${chip.label}. ${chip.remove}`} title={chip.remove}
              onClick={() => commitSearchImmediately(removeSearchFilter(draftQuery, chip.key))}><span className="truncate">{chip.label}</span><X aria-hidden="true" /></button>
          ))}
          {parsed.hasAttachment === undefined && <button type="button" className="ui-chip" onClick={() => add({ hasAttachment: true })}><Paperclip aria-hidden="true" />Has files</button>}
          {parsed.isUnread === undefined && <button type="button" className="ui-chip" onClick={() => add({ isUnread: true })}>Unread</button>}
          {!parsed.after && !parsed.before && <button type="button" className="ui-chip" onClick={() => add({ after: searchDateDaysAgo(7) })}>Past week</button>}
          {!isSaved && store.productivityLoaded && (
            <button type="button" className="ui-chip search-chip-quiet" title="Save this search" aria-label="Save this search" onClick={() => setFilters('save')}>
              <Bookmark aria-hidden="true" /><span className="search-save-label">Save</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
