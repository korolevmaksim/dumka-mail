import { keymapShortcut } from './appKeymap';
import type { MailboxView, ShortcutSettings } from './types';

export interface MailboxEmptyCopy {
  title: string;
  body: string;
  action: 'none' | 'clearSearch' | 'retryLoad' | 'clearFilter';
  /** True while the first sync of an account in scope is still running. */
  busy?: boolean;
}

export const FETCHING_INBOX_EMPTY_COPY: MailboxEmptyCopy = {
  title: 'Fetching inbox…',
  body: 'Your newest conversations appear here as they arrive from Gmail.',
  action: 'none',
  busy: true,
};

/** The local cache did not answer: say so instead of claiming an empty mailbox. */
export const MAILBOX_LOAD_FAILED_COPY: MailboxEmptyCopy = {
  title: 'Could not load this mailbox',
  body: 'The mail stored on this computer did not open. Nothing changed in Gmail.',
  action: 'retryLoad',
};

export const FILTERED_EMPTY_COPY: MailboxEmptyCopy = {
  title: 'Nothing matches this filter',
  body: 'Other conversations are hidden by the filter you chose.',
  action: 'clearFilter',
};

const MAILBOX_EMPTY: Record<MailboxView, { title: string; body: string }> = {
  inbox: {
    title: 'Inbox is clear',
    body: 'New conversations appear here as they arrive.',
  },
  later: {
    title: 'Nothing snoozed',
    body: 'Snoozed conversations wait here and come back to your inbox on time.',
  },
  waiting: {
    title: 'Nobody owes you a reply',
    body: 'Mail where you asked for something or set a reminder shows up here.',
  },
  drafts: {
    title: 'No drafts',
    body: 'Messages you start writing are kept here.',
  },
  sent: {
    title: 'No sent conversations',
    body: 'Recent sent mail appears here after sync.',
  },
  allMail: {
    title: 'No mail yet',
    body: 'Every conversation outside Trash and Spam appears here after sync.',
  },
  trash: {
    title: 'Trash is empty',
    body: 'Conversations you move to Trash appear here.',
  },
  spam: {
    title: 'No spam',
    body: 'Mail reported as spam appears here.',
  },
  muted: {
    title: 'No muted conversations',
    body: 'Mute a noisy conversation to stop hearing about it.',
  },
};

export function mailboxEmptyCopy(
  mailboxId: MailboxView,
  searchQuery: string,
  settings?: ShortcutSettings,
  options: { fetchingInbox?: boolean; loadFailed?: boolean; filtered?: boolean; label?: string } = {},
): MailboxEmptyCopy {
  if (options.loadFailed) return { ...MAILBOX_LOAD_FAILED_COPY };
  // Never claim an empty ("Inbox is clear") mailbox before the first sync.
  if (options.fetchingInbox && !searchQuery.trim()) {
    return { ...FETCHING_INBOX_EMPTY_COPY };
  }
  if (options.filtered) return { ...FILTERED_EMPTY_COPY };
  if (options.label) return { title: 'No conversations with this label', body: `Conversations labelled “${options.label}” appear here.`, action: 'none' };
  if (searchQuery.trim()) {
    return {
      title: 'No matches',
      body: `Nothing matches “${searchQuery.trim()}”.`,
      action: 'clearSearch',
    };
  }
  const copy = MAILBOX_EMPTY[mailboxId];
  if (mailboxId !== 'inbox') {
    return { title: copy.title, body: copy.body, action: 'none' };
  }
  const composeKeys = settings ? keymapShortcut('compose', settings) : undefined;
  return {
    title: copy.title,
    body: composeKeys
      ? `New conversations appear here as they arrive. Press ${composeKeys} to compose.`
      : copy.body,
    action: 'none',
  };
}
