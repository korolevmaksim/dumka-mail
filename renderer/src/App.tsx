import { mailboxListScopeKey } from './lib/mailboxFocus';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useAppStore, AppStoreProvider } from './stores/AppStore';
import { useKeyboard } from './hooks/useKeyboard';
import { escapeLayerCount, useEscapeLayer } from './hooks/useEscapeLayer';
import { Inbox, Mail } from 'lucide-react';
import { HarborDialog, type HarborPanel } from './components/layout/HarborDialog';
import { BatchActions } from './components/layout/BatchActions';
import { ConversationMenu } from './components/layout/ConversationMenu';
import { SearchFindings } from './components/layout/SearchFindings';
import { AttachmentShelf } from './components/files/AttachmentShelf';
import './harbor.css';
import { SnoozeMenu } from './components/SnoozeMenu';
import { ToastHost } from './components/Toast';
import { GoogleAuthBanner } from './components/GoogleAuthBanner';
import { MailboxSyncBanner } from './components/MailboxSyncBanner';
import { ConnectGmailPanel } from './components/ConnectGmailPanel';
import { SettingsPanel } from './components/settings/SettingsPanel';
import { LeftRail } from './components/layout/LeftRail';
import { AICopilotPanel } from './components/layout/AICopilotPanel';
import { SearchCockpitBar } from './components/layout/SearchCockpitBar';
import { BottomShortcutBar } from './components/layout/BottomShortcutBar';
import { CommandPalette } from './components/layout/CommandPalette';
import { FloatingComposeDrawer } from './components/layout/FloatingComposeDrawer';
import { ShortcutGuideOverlay } from './components/layout/ShortcutGuideOverlay';
import { MailboxList } from './components/mailbox/MailboxList';
import { ListResizeHandle } from './components/mailbox/ListResizeHandle';
import { resolveListWidth, type ListWidthMode } from '../../shared/listLayout';
import { MailboxListHeader } from './components/mailbox/MailboxListHeader';
import { ClearGroupPane, DoneSummaryPane, FetchingInboxPane, PreparedPane } from './components/mailbox/ReadingAreaPanes';
import { MoveToSectionPopover } from './components/mailbox/MoveToSectionPopover';
import { senderSectionAvailability } from '../../shared/senderSections';
import { senderSectionSenderName } from './stores/useSenderSections';
import { SenderRuleConsentDialog } from './components/mailbox/SenderRuleRows';
import { UnsubscribeConfirmSheet } from './components/UnsubscribeConfirmSheet';
import { NARROW_MAIL_LAYOUT_QUERY, useMediaQuery } from './hooks/useMediaQuery';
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
  const [reminderTargetThread, setReminderTargetThread] = useState<MailThread | null>(null);
  const [harborPanel, setHarborPanel] = useState<HarborPanel | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const mailVisible = store.workspaceView !== 'calendar' && !store.settingsOpen;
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
      if (!editing && (escapeLayerCount() || document.querySelector('[role="dialog"][aria-modal="true"]'))) return;
      if (!editing && (store.settingsOpen || store.workspaceView === 'calendar') && cmdId === 'edit.undo') return;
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
          store.setWorkspaceView('mail');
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
      if (!store.openedThread) return;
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
  }, [store.openedThread]);

  useEffect(() => {
    if (!reminderTargetThread) return;
    const close = () => setReminderTargetThread(null);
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
    setReminderTargetThread(thread);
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

  const focusSearch = () => window.requestAnimationFrame(() => searchInputRef.current?.focus());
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
        setReminderTargetThread(null);
      } else if (moveToSectionThread) {
        setMoveToSectionThread(null);
      } else if (store.settingsOpen) {
        store.setSettingsOpen(false);
      } else if (store.cleanupOpen) {
        store.setCleanupOpen(false);
      } else if (store.aiPanelOpen) {
        // The floating Ask Dumka panel sits over the reader and the reply dock;
        // it returns focus to where it was opened from when it unmounts.
        store.setAiPanelOpen(false);
      } else if (store.activeDraft) {
        // Esc in the reply/compose editor keeps the draft (SPEC §3).
        void store.closeDraftKeepingIt();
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
  // Three columns at most: rail, list, reading area (SPEC §2/§3). Below
  // 1100 px (or with the preview pane off) an open thread replaces the list;
  // Esc goes back.
  const readerReplacesList = hasOpenThread && (narrowLayout || !store.enablePreviewPane);
  const showReadingArea = hasOpenThread || (store.enablePreviewPane && !narrowLayout);
  const listWidthMode: ListWidthMode = hasOpenThread ? 'reading' : 'home';
  const storedListWidth = listWidthMode === 'reading' ? store.settings.appearance.listWidthReading : store.settings.appearance.listWidthHome;
  // The list and the reading area share what the window leaves after the rail.
  const sharedWidth = Math.max(0, viewportWidth - (listColumnRef.current?.getBoundingClientRect().left ?? 0));
  const listWidth = !showReadingArea
    ? '100%'
    : listWidthPreview !== null ? `${listWidthPreview}px` : resolveListWidth(storedListWidth, listWidthMode, sharedWidth);
  const inboxHome = store.mailboxView === 'inbox' && !store.searchQuery.trim() && store.accounts.length > 0;
  // While the list is not known yet, the reading area must not call the inbox
  // clear; it stays blank until the list says what is there.
  const idleReadingPane = store.searchQuery.trim() && store.mailboxView !== 'drafts' ? <SearchFindings />
    : !inboxHome || store.mailboxListStatus === 'failed' ? null
    : store.mailboxListStatus === 'loading' ? <div data-reading-pane-pending aria-hidden="true" className="flex-1 bg-[var(--panel-bg)]" />
    : store.groupViewStates.clear?.expanded ? <ClearGroupPane />
    : store.fetchingInbox ? <FetchingInboxPane />
    : store.visibleThreads.length > 0 ? <PreparedPane />
    : <DoneSummaryPane />;

  return (
    <div data-compact-nav={collapsed} className="dm-app-shell flex flex-col h-screen w-full overflow-hidden select-none text-[calc(12px*var(--font-scale))] leading-tight">
      <SearchCockpitBar ref={searchInputRef} collapsed={collapsed} toggleRail={() => setCollapsed(!collapsed)}
        openCommands={() => setCommandPaletteOpen(true)} openPanel={setHarborPanel} />
      <div className="dm-app-layout flex flex-row flex-1 overflow-hidden relative">
        {mailVisible && <LeftRail openPanel={setHarborPanel} openCommands={() => setCommandPaletteOpen(true)}
          openShortcuts={() => setShortcutGuideOpen(true)} />}

        {/* MAIN LAYOUT SPLIT: Left Workspace | Right Context panels */}
        <div className="dm-workspace-frame flex flex-1 flex-col overflow-hidden bg-[var(--app-bg)]">
          <GoogleAuthBanner />
          <MailboxSyncBanner />
          <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* The assistant (⌘J) floats over the reading area; it is no longer a column. */}
          {store.aiPanelOpen && <AICopilotPanel floatingOnly />}

          <div className="dm-workspace relative flex flex-col flex-1 overflow-hidden">
            {store.workspaceView === 'calendar' && (
              <div className="absolute inset-0 z-30">
                <CalendarWorkspace />
              </div>
            )}

            <div className="flex flex-1 overflow-hidden">
              {store.settingsOpen ? (
                <SettingsPanel />
              ) : store.accounts.length === 0 ? (
                <ConnectGmailPanel />
              ) : (
                <>
                  {/* MAILBOX LIST */}
                  <div
                    ref={listColumnRef}
                    className="dm-thread-list relative flex h-full shrink-0 flex-col overflow-hidden border-r border-[var(--border)]"
                    data-list-width={hasOpenThread ? 'reading' : 'home'}
                    style={{
                      width: listWidth,
                      maxWidth: showReadingArea ? 'calc(100% - 420px)' : undefined,
                      display: readerReplacesList ? 'none' : 'flex',
                    }}
                  >
                    {showReadingArea && !readerReplacesList && (
                      <ListResizeHandle mode={listWidthMode} listRef={listColumnRef} onPreview={setListWidthPreview} />
                    )}
                    <MailboxListHeader onOpenCommandPalette={() => setCommandPaletteOpen(true)} />
                    {mailVisible && !readerReplacesList && <AttachmentShelf />}
                    <MailboxList
                      key={mailboxListScopeKey(store.activeAccount?.id, store.mailboxView)}
                      onThreadContextMenu={(event, thread) => setContextMenu({ x: event.clientX, y: event.clientY, thread })}
                    />

                    {store.mailboxView !== 'drafts' && store.selectedThreadIds.size > 0 && <BatchActions />}
                  </div>

                  {/* READING AREA */}
                  {showReadingArea && (store.openedThread ? (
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
                    <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-secondary)] bg-[var(--panel-bg)]">
                      <Mail className="w-12 h-12 mb-3 opacity-25" />
                      <p className="font-medium text-[calc(13px*var(--font-scale))]">No thread selected</p>
                      <p className="text-[calc(11px*var(--font-scale))] opacity-75 mt-1">Press Enter or O on any row to open the reader.</p>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* 4. UNDO SEND TRANSITIONAL BANNER */}
      {store.pendingSend && (
        <div className="dm-overlay absolute bottom-8 left-1/2 -translate-x-1/2 panel-surface bg-[var(--panel-bg)] border border-[var(--warning)]/40 rounded-xl shadow-2xl px-4 py-2.5 flex items-center gap-3.5 z-50 select-none fade-in-up">
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-[var(--warning)]/15 text-[var(--warning-solid)]">
            <Inbox className="w-3.5 h-3.5" />
          </span>
          <div className="flex flex-col leading-tight">
            <span className="text-[calc(12px*var(--font-scale))] font-medium text-[var(--text-primary)]">
              Sending in {store.pendingSendSeconds}s…
            </span>
            <span className="text-[calc(11px*var(--font-scale))] text-[var(--text-tertiary)]">Undo window active</span>
          </div>
          <button
            onClick={() => void store.cancelPendingSend()}
            className="px-3 py-1.5 text-[calc(11px*var(--font-scale))] bg-[var(--warning-fill)] text-[var(--on-accent)] rounded-lg cursor-pointer font-semibold hover:opacity-90 transition-opacity"
          >
            Cancel Send
          </button>
        </div>
      )}

      {/* 5. COMMAND PALETTE OVERLAY */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onSearchFocus={focusSearch}
        onOpenShortcutGuide={() => setShortcutGuideOpen(true)}
        extraCommands={[
          { id: 'open-accounts', group: 'settings', title: 'Switch account or theme', action: () => setHarborPanel('accounts') },
          ...(mailVisible ? [
            { id: 'open-activity', group: 'navigation', title: 'Activity and permissions', action: () => setHarborPanel('activity') },
            { id: 'toggle-sidebar', group: 'navigation', title: collapsed ? 'Show sidebar' : 'Collapse sidebar', action: () => setCollapsed(!collapsed) },
          ] : []),
          ...(mailVisible && !readerReplacesList && store.mailboxView !== 'drafts' ? [{
            id: 'toggle-files', group: 'navigation', title: 'Toggle recent attachments', keywords: ['files'],
            action: () => {
              const toggle = document.querySelector<HTMLButtonElement>('.dm-files-toggle');
              if (!toggle || toggle.disabled) emitToast({ type: 'info', message: toggle?.title || 'Files unavailable' });
              else toggle.click();
            },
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

      {reminderTargetThread && (
        <SnoozeMenu
          floating
          targetSubject={reminderTargetThread.subject}
          onPick={(date) => store.snoozeThread(reminderTargetThread, date)}
          onClose={() => setReminderTargetThread(null)}
        />
      )}

      {moveToSectionThread && (
        <MoveToSectionPopover
          thread={moveToSectionThread}
          hasModel={store.hasModel}
          currentSection={store.sectionOfThread(moveToSectionThread)}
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
          busy={store.unsubscribeReviewBusy}
          onConfirm={(options) => void store.confirmUnsubscribeReview(options)}
          onCancel={store.cancelUnsubscribeReview}
        />
      )}

      {contextMenu && <ConversationMenu target={contextMenu} close={() => setContextMenu(null)} move={setMoveToSectionThread} />}
      {harborPanel && <HarborDialog panel={harborPanel} onClose={() => setHarborPanel(null)} />}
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
