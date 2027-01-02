import { describe, expect, it } from 'vitest';
import { parseSearchQuery } from '../shared/search';
import {
  removeSearchFilter, searchDateDaysAgo, searchFilterChips, serializeSearchQuery, suggestSavedSearchName, updateSearchFilters,
} from '../shared/searchFilters';
import { buildSearchPeople, matchSearchPeople, suggestSearchPeople } from '../shared/searchPeople';
import type { MailThread } from '../shared/types';

const now = new Date(2027, 0, 20, 12);

describe('search filters', () => {
  it('writes readable queries that parse back the same', () => {
    expect(updateSearchFilters('invoice review', { hasAttachment: true })).toBe('has:attachment invoice review');
    expect(updateSearchFilters('', { from: 'ann@example.com' })).toBe('from:ann@example.com');
    for (const query of ['from:"Ann Lee" label:"Q1 plan" budget', '"re: budget" is:unread', '"say ""hi"""']) {
      const parsed = parseSearchQuery(query);
      expect(parseSearchQuery(serializeSearchQuery(parsed))).toEqual(parsed);
    }
  });

  it('describes filters in words', () => {
    const labels = (query: string) => searchFilterChips(parseSearchQuery(query), { from: 'Ann Lee' }, now).map(chip => chip.label);
    expect(labels(`from:ann@example.com has:attachment is:read after:${searchDateDaysAgo(7, now)}`)).toEqual(['From: Ann Lee', 'Has files', 'Read', 'Past week']);
    expect(labels('after:2026-12-01 before:2027-01-05')).toEqual(['Since Dec 1, 2026', 'Until Jan 5']);
    expect(removeSearchFilter('from:ann is:unread', 'from')).toBe('is:unread');
    expect(suggestSavedSearchName('invoice has:attachment', {}, now)).toBe('invoice, Has files');
  });
});

describe('people suggestions', () => {
  const thread = (senderEmail: string, senderNames: string[], extra: Partial<MailThread> = {}): MailThread => ({
    id: senderEmail, accountId: 'me@example.com', subject: '', snippet: '', lastMessageAt: '', senderEmail, senderNames,
    labelIds: ['INBOX'], hasAttachments: false, isUnread: false, ...extra,
  });
  const people = buildSearchPeople([
    thread('noreply@johnshop.com', ['John Shop']),
    thread('jm@studio.com', ['John Mercer']),
    thread('me@example.com', ['Me', 'Priya Raman'], { labelIds: ['SENT'], to: [{ name: 'Priya Raman', email: 'priya@lumen.com' }] }),
    thread('x@other.com', ['Alice', 'Bob']),
  ], [{ email: 'JM@studio.com', displayName: 'John Mercer' }], ['me@example.com']);

  it('ranks people above automated senders and leaves out the account', () => {
    expect(matchSearchPeople(people, 'jo').map(person => person.email)).toEqual(['jm@studio.com', 'noreply@johnshop.com']);
    expect(matchSearchPeople(people, 'pri')[0].name).toBe('Priya Raman');
    expect(people.some(person => person.email === 'me@example.com')).toBe(false);
    // With several senders the address cannot be paired with a name.
    expect(people.find(person => person.email === 'x@other.com')?.name).toBe('x@other.com');
  });

  it('turns typed text or a started from: into a sender search', () => {
    expect(suggestSearchPeople(people, 'mercer')[0].query).toBe('from:jm@studio.com');
    expect(suggestSearchPeople(people, 'is:unread merc')[0].query).toBe('from:jm@studio.com is:unread');
    expect(suggestSearchPeople(people, 'budget from:mer')[0].query).toBe('from:jm@studio.com budget');
    expect(suggestSearchPeople(people, 'm')).toEqual([]);
    expect(suggestSearchPeople(people, 'from:jm@studio.com')).toEqual([]);
    expect(suggestSearchPeople(people, 'from:ann mercer')).toEqual([]);
  });
});
