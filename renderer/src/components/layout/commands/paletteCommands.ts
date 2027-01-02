import { UNIFIED_ACCOUNT, type useAppStore } from '../../../stores/AppStore';
import { composeOrConnectAccount } from '../../../lib/composeOrConnect';
import { activeReplyDock } from '../../../lib/replyDockBridge';
import { activeSectionJump, type SectionJumpHandle } from '../../../lib/sectionJumpBridge';
import { requestSettingsTab } from '../../../lib/settingsNavigation';
import { closeSideTab, getShellState, openShellPage, requestShell, showContact, showSchedule } from '../../../lib/shellState';
import { emitToast } from '../../../lib/toastBus';
import { canBrowseFiles, openFileBrowser } from '../../files/fileBrowserBridge';
import { shortKey, type AppKeyBindingId } from '../../../../../shared/appKeymap';
import type { PaletteCommand } from '../../../../../shared/commandPalette';
import { INBOX_GROUP_KEY, INBOX_GROUP_LABELS, INBOX_GROUPS } from '../../../../../shared/inboxGroups';
import { threadNeedsInviteAnswer } from '../../../../../shared/inviteRsvp';
import { MAILBOX_VIEW_LABELS, MAILBOX_VIEW_ORDER, nextMailboxView } from '../../../../../shared/mailboxNavigation';
import type { SettingsTabId } from '../../../../../shared/settingsNav';
import type { MailThread, MailboxView } from '../../../../../shared/types';

export type PaletteCommandWithAction = PaletteCommand & {
  action: () => void;
  /** Left out of the unfiltered list: it does not apply now, or is found by typing. */
  searchOnly?: boolean;
};

export interface PaletteHandlers {
  onOpenReminder: () => void;
  /** `V`: the "Move to group" popover for the open / focused conversation. */
  onOpenMoveToSection: () => void;
  /** `Y` / `N`: answer the open / focused invitation. */
  onAnswerInvite: (answer: 'accepted' | 'declined') => void;
  onOpenShortcutGuide?: () => void;
  onSearchFocus?: () => void;
}

type Store = ReturnType<typeof useAppStore>;

const MAILBOX_KEYWORDS: Partial<Record<MailboxView, string[]>> = {
  later: ['later', 'reminders', 'snoozed'],
  waiting: ['follow up', 'sent', 'no reply'],
  allMail: ['archive', 'everything'],
  trash: ['deleted'],
  spam: ['junk'],
  muted: ['ignored'],
};

/**
 * The conversation a mail command acts on, or null when none is on screen. A
 * collapsed group stands for several conversations and its first one is
 * hidden; behind Settings, the calendar, another page or a file preview the
 * whole list or the reader is.
 */
export function paletteTarget(store: Pick<Store, 'workspaceView' | 'settingsOpen' | 'openedThread' | 'focusedCollapsedGroup' | 'listNavigationThreads' | 'focusedThreadId'>): MailThread | null {
  if (store.workspaceView === 'calendar' || store.settingsOpen) return null;
  const shell = getShellState();
  if (shell.page || shell.readingOverlay) return null;
  if (store.openedThread) return store.openedThread;
  if (store.focusedCollapsedGroup) return null;
  return store.listNavigationThreads.find(thread => thread.id === store.focusedThreadId) ?? null;
}

function command(group: string, id: string, title: string, keywords: string[], action: () => void, shortcut?: string): PaletteCommandWithAction {
  return { id, group, title, keywords, action, shortcut };
}

/** Built on every render of the palette, so the actions see the current store. */
export function buildPaletteCommands(store: Store, handlers: PaletteHandlers): PaletteCommandWithAction[] {
  const key = (id: AppKeyBindingId) => shortKey(id, store.settings.shortcuts);
  const target = paletteTarget(store);
  const shell = getShellState();
  const mailVisible = store.workspaceView === 'mail' && !store.settingsOpen && !shell.page && !shell.readingOverlay;

  const onThread = (group: string, id: string, title: string, keywords: string[], run: (thread: MailThread) => void, shortcut?: string): PaletteCommandWithAction => ({
    ...command(group, id, title, keywords, () => {
      if (target) run(target);
      else emitToast({ type: 'info', message: 'Open or focus a conversation first.' });
    }, shortcut),
    searchOnly: !target,
  });
  const onOpen = (group: string, id: string, title: string, keywords: string[], run: () => void, shortcut?: string): PaletteCommandWithAction => ({
    ...command(group, id, title, keywords, () => {
      if (target && store.openedThread) run();
      else emitToast({ type: 'info', message: 'Open a conversation first.' });
    }, shortcut),
    searchOnly: !target || !store.openedThread,
  });
  const unless = (applies: boolean, item: PaletteCommandWithAction): PaletteCommandWithAction => (applies ? item : { ...item, searchOnly: true });
  const invite = Boolean(target?.signals && threadNeedsInviteAnswer(target));
  // A reply open in the reader moves to its own window instead of leaving the screen.
  const keepDraftVisible = () => {
    if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
  };
  const showMail = () => {
    openShellPage(null);
    requestShell({ type: 'closeReadingOverlay' });
    store.setWorkspaceView('mail');
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
  };
  const showSettings = (tab?: SettingsTabId) => () => {
    if (tab) requestSettingsTab(tab);
    store.setCleanupOpen(false);
    store.setSettingsOpen(true);
  };
  const jump = (move: (handle: SectionJumpHandle) => boolean, missing = 'Groups are shown in the inbox when it is ordered by priority.') => () => {
    const handle = mailVisible && store.sectioned ? activeSectionJump() : null;
    if (!handle || !move(handle)) emitToast({ type: 'info', message: missing });
  };
  const inList = (run: () => void) => () => {
    if (!mailVisible) { emitToast({ type: 'info', message: 'Group actions work in the inbox.' }); return; }
    run();
  };
  const latest = () => store.openedThreadMessages.at(-1);
  const newest = store.settings.appearance?.inboxOrder === 'newest';
  const unified = store.activeAccount?.id === 'unified';

  return [
    onThread('mail', 'mark-done', 'Archive', ['archive', 'done', 'mark done'], thread => void store.executeMailAction('markDone', thread.id), key('markDone')),
    onOpen('mail', 'reply', 'Reply', ['answer', 'respond'], () => {
      if (activeReplyDock()?.reply()) return;
      const message = latest();
      if (message) store.startReply(message);
    }, key('reply')),
    onThread('mail', 'set-reminder', 'Snooze…', ['snooze', 'later', 'remind', 'reminder', 'set reminder'], () => handlers.onOpenReminder(), key('remind')),
    onOpen('mail', 'reply-all', 'Reply all', ['answer', 'respond', 'everyone'], () => {
      const message = latest();
      if (message) store.startReply(message, true);
    }, key('replyAll')),
    onOpen('mail', 'forward', 'Forward', ['send on', 'share'], () => {
      const message = latest();
      if (message) store.startForward(message);
    }, key('forward')),
    onThread('mail', 'move-to-section', 'Move to another group…', ['group', 'section', 'move', 'correct', 'sort', ...Object.values(INBOX_GROUP_LABELS)], () => handlers.onOpenMoveToSection(), key('moveToSection')),
    unless(Boolean(target?.isUnread), onThread('mail', 'mark-read', 'Mark as read', ['read'], thread => void store.executeMailAction('markRead', thread.id), key('markRead'))),
    unless(!target?.isUnread, onThread('mail', 'mark-unread', 'Mark as unread', ['unread'], thread => void store.executeMailAction('markUnread', thread.id), key('toggleRead'))),
    onThread('mail', 'ignore-thread', 'Mute', ['mute', 'ignore', 'ignore thread', 'silence'], thread => void store.muteThread(thread.id), key('muteThread')),
    onThread('mail', 'move-trash', 'Move to Trash', ['delete', 'remove'], thread => void store.executeMailAction('moveToTrash', thread.id), key('moveToTrash')),
    onThread('mail', 'move-spam', 'Report spam', ['spam', 'junk', 'move to spam'], thread => void store.executeMailAction('reportSpam', thread.id), key('reportSpam')),
    unless(invite, onThread('mail', 'accept-invitation', 'Accept invitation', ['yes', 'rsvp', 'calendar', 'meeting', 'event'], () => handlers.onAnswerInvite('accepted'), key('acceptInvite'))),
    unless(invite, onThread('mail', 'decline-invitation', 'Decline invitation', ['no', 'rsvp', 'calendar', 'meeting', 'event'], () => handlers.onAnswerInvite('declined'), key('declineInvite'))),
    onOpen('mail', 'show-contact', 'Show contact details', ['person', 'sender', 'profile', 'side panel'], () => showContact(null)),
    onThread('mail', 'create-calendar-event-from-thread', 'Create event from this conversation', ['calendar', 'meeting', 'schedule', 'thread'], thread => store.startCalendarEventFromThread(thread)),

    onOpen('ai', 'draft-reply', 'Draft with AI', ['draft a reply', 'write', 'answer', 'suggest', 'model'], () => { activeReplyDock()?.draft(); }, key('draftReply')),
    onOpen('ai', 'summarize-conversation', 'Summarize conversation', ['summary', 'tldr'], () => {
      if (!requestShell({ type: 'summarize' })) void store.runAIAction('summarize');
    }, key('summarize')),
    ...(store.settings.ai.translationEnabled ? [
      onOpen('ai', 'translate-message', 'Translate the latest message to English', ['translation', 'language'], () => void store.runAIAction('translate')),
    ] : []),
    command('ai', 'open-ai-assistant', 'Ask Dumka', ['ai', 'assistant', 'ask', 'chat', 'question'], () => {
      if (!requestShell({ type: 'ask' })) store.setAiPanelOpen(true);
    }, key('openAiAssistant')),

    command('compose', 'compose-message', 'Compose', ['new mail', 'new message', 'compose message', 'draft', 'write'], () => composeOrConnectAccount(store), key('compose')),

    ...(handlers.onSearchFocus ? [command('navigation', 'search-mail', 'Search mail and files', ['find', 'search'], () => {
      showMail();
      handlers.onSearchFocus?.();
    }, key('searchMailbox'))] : []),
    ...MAILBOX_VIEW_ORDER.map(view => command('navigation', `open-mailbox-${view}`, `Go to ${MAILBOX_VIEW_LABELS[view]}`,
      ['open', ...(MAILBOX_KEYWORDS[view] ?? [])], () => {
        keepDraftVisible();
        showMail();
        store.setSearchQuery('');
        store.setMailboxView(view);
      })),
    command('navigation', 'open-calendar', 'Go to Calendar', ['calendar', 'open calendar', 'schedule', 'agenda', 'events'], () => {
      requestShell({ type: 'closeReadingOverlay' });
      closeSideTab();
      openShellPage(null);
      store.setWorkspaceView('calendar');
      store.setSettingsOpen(false);
      store.setCleanupOpen(false);
    }, key('openCalendar')),
    ...(canBrowseFiles() ? [command('navigation', 'browse-files', 'Browse files', ['attachments', 'documents', 'all files'], () => { openFileBrowser(); })] : []),
    ...(store.accounts?.length ? [command('navigation', 'show-schedule', 'Show schedule', ['agenda', 'today', 'calendar', 'side panel'], () => {
      if (store.workspaceView === 'calendar') showMail();
      showSchedule();
    })] : []),
    command('navigation', 'toggle-unified-inbox', unified ? 'Show one account' : 'Show all accounts', ['unified', 'unified inbox', 'all accounts', 'toggle'], () => {
      keepDraftVisible();
      showMail();
      store.setActiveAccount(unified ? (store.accounts[0] || null) : UNIFIED_ACCOUNT);
    }, key('toggleUnifiedInbox')),
    command('navigation', 'switch-mailbox', 'Next mailbox', ['switch mailbox', 'inbox', 'sent', 'trash', 'spam'], () => {
      keepDraftVisible();
      showMail();
      store.setMailboxView(nextMailboxView(store.mailboxView));
    }, key('switchMailbox')?.split('/')[0]),

    command('inbox', 'archive-clear-section', `Archive ${INBOX_GROUP_LABELS.lowPriority} mail`, ['clear', 'archive', 'group', 'batch', 'newsletters', 'promotions'],
      inList(() => void store.runClearGroupAction()), key('archiveClearSection')),
    command('inbox', 'remind-later-section', 'Snooze everything that can wait', ['later', 'remind', 'snooze', 'group', 'section', INBOX_GROUP_LABELS.updates],
      inList(() => void store.remindLaterGroup()), key('remindLaterSection')),
    command('inbox', 'undo-last-action', 'Undo', ['undo', 'undo last action'], () => { if (!mailVisible) showMail(); void store.undoLastAction(); }, key('undo')),
    command('inbox', 'toggle-inbox-order', newest ? 'Order inbox by priority' : 'Order inbox newest first', ['sort', 'order', 'groups', 'priority', 'newest', 'chronological'], () => {
      void store.updateSettings(next => { next.appearance.inboxOrder = newest ? 'priority' : 'newest'; });
    }),
    command('inbox', 'next-section', 'Next group', ['section', 'jump', 'group'], jump(handle => handle.jumpBy(1)), key('nextSection')),
    command('inbox', 'previous-section', 'Previous group', ['section', 'jump', 'group'], jump(handle => handle.jumpBy(-1)), key('prevSection')),
    ...INBOX_GROUPS.map(group => unless(false, command('inbox', `jump-${group}`, `Jump to ${INBOX_GROUP_LABELS[group]}`, ['group', 'section', 'go to'],
      jump(handle => handle.jumpTo(INBOX_GROUP_KEY[group]), `${INBOX_GROUP_LABELS[group]} is not shown in this list.`)))),

    command('sync', 'sync-mail', 'Check for new mail', ['sync', 'refresh', 'update', 'gmail'], () => void store.triggerSyncManual()),
    command('sync', 'cache-visible-bodies', 'Download the messages on screen', ['body', 'cache', 'cache visible bodies', 'offline'], () => store.triggerVisibleBodyRepair()),
    command('sync', 'resume-older-mail-indexing', 'Keep loading older mail', ['backfill', 'index', 'older mail', 'resume'], () => store.triggerBackfillManual()),

    command('settings', 'open-settings', 'Settings', ['open settings', 'preferences', 'options'], showSettings(), key('settings')),
    command('settings', 'open-ai-settings', 'AI settings', ['provider', 'key', 'privacy', 'model', 'permissions'], showSettings('ai')),
    command('settings', 'open-rules', 'Rules', ['sender rules', 'automation', 'filters'], showSettings('rules')),
    command('settings', 'open-labels', 'Manage labels', ['labels', 'gmail labels', 'tags'], showSettings('labels')),
    command('settings', 'open-contacts', 'Manage contacts', ['contacts', 'people', 'address book', 'groups'], showSettings('contacts')),
    ...(handlers.onOpenShortcutGuide ? [command('settings', 'keyboard-shortcuts', 'Keyboard shortcuts', ['keys', 'keymap', 'help'], handlers.onOpenShortcutGuide, key('shortcutGuide'))] : []),
    command('settings', 'toggle-theme', 'Change theme', ['theme', 'toggle theme', 'dark', 'light', 'dark mode'], () => {
      store.setTheme(store.theme === 'system' ? 'light' : store.theme === 'light' ? 'dark' : 'system');
    }, key('toggleTheme')),
  ];
}
