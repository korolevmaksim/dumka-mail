import type { MailboxView } from '../../../../shared/types';
import type { useAppStore } from '../../stores/AppStore';
import { closeSideTab, openShellPage, requestShell, type ContactRef, type ShellPage } from '../../lib/shellState';

type Store = ReturnType<typeof useAppStore>;

function leaveMail(store: Store) {
  if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
  requestShell({ type: 'closeReadingOverlay' });
}

export function goToMailbox(store: Store, view: MailboxView) {
  leaveMail(store);
  openShellPage(null);
  store.setSettingsOpen(false);
  store.setWorkspaceView('mail');
  store.setSearchQuery('');
  store.setMailboxView(view);
}

/** Runs a search over all mail of the active account. */
export function goToSearch(store: Store, query: string) {
  leaveMail(store);
  openShellPage(null);
  store.setSettingsOpen(false);
  store.setWorkspaceView('mail');
  store.setMailboxView('inbox');
  store.setSearchQuery(query);
}

export function goToPage(store: Store, page: ShellPage, contact: ContactRef | null = null) {
  leaveMail(store);
  closeSideTab();
  store.setSettingsOpen(false);
  store.setWorkspaceView('mail');
  openShellPage(page, contact);
}

export function goToCalendar(store: Store) {
  leaveMail(store);
  closeSideTab();
  openShellPage(null);
  store.setSettingsOpen(false);
  store.setWorkspaceView('calendar');
}

export function goToMail(store: Store) {
  openShellPage(null);
  store.setSettingsOpen(false);
  store.setWorkspaceView('mail');
}
