import { useMemo } from 'react';
import { getSenderSections } from '../../../../shared/accountSettings';
import type { Account, AppSettings, ContactCard, MailThread } from '../../../../shared/types';
import { indexCorrespondents, type CorrespondentIndex } from '../../lib/people';
import { useAppStore } from '../../stores/AppStore';

// One index for every card on screen: the archive can be large.
let cached: { threads: MailThread[]; accounts: Account[]; overrides: AppSettings['accountOverrides']; index: CorrespondentIndex } | null = null;

function sharedIndex(threads: MailThread[], accounts: Account[], settings: AppSettings): CorrespondentIndex {
  if (cached && cached.threads === threads && cached.accounts === accounts && cached.overrides === settings.accountOverrides) return cached.index;
  const sections = new Map<string, ReturnType<typeof getSenderSections>>();
  const sectionsFor = (accountId: string) => {
    let found = sections.get(accountId);
    if (!found) { found = getSenderSections(settings, accountId); sections.set(accountId, found); }
    return found;
  };
  const index = indexCorrespondents(threads, { accounts, sectionsFor });
  cached = { threads, accounts, overrides: settings.accountOverrides, index };
  return index;
}

export function useCorrespondents(): CorrespondentIndex {
  const { threads, accounts, settings } = useAppStore();
  return useMemo(() => sharedIndex(threads, accounts, settings), [threads, accounts, settings.accountOverrides]);
}

/** The account whose contacts the store holds. */
export function contactsAccount(store: { activeAccount: Account | null; accounts: Account[] }): string {
  return store.activeAccount && store.activeAccount.id !== 'unified' ? store.activeAccount.email : store.accounts[0]?.email || '';
}

export function contactsOf(contacts: ContactCard[], accountId: string): ContactCard[] {
  return contacts.filter(contact => contact.accountId.toLowerCase() === accountId.toLowerCase());
}
