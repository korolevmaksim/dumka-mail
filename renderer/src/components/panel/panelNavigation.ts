import type { CalendarEvent, MailThread } from '../../../../shared/types';
import type { SettingsTabId } from '../../../../shared/settingsNav';
import { COMPACT_SIDEBAR_QUERY } from '../../hooks/useMediaQuery';
import { requestMessageJump } from '../../lib/messageJump';
import { requestSettingsAccount, requestSettingsTab } from '../../lib/settingsNavigation';
import { closeSideTab, requestShell } from '../../lib/shellState';
import type { useAppStore } from '../../stores/AppStore';
import { goToCalendar, goToMail } from '../shell/navigation';

export type Store = ReturnType<typeof useAppStore>;

/** Below this width the panel covers the workspace instead of taking a column. */
export const PANEL_OVERLAY_QUERY = COMPACT_SIDEBAR_QUERY;

export function panelOverlays(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PANEL_OVERLAY_QUERY).matches;
}

/** A panel that covers what was just opened gets out of the way. */
export function uncoverWorkspace(store: Store): void {
  if (!panelOverlays()) return;
  closeSideTab();
  store.setAiPanelOpen(false);
}

export function closeSidePanel(store: Store): void {
  closeSideTab();
  store.setAiPanelOpen(false);
}

/** Shows a conversation in mail, wherever it was opened from. */
export async function revealThread(store: Store, thread: MailThread, messageId?: string | null): Promise<void> {
  const same = store.openedThread?.id === thread.id && store.openedThread.accountId === thread.accountId;
  if (messageId) requestMessageJump({ accountId: thread.accountId, threadId: thread.id, messageId });
  // A reply open in another conversation stays on screen.
  if (!same && store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
  requestShell({ type: 'closeReadingOverlay' });
  store.setCleanupOpen(false);
  uncoverWorkspace(store);
  const fromCalendar = store.workspaceView === 'calendar';
  goToMail(store);
  if (fromCalendar) await store.openThreadFromCalendar(thread);
  else if (!same) await store.openThread(thread);
}

export function revealEvent(store: Store, event: CalendarEvent): void {
  goToCalendar(store);
  uncoverWorkspace(store);
  store.openCalendarEvent(event);
}

export function openSettings(store: Store, target: { accountId: string } | { tab: SettingsTabId }): void {
  if ('accountId' in target) requestSettingsAccount(target.accountId);
  else requestSettingsTab(target.tab);
  store.setCleanupOpen(false);
  store.setSettingsOpen(true);
}
