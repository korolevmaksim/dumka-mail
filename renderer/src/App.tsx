import { mailboxListScopeKey } from './lib/mailboxFocus';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useAppStore, AppStoreProvider } from './stores/AppStore';
import { useKeyboard } from './hooks/useKeyboard';
import { escapeLayerCount, useEscapeLayer } from './hooks/useEscapeLayer';
import { MailOpen, Send } from 'lucide-react';
import { Sidebar } from './components/shell/Sidebar';
import { goToPage } from './components/shell/navigation';
import { ActivityPage } from './components/pages/ActivityPage';
import { PeoplePage } from './components/pages/PeoplePage';
import { SidePanel } from './components/panel/SidePanel';
import { EmptyState } from './components/ui';
import { closeSideTab, getShellState, onShellRequest, openShellPage, requestShell, setShellState, useShellState } from './lib/shellState';
import { BatchActions } from './components/layout/BatchActions';
import { ConversationMenu } from './components/layout/ConversationMenu';
import { SearchFindings } from './components/layout/SearchFindings';
import { AttachmentShelf } from './components/files/AttachmentShelf';
import { SnoozeMenu } from './components/SnoozeMenu';
import { ToastHost } from './components/Toast';
import { GoogleAuthBanner } from './components/GoogleAuthBanner';
import { MailboxSyncBanner } from './components/MailboxSyncBanner';
import { ConnectGmailPanel } from './components/ConnectGmailPanel';
import { SettingsPanel } from './components/settings/SettingsPanel';
import { SearchCockpitBar } from './components/layout/SearchCockpitBar';
import { BottomShortcutBar } from './components/layout/BottomShortcutBar';
import { CommandPalette } from './components/layout/CommandPalette';
import { FloatingComposeDrawer } from './components/layout/FloatingComposeDrawer';
import { ShortcutGuideOverlay } from './components/layout/ShortcutGuideOverlay';
import { MailboxList } from './components/mailbox/MailboxList';
import { ListResizeHandle } from './components/mailbox/ListResizeHandle';
import { resolveListWidth, type ListWidthMode } from '../../shared/listLayout';
import { MailboxListHeader } from './components/mailbox/MailboxListHeader';
import { ClearGroupPane, DoneSummaryPane, FetchingInboxPane, MailboxIdlePane, PreparedPane } from './components/mailbox/ReadingAreaPanes';
import { MoveToSectionPopover } from './components/mailbox/MoveToSectionPopover';
import { senderSectionAvailability } from '../../shared/senderSections';
import { senderSectionSenderName } from './stores/useSenderSections';
import { SenderRuleConsentDialog } from './components/mailbox/SenderRuleRows';
import { UnsubscribeConfirmSheet } from './components/UnsubscribeConfirmSheet';
import { COMPACT_SIDEBAR_QUERY, NARROW_MAIL_LAYOUT_QUERY, useMediaQuery } from './hooks/useMediaQuery';
import { useInviteRsvp } from './hooks/useInviteRsvp';
import { useNoReplyReminders } from './hooks/useNoReplyReminders';
import { useHeldScheduledSends } from './hooks/useHeldScheduledSends';
import { ThreadReader, type ThreadFindState } from './components/reader/ThreadReader';
import { CalendarWorkspace } from './calendar/CalendarWorkspace';
import { emitToast } from './lib/toastBus';
import { composeOrConnectAccount } from './lib/composeOrConnect';
import { resolveComposeAccountId } from './lib/composeAccount';
import { shouldCloseReaderForSearchChange } from './lib/searchReaderBehavior';
import { applyEmailSearchHighlights, clearEmailSearchHighlights, EMAIL_BODY_READY_EVENT } from './lib/emailSearchHighlights';
import { isTextEditingElement } from './lib/undoRouting';
import { isUndoableMailActionLog } from '../../shared/mailActionFeedback';
import { threadNeedsInviteAnswer } from '../../shared/inviteRsvp';
import type { MailThread } from '../../shared/types';

function AppContent() {
  const store = useAppStore();
  const inviteRsvp = useInviteRsvp();
  useNoReplyReminders();
  useHeldScheduledSends();
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutGuideOpen, setShortcutGuideOpen] = useState(false);
  const [reminderTargets, setReminderTargets] = useState<MailThread[] | null>(null);
  const reminderTargetThread = reminderTargets?.[0] ?? null;
  const compactByDefault = useMediaQuery(COMPACT_SIDEBAR_QUERY);
  const [collapsedChoice, setCollapsed] = useState<boolean | null>(null);
  const collapsed = collapsedChoice ?? compactByDefault;
  const page = useShellState(state => state.page);
  const sideTab = useShellState(state => state.sideTab);
  const readingOverlay = useShellState(state => state.readingOverlay);
  const inCalendar = store.workspaceView === 'calendar';
  const hasAccounts = store.accounts.length > 0;
  const mailVisible = !inCalendar && !page;
  const [moveToSectionThread, setMoveToSectionThread] = useState<MailThread | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    thread: MailThread;
  } | null>(null);
  const narrowLayout = useMediaQuery(NARROW_MAIL_LAYOUT_QUERY);
  // The mailbox list's width: remembered per layout, previewed live while its divider is dragged.
  const listColumnRef = useRef<HTMLDivElement>(null);
  const [listWidthPreview, setListWidthPreview] = useState<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const previousSearchQueryRef = useRef(store.searchQuery);
  const startupBehaviorAppliedRef = useRef(false);

  // Set platform attribute for cross-platform layout padding overrides (macOS vs Windows/Linux titlebars)
  useEffect(() => {
    const isMac = window.navigator.platform.includes('Mac');
    document.documentElement.setAttribute('data-platform', isMac ? 'darwin' : 'other');
  }, []);

  useEffect(() => {
    if (!store.settingsLoaded || startupBehaviorAppliedRef.current) return;
    startupBehaviorAppliedRef.current = true;
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
    // Today is no longer a screen of its own (SPEC §2): a saved "today"
    // startup preference opens the inbox.
    store.setWorkspaceView('mail');
    if (store.settings.general.startupBehavior === 'commandPalette') {
      setCommandPaletteOpen(true);
    }
  }, [store.settings.general.startupBehavior, store.settingsLoaded]);

  // Listen to native Electron menu commands
  useEffect(() => {
    if (!window.electronAPI || !window.electronAPI.onExecuteCommand) return;
    const unsubscribe = window.electronAPI.onExecuteCommand((cmdId: string) => {
      const editing = cmdId === 'edit.undo' && isTextEditingElement(document.activeElement);
      const closesSettings = cmdId === 'view.settings' && store.settingsOpen;
      if (!editing && (escapeLayerCount() || (!closesSettings && document.querySelector('[role="dialog"][aria-modal="true"]')))) return;
      if (!editing && cmdId === 'edit.undo' && (store.settingsOpen || store.workspaceView === 'calendar' || getShellState().page || getShellState().readingOverlay)) return;
      switch (cmdId) {
        case 'file.newDraft': {
          if (store.workspaceView === 'today') break;
          composeOrConnectAccount(store);
          break;
        }
        case 'edit.undo':
          if (isTextEditingElement(document.activeElement)) {
            window.electronAPI.undoFocusedInput().catch(err => {
              console.error('Failed to undo focused text input:', err);
            });
            break;
          }
          if (store.workspaceView === 'today') break;
          store.undoLastAction();
          break;
        case 'view.toggleAiCopilot':
          store.setAiPanelOpen(!store.aiPanelOpen);
          break;
        case 'view.settings':
          store.setSettingsOpen(!store.settingsOpen);
          store.setCleanupOpen(false);
          break;
        case 'view.toggleTheme': {
          const nextTheme = store.theme === 'system' ? 'light' : (store.theme === 'light' ? 'dark' : 'system');
          store.setTheme(nextTheme);
          break;
        }
      }
    });
    return unsubscribe;
  }, [store]);

  const hasActiveDraft = Boolean(store.activeDraft);

  useEffect(() => {
    if (!window.electronAPI?.setMenuCommandState) return;

    const canCreateDraft = store.accounts.length === 0
      || Boolean(resolveComposeAccountId(store.activeAccount, store.accounts));
    const canUndo = hasActiveDraft
      || store.actionLog.some(isUndoableMailActionLog);

    window.electronAPI.setMenuCommandState({ canCreateDraft, canUndo }).catch(err => {
      console.error('Failed to update native menu command state:', err);
    });
  }, [store.activeAccount, store.accounts, store.actionLog, hasActiveDraft]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Reader search states
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [threadMatchesCount, setThreadMatchesCount] = useState(0);
  const [threadActiveMatchIndex, setThreadActiveMatchIndex] = useState(0);

  const nextThreadMatch = () => {
    if (threadMatchesCount > 0) {
      setThreadActiveMatchIndex((prev) => (prev + 1) % threadMatchesCount);
    }
  };

  const prevThreadMatch = () => {
    if (threadMatchesCount > 0) {
      setThreadActiveMatchIndex((prev) => (prev - 1 + threadMatchesCount) % threadMatchesCount);
    }
  };

  const threadFind: ThreadFindState = {
    open: threadSearchOpen,
    query: threadSearchQuery,
    matchesCount: threadMatchesCount,
    activeIndex: threadActiveMatchIndex,
    setQuery: (query) => {
      setThreadSearchQuery(query);
      setThreadActiveMatchIndex(0);
    },
    next: nextThreadMatch,
    prev: prevThreadMatch,
    close: () => {
      setThreadSearchOpen(false);
      setThreadSearchQuery('');
    },
  };

  // Manage highlights in the thread reader pane DOM. Re-run when a mail iframe
  // finishes writing so the first find-in-email pass is not racing doc.write.
  useEffect(() => {
    const apply = () => {
      const pane = document.getElementById('thread-reader-pane');
      if (!pane) return;

      clearEmailSearchHighlights(pane);

      if (!threadSearchOpen || !threadSearchQuery.trim()) {
        setThreadMatchesCount(0);
        setThreadActiveMatchIndex(0);
        return;
      }

      const { count } = applyEmailSearchHighlights(pane, threadSearchQuery, threadActiveMatchIndex);
      setThreadMatchesCount(count);
    };

    apply();
    window.addEventListener(EMAIL_BODY_READY_EVENT, apply);
    return () => window.removeEventListener(EMAIL_BODY_READY_EVENT, apply);
  }, [threadSearchOpen, threadSearchQuery, threadActiveMatchIndex, store.openedThreadMessages]);

  // Close search when opening a different thread
  useEffect(() => {
    setThreadSearchOpen(false);
    setThreadSearchQuery('');
  }, [store.openedThread?.id]);

  // Listen to Cmd+F to open search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!store.openedThread || !mailVisible || store.settingsOpen || getShellState().readingOverlay) return;
      if (escapeLayerCount() || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const isCmdF = (window.navigator.platform.includes('Mac') ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'f';
      if (isCmdF) {
        e.preventDefault();
        setThreadSearchOpen(true);
        setTimeout(() => {
          const inputEl = document.getElementById('thread-search-input');
          if (inputEl) {
            (inputEl as HTMLInputElement).focus();
            (inputEl as HTMLInputElement).select();
          }
        }, 50);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [store.openedThread, mailVisible, store.settingsOpen]);

  useEffect(() => {
    if (!reminderTargetThread) return;
    const close = () => setReminderTargets(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [reminderTargetThread]);

  useEffect(() => {
    const handleGlobalClick = () => {
      if (contextMenu) setContextMenu(null);
    };
    window.addEventListener('click', handleGlobalClick);
    window.addEventListener('contextmenu', handleGlobalClick);
    return () => {
      window.removeEventListener('click', handleGlobalClick);
      window.removeEventListener('contextmenu', handleGlobalClick);
    };
  }, [contextMenu]);

  // The row context menu is the innermost layer while open: Esc closes only it.
  useEscapeLayer(Boolean(contextMenu), () => setContextMenu(null));
  // Stable, so the popover's dialog focus effect does not re-run each render.
  const closeMoveToSection = useCallback(() => setMoveToSectionThread(null), []);

  useEffect(() => {
    const previousSearchQuery = previousSearchQueryRef.current;
    const nextSearchQuery = store.searchQuery;
    previousSearchQueryRef.current = nextSearchQuery;

    if (shouldCloseReaderForSearchChange({
      previousSearchQuery,
      nextSearchQuery,
      hasOpenedThread: Boolean(store.openedThread),
      enablePreviewPane: store.enablePreviewPane,
    })) {
      store.openThread(null);
    }
  }, [store.searchQuery, store.openedThread, store.enablePreviewPane]);

  const openReminderPicker = (thread: MailThread) => {
    setCommandPaletteOpen(false);
    setReminderTargets([thread]);
  };

  const openReminderForCurrentTarget = () => {
    const target = store.openedThread || store.listNavigationThreads.find(t => t.id === store.focusedThreadId) || store.listNavigationThreads[0];
    if (!target) {
      emitToast({ type: 'info', message: 'No thread selected.' });
      return;
    }
    openReminderPicker(target);
  };

  const openMoveToSectionForCurrentTarget = () => {
    const target = store.openedThread
      || (store.focusedCollapsedGroup ? null : store.listNavigationThreads.find(t => t.id === store.focusedThreadId));
    if (!target || store.mailboxView !== 'inbox') {
      emitToast({ type: 'info', message: 'Open or focus an inbox conversation to move it.' });
      return;
    }
    setMoveToSectionThread(target);
  };

  const focusSearch = () => {
    openShellPage(null);
    if (store.workspaceView === 'calendar') store.setWorkspaceView('mail');
    if (store.openedThread && (narrowLayout || !store.enablePreviewPane)) void store.openThread(null);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => searchInputRef.current?.focus()));
  };

  const shellRef = useRef({ store, focusSearch });
  shellRef.current = { store, focusSearch };
  useEffect(() => onShellRequest(request => {
    switch (request.type) {
      case 'snooze':
        if (request.threads.length === 0) return false;
        setCommandPaletteOpen(false);
        // Opened after the click that asked for it, which would otherwise dismiss the menu.
        window.setTimeout(() => setReminderTargets(request.threads), 0);
        return true;
      case 'move': setMoveToSectionThread(request.thread); return true;
      case 'commands': setCommandPaletteOpen(true); return true;
      case 'shortcuts': setShortcutGuideOpen(true); return true;
      case 'search': shellRef.current.focusSearch(); return true;
      // 'ask' belongs to SidePanel, whose handler is registered before this one.
      default: return false;
    }
  }), []);

  // A conversation opened from elsewhere (a notification, a source in Ask Dumka) brings the mailbox back.
  const openedKey = store.openedThread ? `${store.openedThread.accountId}:${store.openedThread.id}` : null;
  const previousOpened = useRef(openedKey);
  useEffect(() => {
    if (openedKey && openedKey !== previousOpened.current) {
      openShellPage(null);
      requestShell({ type: 'closeReadingOverlay' });
    }
    previousOpened.current = openedKey;
  }, [openedKey]);
  // However Calendar was entered (shortcut, notification, a link in a message), mail-only layers close.
  useEffect(() => {
    if (!inCalendar) return;
    const current = shellRef.current.store;
    if (current.activeDraft && current.composeLayout === 'inline') current.setComposeLayout('floating');
    requestShell({ type: 'closeReadingOverlay' });
    closeSideTab();
    openShellPage(null);
  }, [inCalendar]);
  useEffect(() => { if (store.aiPanelOpen) closeSideTab(); }, [store.aiPanelOpen]);
  useEffect(() => { if (sideTab && shellRef.current.store.aiPanelOpen) shellRef.current.store.setAiPanelOpen(false); }, [sideTab]);
  const readingSlot = useCallback((node: HTMLElement | null) => setShellState({ readingSlot: node }), []);
  useKeyboard({
    isComposeActive: !!store.activeDraft,
    isSearchActive: !!store.searchQuery,
    onSearchFocus: focusSearch,
    commandPaletteOpen,
    setCommandPaletteOpen,
    onOpenShortcutGuide: () => {
      setCommandPaletteOpen(false);
      setShortcutGuideOpen(true);
    },
    onOpenReminder: openReminderPicker,
    onOpenMoveToSection: (thread) => {
      setCommandPaletteOpen(false);
      setMoveToSectionThread(thread);
    },
    onAnswerInvite: (thread, answer) => {
      setCommandPaletteOpen(false);
      void inviteRsvp.answer(thread, answer);
    },
    // Layers close innermost first. Popovers and menus (compose menus, More,
    // the mailbox switcher, search filters, the row context menu) take Esc
    // before this chain via `useEscapeLayer`; dialogs with `useDialogFocus`
    // stop it too. Here: find-in-thread bar → sheets / dialogs → Ask Dumka →
    // reply dock → Today → reader → search.
    onEscape: () => {
      if (threadSearchOpen) {
        setThreadSearchOpen(false);
        setThreadSearchQuery('');
      } else if (shortcutGuideOpen) {
        setShortcutGuideOpen(false);
      } else if (commandPaletteOpen) {
        setCommandPaletteOpen(false);
      } else if (reminderTargetThread) {
        setReminderTargets(null);
      } else if (moveToSectionThread) {
        setMoveToSectionThread(null);
      } else if (store.settingsOpen) {
        store.setSettingsOpen(false);
      } else if (store.cleanupOpen) {
        store.setCleanupOpen(false);
      } else if (requestShell({ type: 'closeReadingOverlay' })) {
        // A file preview in the reading area closes first.
      } else if (store.activeDraft && document.activeElement?.closest('[data-reply-dock], .dm-compose')) {
        void store.closeDraftKeepingIt();
      } else if (mailVisible && store.selectedThreadIds.size > 0) {
        store.clearThreadSelection();
      } else if (store.aiPanelOpen) {
        // Ask Dumka returns focus to where it was opened from when it unmounts.
        store.setAiPanelOpen(false);
      } else if (getShellState().sideTab) {
        closeSideTab();
      } else if (store.activeDraft) {
        // Esc in the reply/compose editor keeps the draft (SPEC §3).
        void store.closeDraftKeepingIt();
      } else if (getShellState().page && !inCalendar) {
        openShellPage(null);
      } else if (inCalendar) {
        // The calendar handles its own layers.
      } else if (store.workspaceView === 'today') {
        store.setWorkspaceView('mail');
      } else if (store.openedThread) {
        void store.closeOpenedThread();
      } else if (store.searchQuery) {
        store.setSearchQuery('');
      }
    }
  });

  const hasOpenThread = Boolean(store.openedThread);
  // Below 1000 px (or with the preview pane off) an open conversation replaces
  // the list; Esc goes back.
  const readerReplacesList = (hasOpenThread || readingOverlay) && (narrowLayout || !store.enablePreviewPane);
  const showReadingArea = hasOpenThread || readingOverlay || (store.enablePreviewPane && !narrowLayout);
  // One width whether or not a conversation is open, so the list never jumps.
  const listWidthMode: ListWidthMode = 'reading';
  const storedListWidth = store.settings.appearance.listWidthReading;
  const sharedWidth = Math.max(0, viewportWidth - (collapsed ? 60 : 224) - 8);
  const listWidth = !showReadingArea
    ? '100%'
    : listWidthPreview !== null ? `${listWidthPreview}px` : resolveListWidth(storedListWidth, listWidthMode, sharedWidth);
  const inboxHome = store.mailboxView === 'inbox' && !store.searchQuery.trim() && store.accounts.length > 0;
  // While the list is not known yet, the reading area must not call the inbox
  // clear; it stays blank until the list says what is there.
  const idleReadingPane = store.searchQuery.trim() && store.mailboxView !== 'drafts' ? <SearchFindings />
    : store.mailboxListStatus === 'failed' && store.mailboxView !== 'drafts' ? null
    : !inboxHome ? <MailboxIdlePane />
    : store.mailboxListStatus === 'loading' ? <div data-reading-pane-pending aria-hidden="true" className="flex-1 bg-[var(--panel-bg)]" />
    : store.groupViewStates.clear?.expanded ? <ClearGroupPane />
    : store.fetchingInbox ? <FetchingInboxPane />
    : store.visibleThreads.length > 0 ? <PreparedPane />
    : <DoneSummaryPane />;

  return (
    <div data-compact-nav={collapsed} data-bare={!hasAccounts} data-side-panel={Boolean(store.aiPanelOpen || sideTab) && !compactByDefault}
      className="dm-app-shell flex flex-col h-screen w-full overflow-hidden select-none text-[calc(13px*var(--font-scale))]">
      {!hasAccounts && <div className="shell-bare-drag" aria-hidden="true" />}
      <div className="dm-app-layout flex flex-row flex-1 min-h-0 overflow-hidden relative">
        {hasAccounts && <Sidebar compact={collapsed} onToggleCompact={() => setCollapsed(!collapsed)} />}

        <div className="dm-workspace-frame flex flex-1 flex-col overflow-hidden">
          <GoogleAuthBanner />
          <MailboxSyncBanner />
          <div className="shell-columns">
          <div className="dm-workspace relative flex flex-col flex-1 min-w-0 overflow-hidden">
            {inCalendar && (
              <div className="shell-calendar">
                <CalendarWorkspace />
              </div>
            )}

            <div className="flex flex-1 min-h-0 overflow-hidden" inert={inCalendar || undefined}>
              {!hasAccounts ? (
                <ConnectGmailPanel />
              ) : page === 'activity' ? (
                <ActivityPage />
              ) : page === 'people' ? (
                <PeoplePage />
              ) : (
                <>
                  <div
                    ref={listColumnRef}
                    className="dm-thread-list relative flex h-full shrink-0 flex-col overflow-hidden"
                    data-list-width="reading"
                    style={{
                      width: listWidth,
                      maxWidth: showReadingArea ? 'calc(100% - 420px)' : undefined,
                      display: readerReplacesList ? 'none' : 'flex',
                    }}
                  >
                    {showReadingArea && !readerReplacesList && (
                      <ListResizeHandle mode={listWidthMode} listRef={listColumnRef} onPreview={setListWidthPreview} />
                    )}
                    <SearchCockpitBar ref={searchInputRef} />
                    {store.mailboxView !== 'drafts' && store.selectedThreadIds.size > 0
                      ? <BatchActions />
                      : <MailboxListHeader onOpenCommandPalette={() => setCommandPaletteOpen(true)} />}
                    {!inCalendar && <AttachmentShelf />}
                    <MailboxList
                      key={mailboxListScopeKey(store.activeAccount?.id, store.mailboxView)}
                      onThreadContextMenu={(event, thread) => setContextMenu({ x: event.clientX, y: event.clientY, thread })}
                    />
                  </div>

                  {showReadingArea && <div className="shell-reading" data-overlay={readingOverlay}>
                  <div className="shell-reading-slot" ref={readingSlot} />
                  {store.openedThread ? (
                    <ThreadReader
                      key={`${store.openedThread.accountId}:${store.openedThread.id}`}
                      thread={store.openedThread}
                      readerReplacesList={readerReplacesList}
                      find={threadFind}
                      onOpenReminder={openReminderPicker}
                      onOpenMoveToSection={(thread) => setMoveToSectionThread(thread)}
                    />
                  ) : idleReadingPane ? (
                    idleReadingPane
                  ) : (
                    <EmptyState icon={MailOpen} title="No conversation open">Choose a conversation from the list.</EmptyState>
                  )}
                  </div>}
                </>
              )}
            </div>
          </div>
          {hasAccounts && <SidePanel />}
          </div>
        </div>
      </div>

      {store.settingsOpen && (
        <div className="shell-settings" onMouseDown={event => { if (event.target === event.currentTarget) store.setSettingsOpen(false); }}>
          <div className="shell-settings-window" role="dialog" aria-modal="true" aria-label="Settings">
            <SettingsPanel />
          </div>
        </div>
      )}

      {store.pendingSend && (
        <div className="shell-toasts shell-pending-send" role="status">
          <div className="shell-toast fade-in-up">
            <Send aria-hidden="true" />
            <span className="flex-1 tabular-nums">Sending in {store.pendingSendSeconds}s…</span>
            <button type="button" onClick={() => void store.cancelPendingSend()}>Undo</button>
          </div>
        </div>
      )}

      {/* 5. COMMAND PALETTE OVERLAY */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onSearchFocus={focusSearch}
        onOpenShortcutGuide={() => setShortcutGuideOpen(true)}
        extraCommands={[
          ...(hasAccounts ? [
            { id: 'open-accounts', group: 'settings', title: 'Switch account or theme', action: () => { window.setTimeout(() => requestShell({ type: 'accounts' }), 0); } },
            { id: 'open-activity', group: 'navigation', title: 'Activity and permissions', action: () => goToPage(store, 'activity') },
            { id: 'open-people', group: 'navigation', title: 'People', keywords: ['contacts'], action: () => goToPage(store, 'people') },
            { id: 'toggle-sidebar', group: 'navigation', title: collapsed ? 'Expand sidebar' : 'Collapse sidebar', action: () => setCollapsed(!collapsed) },
          ] : []),
          ...(hasAccounts && mailVisible && !readerReplacesList && !readingOverlay && store.mailboxView !== 'drafts' ? [{
            id: 'toggle-files', group: 'navigation', title: store.settings.general.showRecentFiles === false ? 'Show recent files' : 'Hide recent files', keywords: ['files', 'attachments'],
            action: () => { void store.updateSettings(next => { next.general.showRecentFiles = next.general.showRecentFiles === false; }); },
          }] : []),
        ]}
        onClose={() => setCommandPaletteOpen(false)}
        onOpenReminder={openReminderForCurrentTarget}
        onOpenMoveToSection={openMoveToSectionForCurrentTarget}
        onAnswerInvite={(answer) => {
          const target = store.openedThread
            || (store.focusedCollapsedGroup ? null : store.listNavigationThreads.find(t => t.id === store.focusedThreadId));
          if (!target || !threadNeedsInviteAnswer(target)) {
            emitToast({ type: 'info', message: 'Open or focus an invitation that still needs an answer.' });
            return;
          }
          void inviteRsvp.answer(target, answer);
        }}
      />

      <ShortcutGuideOverlay
        isOpen={shortcutGuideOpen}
        settings={store.settings.shortcuts}
        onClose={() => setShortcutGuideOpen(false)}
      />

      {/* 6. BOTTOM SHORTCUTS HINTS BAR */}
      <BottomShortcutBar />

      {/* Floating Compose Drawer Overlay */}
      <FloatingComposeDrawer />

      {reminderTargets && reminderTargetThread && (
        <SnoozeMenu
          floating
          targetSubject={reminderTargets.length > 1 ? `${reminderTargets.length} conversations` : reminderTargetThread.subject}
          onPick={async (date) => {
            if (reminderTargets.length === 1) { await store.snoozeThread(reminderTargetThread, date); return; }
            store.clearThreadSelection();
            await store.snoozeThreads(reminderTargets, date);
          }}
          onClose={() => setReminderTargets(null)}
        />
      )}

      {moveToSectionThread && (
        <MoveToSectionPopover
          thread={moveToSectionThread}
          hasModel={store.hasModel}
          currentSection={store.sectionOfThread(moveToSectionThread)}
          decision={store.decisionOfThread(moveToSectionThread)}
          alwaysForSender={senderSectionAvailability(moveToSectionThread, moveToSectionThread.accountId) === 'available'
            ? senderSectionSenderName(moveToSectionThread)
            : null}
          onChoose={(decision, options) => void store.moveThreadToSection(moveToSectionThread, decision, options)}
          onClose={closeMoveToSection}
        />
      )}

      {store.unsubscribeReviewTargets && (
        <UnsubscribeConfirmSheet
          targets={store.unsubscribeReviewTargets}
          showAccounts={store.activeAccount?.id === 'unified'}
          busy={store.unsubscribeReviewBusy}
          onConfirm={(options) => void store.confirmUnsubscribeReview(options)}
          onCancel={store.cancelUnsubscribeReview}
        />
      )}

      {contextMenu && <ConversationMenu target={contextMenu} close={() => setContextMenu(null)} move={setMoveToSectionThread} />}
      {store.senderRuleConsent && (
        <SenderRuleConsentDialog
          consent={store.senderRuleConsent}
          onConfirm={() => void store.confirmSenderRuleConsent()}
          onCancel={store.cancelSenderRuleConsent}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppStoreProvider>
      <AppContent />
      <ToastHost />
    </AppStoreProvider>
  );
}
