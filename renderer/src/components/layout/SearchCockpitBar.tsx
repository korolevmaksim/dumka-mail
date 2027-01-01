import { SearchFiltersPanel } from './SearchFiltersPanel';
import { serializeSearchQuery } from '../../../../shared/searchFilters';
import { forwardRef, type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ArrowLeft, Command, Menu, Users, SlidersHorizontal, AlertTriangle, Check, CloudOff, LoaderCircle, Search, Sparkles, X } from 'lucide-react';
import { parseSearchQuery } from '../../../../shared/search';
import { createSearchCommitController, type SearchCommitController } from './searchCommitController';
import { getSearchIndicatorState } from './searchIndicator';
import { isIncompleteBackfillProgress } from '../../../../shared/syncStatusAffordance';

import { Coast, Wave } from './HarborArt';
import { AccountAvatar } from '../AccountAvatar';
import { askAboutMailbox } from '../../lib/askDumka';
import { describeActivity } from '../../lib/mailActivity';
import type { HarborPanel } from './HarborDialog';

interface HeaderProps {
  collapsed: boolean;
  toggleRail: () => void;
  openCommands: () => void;
  openPanel: (panel: HarborPanel) => void;
}

export const SearchCockpitBar = forwardRef<HTMLInputElement, HeaderProps>((props, ref) => {
  const store = useAppStore();
  // Before an account is connected there is nothing to search and no sync to report.
  const noAccount = store.accounts.length === 0;
  // Mail actions already applied here that Gmail has not accepted yet.
  const now = Date.now();
  const waitingActions = store.actionLog.filter(entry => entry.status === 'pending_sync' && describeActivity(entry, now).waiting).length;
  const account = store.activeAccount;
  const inMail = store.workspaceView !== 'calendar' && !store.settingsOpen;
  const filtersRef = useRef<HTMLDivElement>(null);
  // "Ready" next to "changes waiting for Gmail" would say two opposite things: the chip speaks alone.
  const statusText = waitingActions > 0 && store.syncStatusText === 'Ready' ? '' : store.syncStatusText;
  const { searchQuery, searchStatus, setSearchQuery, settingsOpen, setSettingsOpen, cleanupOpen, setCleanupOpen, setWorkspaceView } = store;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftQuery, setDraftQuery] = useState(searchQuery);
  const [showNavigationActivity, setShowNavigationActivity] = useState(false);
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

  // The filters popover closes on the first Escape, before the global
  // layer-closing shortcut (window bubble listener) clears the search.
  useEscapeLayer(filtersOpen, () => {
    setFiltersOpen(false);
    filtersButtonRef.current?.focus();
  });

  useEffect(() => {
    if (store.navigationActivity.phase === 'idle') {
      setShowNavigationActivity(false);
      return;
    }
    const timer = globalThis.setTimeout(() => setShowNavigationActivity(true), 120);
    return () => globalThis.clearTimeout(timer);
  }, [store.navigationActivity.phase, store.navigationActivity.scopeKey]);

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

  useEffect(() => {
    if (!inMail) setFiltersOpen(false);
    if (!filtersOpen) return;
    const dismiss = (e: PointerEvent) => {
      if (e.target instanceof Node && !filtersRef.current?.contains(e.target) && !filtersButtonRef.current?.contains(e.target)) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [filtersOpen, inMail]);

  const parsedSearch = parseSearchQuery(draftQuery);
  const showSearchIntelligence = inMail && draftQuery.trim().length > 0;
  const searchIndicator = getSearchIndicatorState({
    draftQuery,
    committedQuery: searchQuery,
    searchState: searchStatus,
  });

  const removeSearchField = (key: string, termVal?: string) => {
    const next = { ...parsedSearch };
    if (key === 'textTerms') next.textTerms = next.textTerms.filter(term => term !== termVal);
    else delete next[key as keyof Omit<typeof next, 'textTerms'>];
    commitSearchImmediately(serializeSearchQuery(next));
  };

  return (
    <header className="harbor-header">
      <div className="harbor-top">
        <Coast />
        <div className="harbor-brand">
          {inMail ? <button aria-controls="mail-navigation" aria-expanded={!props.collapsed} onClick={props.toggleRail}
            aria-label="Toggle sidebar" title="Toggle sidebar"><Menu size={17} /></button> :
            <button title="Back to mail" aria-label="Back to mail" onClick={() => {
              setSettingsOpen(false);
              setCleanupOpen(false);
              setWorkspaceView('mail');
            }}><ArrowLeft size={18} /></button>}
          <Wave /><strong>Dumka</strong>
        </div>
        {inMail ? <div className="harbor-search">
          <Search className="w-4 h-4 text-[var(--text-tertiary)]" />
          <input
            ref={ref}
            type="text"
            placeholder={noAccount ? 'Connect an account to search mail' : 'Search mail and files'}
            aria-label="Search mail and files"
            disabled={noAccount}
            value={draftQuery}
            onChange={(e) => {
              const nextQuery = e.target.value;
              scheduleSearchCommit(nextQuery);
              if (nextQuery && settingsOpen) {
                setSettingsOpen(false);
              }
              if (nextQuery && cleanupOpen) {
                setCleanupOpen(false);
              }
              if (nextQuery) {
                setWorkspaceView('mail');
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitController.flush(draftQuery);
              } else if (e.key === 'Escape' && draftQuery) {
                e.preventDefault();
                e.stopPropagation();
                commitSearchImmediately('');
              }
            }}
            onBlur={() => {
              commitController.flush(draftQuery);
            }}
            className="min-w-0 flex-1 bg-transparent border-0 outline-none text-[calc(12px*var(--font-scale))] py-1.5 text-[var(--text-primary)] placeholder-[var(--text-tertiary)]"
          />
          {searchIndicator.kind !== 'none' && (
            <span
              aria-live="polite"
              title={searchIndicator.title ?? searchIndicator.label}
              className="flex shrink-0 items-center gap-1 text-[calc(11px*var(--font-scale))] text-[var(--text-tertiary)]"
            >
              {searchIndicator.kind === 'searching' ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : searchIndicator.kind === 'error' ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[var(--warning-solid)]" />
              ) : (
                <Check className="h-3.5 w-3.5 text-[var(--success-solid)]" />
              )}
              <span>{searchIndicator.label}</span>
            </span>
          )}
          {draftQuery.trim() && draftQuery === searchQuery && (
            <button
              type="button"
              onClick={askMailbox}
              disabled={store.aiPanelLoading}
              aria-label="Ask Dumka to search the mailbox" title="Ask Dumka to search the mailbox"
              className="flex shrink-0 items-center gap-1 rounded border border-[var(--ai-accent)]/30 bg-[var(--ai-accent)]/10 px-1.5 py-0.5 text-[calc(11px*var(--font-scale))] font-semibold text-[var(--text-primary)] hover:border-[var(--ai-accent)]/60 hover:bg-[var(--ai-accent)]/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3 w-3 text-[var(--ai-solid)]" />
              <span>Ask</span>
            </button>
          )}
          {draftQuery && (
            <button aria-label="Clear search" onClick={() => commitSearchImmediately('')} className="cursor-pointer">
              <X className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            </button>
          )}
          {!draftQuery && <kbd>/</kbd>}
          <button ref={filtersButtonRef} type="button" aria-label="Search filters and saved searches" title="Search filters and saved searches" disabled={noAccount} aria-expanded={filtersOpen} aria-haspopup="dialog" onClick={() => setFiltersOpen(open => !open)} className="rounded p-1 hover:bg-[var(--hover-row)] disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"><SlidersHorizontal className="h-4 w-4" /></button>
        </div> : <strong className="harbor-area">{settingsOpen ? 'Settings' : 'Calendar'}</strong>}
        <div className="harbor-tools">
          {inMail && <button aria-label="Command palette" title="Command palette" onClick={props.openCommands}><Command size={17} /></button>}
          {inMail && !noAccount && <button className="harbor-ask" aria-label="Ask Dumka" aria-expanded={store.aiPanelOpen}
            title="Ask Dumka · ⌘J" onClick={() => store.setAiPanelOpen(!store.aiPanelOpen)}><Wave /><span>Ask Dumka</span></button>}
          <button className="harbor-avatar" aria-label="Accounts and appearance" title={account?.id === 'unified' ? 'All accounts' : account?.email || 'Accounts'}
            aria-haspopup="dialog" onClick={() => props.openPanel('accounts')}>
            {account && account.id !== 'unified'
              ? <AccountAvatar key={account.id} acc={account} showAvatars={store.settings.appearance.showAvatars} />
              : <Users size={17} />}
          </button>
        </div>
      </div>
      {(showNavigationActivity || waitingActions > 0 || (!noAccount && statusText && statusText !== 'Ready')
        || isIncompleteBackfillProgress(store.backfillProgress)) && <div className="harbor-sync">
        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}>
          {showNavigationActivity && store.navigationActivity.phase !== 'idle' && (
            <span
              aria-live="polite"
              className="dm-status-chip flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--raised-surface)] px-2 py-1 text-[calc(11px*var(--font-scale))] text-[var(--text-secondary)]"
            >
              <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-[var(--accent-ink)] motion-reduce:animate-none" />
              {store.navigationActivity.label}
            </span>
          )}
          {waitingActions > 0 && (
            // Stays for as long as changes made here have not reached Gmail:
            // the toast that announced it is gone after a few seconds.
            <span
              role="status"
              data-pending-sync={waitingActions}
              title={`Gmail could not be reached. ${waitingActions === 1 ? 'This change is' : 'These changes are'} saved on this Mac and will be sent when Gmail is back.`}
              className="dm-status-chip flex items-center gap-1.5 rounded-full border border-[var(--warning)]/50 bg-[var(--warning)]/10 px-2 py-1 text-[calc(11px*var(--font-scale))] font-medium text-[var(--text-primary)]"
            >
              <CloudOff aria-hidden="true" className="h-3.5 w-3.5 text-[var(--warning-solid)]" />
              {waitingActions === 1 ? '1 change waiting for Gmail' : `${waitingActions} changes waiting for Gmail`}
            </span>
          )}
          {!noAccount && (statusText !== 'Ready' || isIncompleteBackfillProgress(store.backfillProgress)) && (
            <span className="text-[calc(11px*var(--font-scale))] text-[var(--text-tertiary)] font-normal tracking-wide">
              {statusText === 'Ready' ? store.backfillProgress : statusText}
              {statusText !== 'Ready' && isIncompleteBackfillProgress(store.backfillProgress) && store.backfillProgress !== store.syncStatusText
                ? ` · ${store.backfillProgress}`
                : ''}
            </span>
          )}
        </div>
      </div>}

      {filtersOpen && (
        <div
          ref={filtersRef}
          role="dialog"
          aria-label="Search filters"
          className="harbor-filters absolute top-full z-40 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--panel-bg)] shadow-xl"
          style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        >
          <SearchFiltersPanel key={store.activeAccount?.id} query={draftQuery} onChange={commitSearchImmediately} />
        </div>
      )}
      {showSearchIntelligence && store.olderMailIndexing && (
        <p
          role="status"
          className="px-4 pb-1 text-[calc(11px*var(--font-scale))] text-[var(--text-secondary)]"
          style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        >
          Older mail is still being indexed
        </p>
      )}
      {/* Active query chips */}
      {showSearchIntelligence && (
        <div
          className="harbor-chips flex flex-wrap items-center gap-2 px-4 pb-2 text-[calc(11px*var(--font-scale))] border-t border-[var(--border)]/30 pt-2"
          style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        >
          <span className="text-[var(--text-secondary)] font-semibold shrink-0">Filters:</span>

          {/* Render active query chips */}
          {parsedSearch.from && (
            <span className="flex items-center gap-1 bg-[var(--accent)]/15 text-[var(--accent-ink)] px-2 py-0.5 rounded-full border border-[var(--accent)]/20">
              From: {parsedSearch.from}
              <button type="button" aria-label="Remove sender filter" onClick={() => removeSearchField('from')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.domain && (
            <span className="flex items-center gap-1 bg-[var(--accent)]/15 text-[var(--accent-ink)] px-2 py-0.5 rounded-full border border-[var(--accent)]/20">
              Domain: {parsedSearch.domain}
              <button type="button" aria-label="Remove domain filter" onClick={() => removeSearchField('domain')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.hasAttachment !== undefined && (
            <span className="flex items-center gap-1 bg-[var(--info)]/15 text-[var(--info)] px-2 py-0.5 rounded-full border border-[var(--info)]/20">
              {parsedSearch.hasAttachment ? 'Has Attachments' : 'No Attachments'}
              <button type="button" aria-label="Remove attachment filter" onClick={() => removeSearchField('hasAttachment')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.isUnread !== undefined && (
            <span className="flex items-center gap-1 bg-[var(--success)]/15 text-[var(--success-solid)] px-2 py-0.5 rounded-full border border-[var(--success)]/20">
              {parsedSearch.isUnread ? 'Unread' : 'Read'}
              <button type="button" aria-label="Remove read status filter" onClick={() => removeSearchField('isUnread')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.label && (
            <span className="flex items-center gap-1 bg-[var(--ai-accent)]/15 text-[var(--ai-solid)] px-2 py-0.5 rounded-full border border-[var(--ai-accent)]/20">
              Label: {parsedSearch.label}
              <button type="button" aria-label="Remove label filter" onClick={() => removeSearchField('label')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.inSplit && (
            <span className="flex items-center gap-1 bg-[var(--warning)]/15 text-[var(--warning-solid)] px-2 py-0.5 rounded-full border border-[var(--warning)]/20">
              Split: {parsedSearch.inSplit}
              <button type="button" aria-label="Remove split filter" onClick={() => removeSearchField('inSplit')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.after && (
            <span className="flex items-center gap-1 bg-[var(--text-tertiary)]/15 text-[var(--text-secondary)] px-2 py-0.5 rounded-full border border-[var(--border)]">
              After: {parsedSearch.after}
              <button type="button" aria-label="Remove start date filter" onClick={() => removeSearchField('after')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.before && (
            <span className="flex items-center gap-1 bg-[var(--text-tertiary)]/15 text-[var(--text-secondary)] px-2 py-0.5 rounded-full border border-[var(--border)]">
              Before: {parsedSearch.before}
              <button type="button" aria-label="Remove end date filter" onClick={() => removeSearchField('before')} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          )}
          {parsedSearch.textTerms.map((term: string, i: number) => (
            <span key={i} className="flex items-center gap-1 bg-[var(--border)] text-[var(--text-secondary)] px-2 py-0.5 rounded-full border border-[var(--border)]">
              "{term}"
              <button type="button" aria-label={`Remove search term ${term}`} onClick={() => removeSearchField('textTerms', term)} className="hover:text-[var(--danger-solid)] cursor-pointer"><X className="w-2.5 h-2.5" /></button>
            </span>
          ))}


        </div>
      )}
    </header>
  );
});

SearchCockpitBar.displayName = 'SearchCockpitBar';
