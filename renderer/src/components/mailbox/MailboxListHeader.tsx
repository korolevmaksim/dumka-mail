import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, RotateCcw, Undo2 } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { retryModel } from '../../stores/useAgentPrep';
import { keymapShortcut } from '../../../../shared/appKeymap';
import { isUndoableMailActionLog } from '../../../../shared/mailActionFeedback';
import { MAILBOX_VIEW_LABELS, MAILBOX_VIEW_ORDER } from '../../../../shared/mailboxNavigation';
import type { MailboxView } from '../../../../shared/types';
import { MAILBOX_ICONS } from './mailboxIcons';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import './harborMailbox.css';

interface MailboxListHeaderProps {
  onOpenCommandPalette?: () => void;
}

/** Mirrors LeftRail mailbox switching: floats inline drafts, clears active search, and navigates to `id`. */
export function navigateMailboxFromSwitcher(
  store: {
    activeDraft: unknown;
    composeLayout: 'inline' | 'floating';
    setComposeLayout: (layout: 'inline' | 'floating') => void;
    setWorkspaceView: (view: 'mail') => void;
    setSearchQuery: (query: string) => void;
    setMailboxView: (view: MailboxView) => void;
    setSettingsOpen: (open: boolean) => void;
    setCleanupOpen: (open: boolean) => void;
  },
  id: MailboxView,
): void {
  if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
  store.setWorkspaceView('mail');
  store.setSearchQuery('');
  store.setMailboxView(id);
  store.setSettingsOpen(false);
  store.setCleanupOpen(false);
}

/**
 * Compact Harbor mailbox header: accessible title/mailbox switcher, truthful count,
 * subtle rule-sorting status, Undo, and the `#dm-files-control` portal mount for the
 * separate AttachmentShelf. Primary Compose and Command Palette live in the shell.
 */
export function MailboxListHeader(_props: MailboxListHeaderProps) {
  const store = useAppStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const view = store.mailboxView;
  const isSearching = Boolean(store.searchQuery.trim());
  // In the unified view the title says so: the rows then carry an account marker each.
  const unified = store.activeAccount?.id === 'unified' && store.accounts.length > 1;
  const mailboxLabel = unified && view === 'inbox'
    ? 'All inboxes'
    : unified
      ? `${MAILBOX_VIEW_LABELS[view]} · all accounts`
      : MAILBOX_VIEW_LABELS[view];
  const label = isSearching ? 'Search results' : mailboxLabel;
  const undoShortcut = keymapShortcut('undo', store.settings.shortcuts);
  const canUndo = store.actionLog.some(isUndoableMailActionLog);
  const countFor = (id: MailboxView) => (id === 'drafts' ? store.draftsList.length : store.mailboxCounts[id] || 0);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node) || triggerRef.current?.contains(event.target as Node)) return;
      setMenuOpen(false);
    };
    window.addEventListener('mousedown', close);
    const frame = window.requestAnimationFrame(() => {
      const target = menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')
        || menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]');
      target?.focus();
    });
    return () => {
      window.removeEventListener('mousedown', close);
      window.cancelAnimationFrame(frame);
    };
  }, [menuOpen]);

  useEffect(() => setMenuOpen(false), [view]);

  useEscapeLayer(menuOpen, () => {
    setMenuOpen(false);
    triggerRef.current?.focus();
  });

  const choose = (id: MailboxView) => {
    navigateMailboxFromSwitcher(store, id);
    setMenuOpen(false);
    triggerRef.current?.focus();
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // The switcher owns its keys while open (mail shortcuts must not fire behind it).
    event.stopPropagation();
    const options = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') || []);
    const current = options.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      options[(current + delta + options.length) % options.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      options[event.key === 'Home' ? 0 : options.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setMenuOpen(false);
    }
  };

  const inboxCount = store.mailboxCounts.inbox || 0;
  // No count while the list is not known yet: "clear" or "0" would be a guess.
  const subtitle = view !== 'drafts' && store.mailboxListStatus !== 'ready'
    ? ''
    : isSearching
      ? `${store.visibleThreads.length}`
      : view === 'inbox'
        ? store.fetchingInbox && inboxCount === 0
          ? 'fetching…'
          : inboxCount === 0 ? 'clear' : `${inboxCount}`
        : view === 'drafts'
          ? `${store.draftsList.length}`
          : `${store.visibleThreads.length}`;

  const subtitleTitle = view === 'inbox' && !isSearching && store.mailboxListStatus === 'ready' && inboxCount > 0
    ? `${inboxCount} left in inbox`
    : undefined;

  return (
    <div className="dm-mail-tabs dm-toolbar dm-harbor-header flex shrink-0 select-none flex-col">
      <div className="flex min-h-[max(46px,var(--split-tabs-h))] items-center justify-between gap-2 px-[var(--row-px)] py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative flex min-w-0 shrink items-center">
            {/* The heading holds the switcher button (a heading inside a button is invalid). */}
            <h2 className="m-0 flex min-w-0 max-w-full">
              <button
                ref={triggerRef}
                type="button"
                data-mailbox-switcher
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(open => !open)}
                title="Switch mailbox (G / ⇧G)"
                className="dm-mailbox-switcher dm-harbor-title-btn"
              >
                <span className="min-w-0 truncate">{label}</span>
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />
              </button>
            </h2>
            {menuOpen && (
              <div
                ref={menuRef}
                role="menu"
                aria-label="Mailboxes"
                onKeyDown={handleMenuKeyDown}
                className="dm-overlay absolute left-0 top-[calc(100%+4px)] z-40 w-56 rounded-[var(--panel-radius)] border border-[var(--strong-border)] bg-[var(--panel-bg)] p-1.5 shadow-[var(--overlay-shadow)]"
              >
                {MAILBOX_VIEW_ORDER.map((id, index) => {
                  const Icon = MAILBOX_ICONS[id];
                  const isActive = !isSearching && id === view;
                  const count = countFor(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      data-mailbox-option={id}
                      tabIndex={isActive || (isSearching && index === 0) ? 0 : -1}
                      onClick={() => choose(id)}
                      className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-[var(--control-radius)] px-2.5 py-1.5 text-left text-[calc(13px*var(--font-scale))] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                        isActive
                          ? 'bg-[var(--accent-surface)] font-semibold text-[var(--accent-solid)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--hover-row)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                        <span className="truncate">{MAILBOX_VIEW_LABELS[id]}</span>
                      </span>
                      {count > 0 && (
                        <span className="shrink-0 tabular-nums text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {subtitle ? (
            <span
              data-inbox-left
              title={subtitleTitle}
              aria-label={subtitleTitle}
              className="shrink-0 tabular-nums text-[calc(13px*var(--font-scale))] text-[var(--text-secondary)]"
            >
              {subtitle}
            </span>
          ) : (
            <span data-inbox-left className="sr-only" />
          )}
          {store.sectioned && !store.hasModel && !store.modelSortingPaused && (
            <span
              data-basic-sorting
              className="dm-harbor-basic-label truncate"
              title="Sections come from rules on this Mac. Background sorting with a model is off or not set up (Settings → AI model)."
            >
              <span aria-hidden="true" className="mr-1.5 text-[var(--text-tertiary)]">·</span>
              <span className="dm-harbor-basic-long truncate">Sorted by rules</span>
              <span aria-hidden="true" className="dm-harbor-basic-short truncate">Rules</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-header-undo
            onClick={() => void store.undoLastAction()}
            disabled={!canUndo}
            title={canUndo
              ? (undoShortcut ? `Undo last action (${undoShortcut})` : 'Undo last action')
              : 'Nothing to undo'}
            aria-label="Undo last action"
            className="dm-harbor-icon-btn cursor-pointer"
          >
            <Undo2 aria-hidden="true" className="h-4 w-4" />
          </button>
          {/* Portal target for the sibling AttachmentShelf Files toggle & count. */}
          <div id="dm-files-control" className="flex shrink-0 items-center" />
        </div>
      </div>

      {store.sectioned && store.modelSortingPaused && (
        <div
          data-model-sorting-paused
          role="status"
          className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--warning)_10%,var(--panel-bg))] px-[var(--row-px)] py-1.5 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]"
        >
          <span
            className="min-w-0 truncate"
            title="The model did not answer, so sections come from rules on this Mac for now. Nothing in your mail changed."
          >
            Model not answering · sorted by rules
          </span>
          <button
            type="button"
            onClick={() => retryModel()}
            className="dm-harbor-btn-secondary dm-harbor-btn-compact"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
