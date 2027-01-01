import { UNIFIED_ACCOUNT, type useAppStore } from '../../../stores/AppStore';
import { composeOrConnectAccount } from '../../../lib/composeOrConnect';
import { activeReplyDock } from '../../../lib/replyDockBridge';
import { activeSectionJump } from '../../../lib/sectionJumpBridge';
import { requestSettingsTab } from '../../../lib/settingsNavigation';
import { emitToast } from '../../../lib/toastBus';
import { keymapShortcut, type AppKeyBindingId } from '../../../../../shared/appKeymap';
import type { PaletteCommand } from '../../../../../shared/commandPalette';
import { MAILBOX_VIEW_LABELS, MAILBOX_VIEW_ORDER, nextMailboxView } from '../../../../../shared/mailboxNavigation';
import type { SettingsTabId } from '../../../../../shared/settingsNav';
import type { MailThread, MailboxView } from '../../../../../shared/types';

export type PaletteCommandWithAction = PaletteCommand & { action: () => void };

export interface PaletteHandlers {
  onOpenReminder: () => void;
  /** `V`: the "Move to section" popover for the open / focused thread. */
  onOpenMoveToSection: () => void;
  /** `Y` / `N`: answer the open / focused invitation. */
  onAnswerInvite: (answer: 'accepted' | 'declined') => void;
  onOpenShortcutGuide?: () => void;
  onSearchFocus?: () => void;
}

type Store = ReturnType<typeof useAppStore>;

const MAILBOX_KEYWORDS: Partial<Record<MailboxView, string[]>> = {
  later: ['reminders', 'snoozed'],
  waiting: ['follow up', 'sent', 'no reply'],
  allMail: ['archive', 'everything'],
  trash: ['deleted'],
  spam: ['junk'],
  muted: ['ignored'],
};

/**
 * The conversation a mail command acts on, or null when none is on screen. A
 * collapsed group stands for several conversations and its first one is
 * hidden; behind Settings or the calendar the whole list is.
 */
export function paletteTarget(store: Pick<Store, 'workspaceView' | 'settingsOpen' | 'openedThread' | 'focusedCollapsedGroup' | 'listNavigationThreads' | 'focusedThreadId'>): MailThread | null {
  if (store.workspaceView === 'calendar' || store.settingsOpen) return null;
  if (store.openedThread) return store.openedThread;
  if (store.focusedCollapsedGroup) return null;
  return store.listNavigationThreads.find(thread => thread.id === store.focusedThreadId) ?? null;
}

/** Built on every render of the palette, so the actions see the current store. */
export function buildPaletteCommands(store: Store, handlers: PaletteHandlers): PaletteCommandWithAction[] {
  const shortcut = (id: AppKeyBindingId) => keymapShortcut(id, store.settings.shortcuts);
  const target = paletteTarget(store);
  const needsConversation = (run: (thread: MailThread) => void) => () => {
    if (target) run(target);
    else emitToast({ type: 'info', message: 'Open or focus a conversation first.' });
  };
  const needsOpenConversation = (run: () => void) => () => {
    if (target && store.openedThread) run();
    else emitToast({ type: 'info', message: 'Open a conversation first.' });
  };
  // A reply open in the reader moves to its own window instead of leaving the screen.
  const keepDraftVisible = () => {
    if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
  };
  const showMail = () => {
    store.setWorkspaceView('mail');
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
  };
  const showSettings = (tab?: SettingsTabId) => () => {
    if (tab) requestSettingsTab(tab);
    store.setWorkspaceView('mail');
    store.setCleanupOpen(false);
    store.setSettingsOpen(true);
  };

  return [
    ...MAILBOX_VIEW_ORDER.map((view): PaletteCommandWithAction => ({
      id: `open-mailbox-${view}`,
      group: 'navigation',
      title: `Open ${MAILBOX_VIEW_LABELS[view]}`,
      keywords: MAILBOX_KEYWORDS[view],
      action: () => {
        keepDraftVisible();
        showMail();
        store.setSearchQuery('');
        store.setMailboxView(view);
      },
    })),
    {
      id: 'open-calendar',
      group: 'navigation',
      title: 'Open calendar',
      shortcut: shortcut('openCalendar'),
      keywords: ['calendar', 'schedule', 'agenda', 'events'],
      action: () => {
        store.setWorkspaceView('calendar');
        store.setSettingsOpen(false);
        store.setCleanupOpen(false);
      },
    },
    ...(handlers.onSearchFocus ? [{
      id: 'search-mail',
      group: 'navigation',
      title: 'Search mail',
      shortcut: shortcut('searchMailbox'),
      keywords: ['find', 'search'],
      action: () => {
        showMail();
        handlers.onSearchFocus?.();
      },
    }] : []),
    {
      id: 'toggle-unified-inbox',
      group: 'navigation',
      title: 'All accounts or one account',
      shortcut: shortcut('toggleUnifiedInbox'),
      keywords: ['unified', 'unified inbox', 'all accounts', 'toggle'],
      action: () => {
        keepDraftVisible();
        showMail();
        store.setActiveAccount(store.activeAccount?.id === 'unified' ? (store.accounts[0] || null) : UNIFIED_ACCOUNT);
      },
    },
    {
      id: 'switch-mailbox',
      group: 'navigation',
      title: 'Next mailbox',
      shortcut: shortcut('switchMailbox'),
      keywords: ['switch mailbox', 'inbox', 'sent', 'trash', 'spam'],
      action: () => {
        keepDraftVisible();
        showMail();
        store.setMailboxView(nextMailboxView(store.mailboxView));
      },
    },
    ...([['next-section', 'Next section', 'nextSection', 1], ['previous-section', 'Previous section', 'prevSection', -1]] as const)
      .map(([id, title, binding, delta]): PaletteCommandWithAction => ({
        id,
        group: 'navigation',
        title,
        shortcut: shortcut(binding),
        keywords: ['section', 'jump', 'group', 'people', 'reply', 'read', 'event', 'later', 'clear', 'unsubscribe'],
        action: () => {
          const jumped = store.workspaceView === 'mail' && !store.settingsOpen && store.sectioned
            ? activeSectionJump()?.jumpBy(delta)
            : false;
          if (!jumped) emitToast({ type: 'info', message: 'Sections are in the Inbox list.' });
        },
      })),
    {
      id: 'mark-done',
      group: 'mail',
      title: 'Archive',
      shortcut: shortcut('markDone'),
      keywords: ['archive', 'done', 'mark done'],
      action: needsConversation(thread => void store.executeMailAction('markDone', thread.id)),
    },
    {
      id: 'mark-read',
      group: 'mail',
      title: 'Mark as read',
      shortcut: shortcut('markRead'),
      keywords: ['read'],
      action: needsConversation(thread => void store.executeMailAction('markRead', thread.id)),
    },
    {
      id: 'mark-unread',
      group: 'mail',
      title: 'Mark as unread',
      keywords: ['unread'],
      action: needsConversation(thread => void store.executeMailAction('markUnread', thread.id)),
    },
    {
      id: 'move-trash',
      group: 'mail',
      title: 'Move to trash',
      shortcut: shortcut('moveToTrash'),
      keywords: ['delete', 'remove'],
      action: needsConversation(thread => void store.executeMailAction('moveToTrash', thread.id)),
    },
    {
      id: 'move-spam',
      group: 'mail',
      title: 'Move to spam',
      shortcut: shortcut('reportSpam'),
      keywords: ['spam', 'junk'],
      action: needsConversation(thread => void store.executeMailAction('reportSpam', thread.id)),
    },
    {
      id: 'ignore-thread',
      group: 'mail',
      title: 'Ignore',
      shortcut: shortcut('muteThread'),
      keywords: ['mute', 'ignore thread', 'ignore conversation'],
      action: needsConversation(thread => void store.muteThread(thread.id)),
    },
    {
      id: 'set-reminder',
      group: 'mail',
      title: 'Later…',
      shortcut: shortcut('remind'),
      keywords: ['later', 'remind', 'reminder', 'set reminder', 'snooze'],
      action: needsConversation(handlers.onOpenReminder),
    },
    {
      id: 'archive-clear-section',
      group: 'mail',
      title: 'Archive the Clear section',
      shortcut: shortcut('archiveClearSection'),
      keywords: ['clear', 'archive', 'group', 'batch', 'newsletters'],
      action: () => void store.runClearGroupAction(),
    },
    {
      id: 'remind-later-section',
      group: 'mail',
      title: 'Later for the whole Later section',
      shortcut: shortcut('remindLaterSection'),
      keywords: ['later', 'remind', 'snooze', 'group', 'section'],
      action: () => void store.remindLaterGroup(),
    },
    {
      id: 'move-to-section',
      group: 'mail',
      title: 'Move to another section',
      shortcut: shortcut('moveToSection'),
      keywords: ['section', 'move', 'correct', 'sort'],
      action: needsConversation(handlers.onOpenMoveToSection),
    },
    {
      id: 'accept-invitation',
      group: 'mail',
      title: 'Accept invitation',
      shortcut: shortcut('acceptInvite'),
      keywords: ['yes', 'rsvp', 'calendar', 'meeting', 'event'],
      action: needsConversation(() => handlers.onAnswerInvite('accepted')),
    },
    {
      id: 'decline-invitation',
      group: 'mail',
      title: 'Decline invitation',
      shortcut: shortcut('declineInvite'),
      keywords: ['no', 'rsvp', 'calendar', 'meeting', 'event'],
      action: needsConversation(() => handlers.onAnswerInvite('declined')),
    },
    {
      id: 'undo-last-action',
      group: 'mail',
      title: 'Undo',
      shortcut: shortcut('undo'),
      keywords: ['undo', 'undo last action'],
      action: () => store.undoLastAction(),
    },
    {
      id: 'compose-message',
      group: 'compose',
      title: 'Compose',
      shortcut: shortcut('compose'),
      keywords: ['new mail', 'new message', 'compose message', 'draft', 'write'],
      action: () => composeOrConnectAccount(store),
    },
    {
      id: 'reply',
      group: 'compose',
      title: 'Reply',
      shortcut: shortcut('reply'),
      keywords: ['answer', 'respond'],
      action: needsOpenConversation(() => {
        if (activeReplyDock()?.reply()) return;
        const latest = store.openedThreadMessages.at(-1);
        if (latest) store.startReply(latest);
      }),
    },
    {
      id: 'create-calendar-event-from-thread',
      group: 'compose',
      title: 'Create an event from this conversation',
      keywords: ['calendar', 'meeting', 'schedule', 'thread'],
      action: needsConversation(thread => store.startCalendarEventFromThread(thread)),
    },
    {
      id: 'open-ai-assistant',
      group: 'ai',
      title: 'Ask Dumka',
      shortcut: shortcut('openAiAssistant'),
      keywords: ['ai', 'assistant', 'ask', 'chat', 'question'],
      action: () => store.setAiPanelOpen(true),
    },
    {
      id: 'summarize-conversation',
      group: 'ai',
      title: 'Summarize conversation',
      shortcut: shortcut('summarize'),
      keywords: ['summary', 'tldr'],
      action: needsOpenConversation(() => void store.runAIAction('summarize')),
    },
    ...(store.settings.ai.translationEnabled ? [{
      id: 'translate-message',
      group: 'ai',
      title: 'Translate the latest message to English',
      keywords: ['translation', 'language'],
      action: needsOpenConversation(() => void store.runAIAction('translate')),
    }] : []),
    {
      id: 'draft-reply',
      group: 'ai',
      title: 'Draft a reply with the model',
      shortcut: shortcut('draftReply'),
      keywords: ['write', 'answer', 'suggest'],
      action: needsOpenConversation(() => { activeReplyDock()?.draft(); }),
    },
    {
      id: 'sync-mail',
      group: 'sync',
      title: 'Check for new mail',
      keywords: ['sync', 'refresh', 'update', 'gmail'],
      action: () => void store.triggerSyncManual(),
    },
    {
      id: 'cache-visible-bodies',
      group: 'sync',
      title: 'Download the messages on screen',
      keywords: ['body', 'cache', 'cache visible bodies', 'offline'],
      action: () => store.triggerVisibleBodyRepair(),
    },
    {
      id: 'resume-older-mail-indexing',
      group: 'sync',
      title: 'Keep loading older mail',
      keywords: ['backfill', 'index', 'older mail', 'resume'],
      action: () => store.triggerBackfillManual(),
    },
    {
      id: 'open-settings',
      group: 'settings',
      title: 'Open settings',
      shortcut: shortcut('settings'),
      keywords: ['preferences', 'options'],
      action: showSettings(),
    },
    {
      id: 'open-ai-settings',
      group: 'settings',
      title: 'AI model and permissions',
      keywords: ['provider', 'key', 'privacy', 'model'],
      action: showSettings('ai'),
    },
    {
      id: 'open-contacts',
      group: 'settings',
      title: 'Contacts',
      keywords: ['people', 'address book', 'groups'],
      action: showSettings('contacts'),
    },
    {
      id: 'open-labels',
      group: 'settings',
      title: 'Labels',
      keywords: ['gmail labels', 'tags'],
      action: showSettings('labels'),
    },
    ...(handlers.onOpenShortcutGuide ? [{
      id: 'keyboard-shortcuts',
      group: 'settings',
      title: 'Keyboard shortcuts',
      shortcut: shortcut('shortcutGuide'),
      keywords: ['keys', 'keymap', 'help'],
      action: handlers.onOpenShortcutGuide,
    }] : []),
    {
      id: 'toggle-theme',
      group: 'settings',
      title: 'Change theme',
      shortcut: shortcut('toggleTheme'),
      keywords: ['theme', 'toggle theme', 'dark', 'light'],
      action: () => {
        store.setTheme(store.theme === 'system' ? 'light' : store.theme === 'light' ? 'dark' : 'system');
      },
    },
  ];
}
