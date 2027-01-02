import { useMemo, useRef } from 'react';
import { buildSearchPeople, type SearchPerson } from '../../../../../shared/searchPeople';
import { useAppStore } from '../../../stores/AppStore';

/** Built when first needed and kept while the field is in use. */
export function useSearchPeople(active: boolean): SearchPerson[] {
  const { threads, contacts, accounts, activeAccount } = useAppStore();
  const latest = useRef({ threads, contacts, accounts });
  latest.current = { threads, contacts, accounts };
  const loaded = threads.length > 0;
  return useMemo(() => {
    if (!active) return [];
    const { threads: list, contacts: cards, accounts: own } = latest.current;
    return buildSearchPeople(list, cards, own.map(account => account.email));
    // Rebuilt per use, not on every mail update.
  }, [active, loaded, contacts.length, activeAccount?.id]);
}

export function personName(people: readonly SearchPerson[], email: string | undefined): string | null {
  if (!email?.includes('@')) return null;
  const person = people.find(item => item.email === email);
  return person && person.name !== person.email ? person.name : null;
}
