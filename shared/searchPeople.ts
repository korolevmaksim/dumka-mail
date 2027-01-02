// People suggested while a search is typed. Built from what is already loaded.
import { hasAutomatedLocalPart, isAutomatedThread } from './decision';
import { parseSearchQuery } from './search';
import { updateSearchFilters } from './searchFilters';
import type { ContactCard, MailThread } from './types';

export interface SearchPerson {
  email: string;
  name: string;
  weight: number;
  words: string[];
}

const THREAD_SCAN_LIMIT = 4000;
const CONTACT_LIMIT = 2000;

const clean = (value: string | null | undefined) => (value || '').trim();

function wordsOf(name: string, email: string): string[] {
  const [local = '', domain = ''] = email.split('@');
  return [name.toLowerCase(), email, ...`${name} ${local} ${domain}`.toLowerCase().split(/[\s.,_\-+'"()<>]+/)].filter(Boolean);
}

export function buildSearchPeople(
  threads: readonly MailThread[],
  contacts: readonly Pick<ContactCard, 'email' | 'displayName'>[],
  ownAddresses: readonly string[],
): SearchPerson[] {
  const own = new Set(ownAddresses.map(address => clean(address).toLowerCase()));
  const people = new Map<string, { name: string; weight: number }>();
  const add = (rawEmail: string, rawName: string, weight: number) => {
    const email = clean(rawEmail).toLowerCase();
    if (!email.includes('@') || own.has(email)) return;
    const name = clean(rawName).replace(/^["']|["']$/g, '');
    const named = name.toLowerCase() === email ? '' : name;
    const known = people.get(email);
    if (known) { known.weight += weight; if (!known.name) known.name = named; }
    else people.set(email, { name: named, weight });
  };

  for (const contact of contacts.slice(0, CONTACT_LIMIT)) add(contact.email, contact.displayName, 3);
  const end = Math.min(threads.length, THREAD_SCAN_LIMIT);
  for (let i = 0; i < end; i++) {
    const thread = threads[i];
    if (thread.labelIds.includes('SPAM')) continue;
    const sent = thread.labelIds.includes('SENT');
    // `senderEmail` is the latest sender; it can be paired with a name only when there is one sender.
    const name = thread.senderNames.length === 1 ? thread.senderNames[0] : '';
    add(thread.senderEmail, name, isAutomatedThread(thread) ? 0.2 : sent ? 3 : 1);
    if (sent) for (const person of (thread.to || []).slice(0, 5)) add(person.email, person.name, 2);
  }

  return Array.from(people, ([email, { name, weight }]) => ({
    email, name: name || email, weight: hasAutomatedLocalPart(email) ? weight / 5 : weight, words: wordsOf(name, email),
  })).sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
}

/** People whose name or address starts a word with `text`. */
export function matchSearchPeople(people: readonly SearchPerson[], text: string, limit = 3): SearchPerson[] {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return [];
  const found: SearchPerson[] = [];
  for (const person of people) {
    if (person.words.some(word => word.startsWith(wanted))) {
      found.push(person);
      if (found.length === limit) break;
    }
  }
  return found;
}

export interface PeopleSuggestion { person: SearchPerson; query: string }

/** What the typed text could mean as a sender: plain words, or the start of `from:`. */
export function suggestSearchPeople(people: readonly SearchPerson[], input: string, limit = 3): PeopleSuggestion[] {
  const trailing = /(?:^|\s)(?:from|sender):"?([^\s"]+)$/i.exec(input);
  const parsed = parseSearchQuery(input);
  let text: string;
  let base = input;
  if (trailing) text = trailing[1];
  else if (!parsed.from && parsed.textTerms.length === 1) {
    text = parsed.textTerms[0];
    base = updateSearchFilters(input, { textTerms: [] });
  } else return [];
  if (text.length < 2 || text.length > 60) return [];
  return matchSearchPeople(people, text, limit)
    .filter(person => person.email !== parsed.from)
    .map(person => ({ person, query: updateSearchFilters(base, { from: person.email }) }));
}
