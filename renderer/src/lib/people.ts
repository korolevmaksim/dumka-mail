// The people of a mailbox: saved contacts together with the correspondents
// seen in the loaded mail. Pure, so the contact card and the People page agree.
import { contactSearchText } from '../../../shared/contacts';
import { hasAutomatedLocalPart, isAutomatedThread, isSecurityNotice } from '../../../shared/decision';
import { isThreadInMailbox, threadHasLabel } from '../../../shared/mailboxView';
import { findSenderSection } from '../../../shared/senderSections';
import { messageCounterparty } from '../../../shared/threadCounterparty';
import type { Account, ContactCard, MailMessage, MailThread, Recipient, SenderSection } from '../../../shared/types';
import type { ContactRef } from './shellState';

/** A message to more people than this says little about each of them. */
const MAX_RECIPIENTS = 10;
/** Role mailboxes the decision engine leaves alone but nobody looks for among people. */
const ROLE_ADDRESS = /^(?:support|help|helpdesk|team|contact|sales|service|feedback|marketing|admin|postmaster|mailer|notify|digest|security|accounts?|invoices?|receipt|order|shipping|events?|calendar|community|customerservice|customercare|care|press|jobs|careers|system|robot|bot|automated|donotreply|noreply)(?:[._+-].*)?@/i;

export function addressKey(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase();
}

const isAddress = (key: string) => /^[^\s@<>]+@[^\s@<>]+$/.test(key);

function cleanName(name: string | null | undefined, key: string): string {
  const clean = (name || '').replace(/^["'\s]+|["'\s]+$/g, '');
  return addressKey(clean) === key ? '' : clean;
}

export interface Correspondent {
  email: string;
  name: string;
  /** Newest first. */
  threads: MailThread[];
  /** Seen writing as a person, or written to by the account. */
  human: boolean;
  /** Seen sending automated mail. */
  automated: boolean;
}

export type CorrespondentIndex = Map<string, Correspondent>;

export interface PeopleContext {
  accounts: readonly Pick<Account, 'email' | 'displayName'>[];
  sectionsFor?: (accountId: string) => readonly SenderSection[];
}

function ownAddresses(accounts: PeopleContext['accounts']): Set<string> {
  return new Set(accounts.map(account => addressKey(account.email)));
}

function lastFromUser(thread: MailThread): boolean {
  return thread.signals?.fromUser === true || addressKey(thread.senderEmail) === addressKey(thread.accountId);
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Among several senders, the one name whose words spell the address ("Inès Moreau" for ines.moreau@). */
function nameSpelling(names: readonly string[], key: string): string {
  const local = key.split('@')[0].replace(/[^a-z]/g, '');
  const hits = names.filter(name => {
    const words = fold(name).split(/[^a-z]+/).filter(Boolean);
    if (words.length < 2) return false;
    const first = words[0];
    const last = words[words.length - 1];
    return local === first + last || local === last + first || local === first[0] + last || local === first + last[0];
  });
  return hits.length === 1 ? cleanName(hits[0], key) : '';
}

/** The name that goes with the last sender's address. `senderNames` is in order of first appearance. */
function lastSenderName(thread: MailThread, own: ReadonlySet<string>, ownNames: ReadonlySet<string>): string {
  const key = addressKey(thread.senderEmail);
  const known = [...(thread.to ?? []), ...(thread.cc ?? [])].find(person => addressKey(person.email) === key && cleanName(person.name, key));
  if (known) return cleanName(known.name, key);
  const others = (thread.senderNames ?? []).filter(name => !own.has(addressKey(name)) && !ownNames.has(addressKey(name)));
  return others.length === 1 ? cleanName(others[0], key) : nameSpelling(others, key);
}

function automatedMail(thread: MailThread, sender: string, context: PeopleContext): boolean {
  const section = findSenderSection(context.sectionsFor?.(thread.accountId) ?? [], sender);
  if (section?.section === 'people') return false;
  const view = { ...thread, senderEmail: sender, senderNames: thread.senderNames ?? [] };
  if (hasAutomatedLocalPart(sender)) return true;
  // An invitation is often auto-submitted although a person sent it.
  if (thread.signals?.hasCalendarInvite) return ROLE_ADDRESS.test(sender) || /calendar/i.test(sender);
  return isAutomatedThread(view) || (isSecurityNotice(view) && /security/i.test(sender));
}

/** Everyone in the loaded mail, by address. Trash and spam are left out. */
export function indexCorrespondents(threads: readonly MailThread[], context: PeopleContext): CorrespondentIndex {
  const own = ownAddresses(context.accounts);
  const ownNames = new Set(context.accounts.map(account => addressKey(account.displayName)).filter(Boolean));
  const index: CorrespondentIndex = new Map();
  const shared: Array<{ thread: MailThread; names: string[] }> = [];

  const add = (email: string, name: string, thread: MailThread, kind: 'human' | 'automated' | 'copied') => {
    const key = addressKey(email);
    if (!isAddress(key) || own.has(key) || key === addressKey(thread.accountId)) return;
    let entry = index.get(key);
    if (!entry) {
      entry = { email: email.trim(), name: '', threads: [], human: false, automated: false };
      index.set(key, entry);
    }
    if (!entry.name) entry.name = cleanName(name, key);
    if (entry.threads[entry.threads.length - 1] !== thread) entry.threads.push(thread);
    if (kind === 'human') entry.human = true;
    if (kind === 'automated') entry.automated = true;
  };

  for (const thread of threads) {
    if (!isThreadInMailbox(thread, 'allMail')) continue;
    const wrote = threadHasLabel(thread, 'SENT');
    const fromUser = lastFromUser(thread);
    const recipients: Recipient[] = [...(thread.to ?? []), ...(thread.cc ?? [])]
      .filter(person => !own.has(addressKey(person.email)) && addressKey(person.email) !== addressKey(thread.accountId));
    const sender = fromUser ? '' : addressKey(thread.senderEmail);
    const senderAutomated = Boolean(sender) && automatedMail(thread, sender, context);
    if (sender) add(thread.senderEmail, lastSenderName(thread, own, ownNames), thread, senderAutomated ? 'automated' : 'human');
    if (senderAutomated && !wrote) continue;
    if ((thread.senderNames?.length ?? 0) > 1) shared.push({ thread, names: thread.senderNames });
    if (recipients.length > MAX_RECIPIENTS) continue;
    for (const person of recipients) {
      const key = addressKey(person.email);
      if (key === sender) continue;
      if (!wrote) { add(person.email, person.name, thread, 'copied'); continue; }
      const machine = hasAutomatedLocalPart(key) || (fromUser && automatedMail(thread, key, context) && !thread.signals?.isAutoSubmitted);
      add(person.email, person.name, thread, machine ? 'automated' : 'human');
    }
  }
  // Earlier senders of a group conversation are known by name only.
  const byName = new Map<string, Correspondent | null>();
  for (const entry of index.values()) {
    const name = fold(entry.name);
    if (name.includes(' ')) byName.set(name, byName.has(name) ? null : entry);
  }
  for (const { thread, names } of shared) {
    for (const name of names) {
      const entry = byName.get(fold(name.trim()));
      if (entry && !entry.threads.includes(thread)) entry.threads.push(thread);
    }
  }
  for (const entry of index.values()) {
    if (entry.threads.length > 1) entry.threads.sort((a, b) => (Date.parse(b.lastMessageAt) || 0) - (Date.parse(a.lastMessageAt) || 0));
  }
  return index;
}

export interface Person {
  key: string;
  email: string;
  /** Falls back to the address. */
  name: string;
  contact: ContactCard | null;
  threads: MailThread[];
  automated: boolean;
  /** The account this person is known through. */
  accountId: string;
}

function toPerson(key: string, contact: ContactCard | null, seen: Correspondent | undefined, ref?: ContactRef): Person {
  const email = contact?.email.trim() || seen?.email || ref?.email.trim() || key;
  const name = cleanName(contact?.displayName, key) || cleanName(ref?.name, key) || seen?.name || email;
  const automated = !contact && (seen ? !seen.human && (seen.automated || hasAutomatedLocalPart(key)) : hasAutomatedLocalPart(key));
  return { key, email, name, contact, threads: seen?.threads ?? [], automated, accountId: ref?.accountId || contact?.accountId || seen?.threads[0]?.accountId || '' };
}

/** Saved contacts and the people written with, most recent correspondents first, then by name. */
export function listPeople(contacts: readonly ContactCard[], index: CorrespondentIndex, accounts: PeopleContext['accounts']): Person[] {
  const own = ownAddresses(accounts);
  const people = new Map<string, Person>();
  for (const contact of contacts) {
    const key = addressKey(contact.email) || `contact:${contact.id}`;
    if (!people.has(key)) people.set(key, toPerson(key, contact, index.get(key)));
  }
  for (const [key, seen] of index) {
    if (people.has(key) || own.has(key) || !seen.human || ROLE_ADDRESS.test(key)) continue;
    people.set(key, toPerson(key, null, seen));
  }
  const latest = (person: Person) => (person.threads[0] ? Date.parse(person.threads[0].lastMessageAt) || 0 : 0);
  return Array.from(people.values()).sort((a, b) => latest(b) - latest(a) || a.name.localeCompare(b.name));
}

export function findPerson(ref: ContactRef, contacts: readonly ContactCard[], index: CorrespondentIndex): Person {
  const key = addressKey(ref.email);
  const matches = contacts.filter(contact => addressKey(contact.email) === key);
  const contact = matches.find(item => addressKey(item.accountId) === addressKey(ref.accountId)) ?? matches[0] ?? null;
  return toPerson(key, contact, index.get(key), ref);
}

export function searchPeople(people: readonly Person[], query: string, groupId: string | null = null): Person[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return people.filter(person => {
    if (groupId && !person.contact?.groupIds.includes(groupId)) return false;
    if (words.length === 0) return true;
    const text = `${person.name} ${person.email} ${person.contact ? contactSearchText(person.contact) : ''}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
}

/** The other party of a conversation; null when the account only wrote to itself. */
export function counterpartOf(thread: MailThread, messages: readonly MailMessage[], accounts: PeopleContext['accounts']): ContactRef | null {
  const own = ownAddresses(accounts);
  own.add(addressKey(thread.accountId));
  const ref = (person: { email: string; name?: string }): ContactRef => ({
    email: person.email.trim(), name: cleanName(person.name, addressKey(person.email)) || undefined, accountId: thread.accountId,
  });
  const loaded = messages.filter(message => message.threadId === thread.id && message.accountId === thread.accountId);
  const found = messageCounterparty(loaded, thread.accountId);
  if (found && isAddress(addressKey(found.email)) && !own.has(addressKey(found.email))) return ref(found);
  if (!lastFromUser(thread) && isAddress(addressKey(thread.senderEmail)) && !own.has(addressKey(thread.senderEmail))) {
    const ownNames = new Set(accounts.map(account => addressKey(account.displayName)).filter(Boolean));
    return ref({ email: thread.senderEmail, name: lastSenderName(thread, own, ownNames) });
  }
  const recipient = [...(thread.to ?? []), ...(thread.cc ?? [])].find(person => isAddress(addressKey(person.email)) && !own.has(addressKey(person.email)));
  return recipient ? ref(recipient) : null;
}
