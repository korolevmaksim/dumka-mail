import type { useAppStore } from '../../../stores/AppStore';
import { closeSideTab, openShellPage, requestShell } from '../../../lib/shellState';
import type { RankedCommand } from '../../../../../shared/commandPalette';
import { threadRowSender } from '../../../../../shared/threadCounterparty';
import type { MailThread } from '../../../../../shared/types';
import type { PaletteCommandWithAction } from './paletteCommands';

type Store = ReturnType<typeof useAppStore>;

const SCAN_LIMIT = 5000;
const MAX_HITS = 4;
/** Below this a command only matched loosely (letters in order). */
const STRONG_SCORE = 30;

/** Loaded conversations whose subject or sender contains every typed word. */
export function findPaletteThreads(threads: readonly MailThread[], query: string, limit = MAX_HITS): MailThread[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (query.trim().length < 2 || words.length === 0) return [];
  const hits: MailThread[] = [];
  const end = Math.min(threads.length, SCAN_LIMIT);
  for (let i = 0; i < end && hits.length < limit; i++) {
    const thread = threads[i];
    if (thread.labelIds?.includes('TRASH') || thread.labelIds?.includes('SPAM')) continue;
    const text = `${thread.subject} ${(thread.senderNames || []).join(' ')} ${thread.senderEmail || ''}`.toLowerCase();
    if (words.every(word => text.includes(word))) hits.push(thread);
  }
  return hits;
}

/**
 * Commands for what was typed: matching conversations, a search of all mail
 * and a question to Ask Dumka. Strong command matches stay first.
 */
export function withPaletteSearch(store: Store, query: string, ranked: RankedCommand<PaletteCommandWithAction>[]): RankedCommand<PaletteCommandWithAction>[] {
  const text = query.trim();
  if (text.length < 2 || !store.accounts?.length) return ranked;
  const showMail = () => {
    if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
    requestShell({ type: 'closeReadingOverlay' });
    openShellPage(null);
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
    store.setWorkspaceView('mail');
  };
  const extra = (command: PaletteCommandWithAction): RankedCommand<PaletteCommandWithAction> => ({ ...command, score: 0 });

  const hits = findPaletteThreads(store.threads ?? [], text).map(thread => extra({
    id: `conversation-${thread.accountId}-${thread.id}`, group: 'conversations',
    title: thread.subject.trim() || '(no subject)', subtitle: threadRowSender(thread, store.accounts.find(account => account.email === thread.accountId)),
    action: () => {
      showMail();
      void (store.workspaceView === 'calendar' ? store.openThreadFromCalendar(thread) : store.openThread(thread));
    },
  }));
  const fallbacks = [
    extra({
      id: 'search-for', group: 'search', title: `Search mail for “${text}”`,
      action: () => {
        showMail();
        if (store.mailboxView === 'drafts') store.setMailboxView('inbox');
        store.setSearchQuery(text);
      },
    }),
    extra({
      id: 'ask-about', group: 'search', title: `Ask Dumka: “${text}”`,
      action: () => {
        store.setSettingsOpen(false);
        if (!requestShell({ type: 'ask', scope: 'mailbox', text })) { closeSideTab(); store.setAiPanelOpen(true); }
      },
    }),
  ];
  const strong = ranked.filter(command => command.score >= STRONG_SCORE);
  const loose = ranked.filter(command => command.score < STRONG_SCORE);
  // Loose guesses only help when nothing matched properly.
  return strong.length || hits.length ? [...strong, ...hits, ...fallbacks] : [...fallbacks, ...loose.slice(0, 5)];
}
