import { describe, expect, it } from 'vitest';
import { counterpartOf, findPerson, indexCorrespondents, listPeople, searchPeople } from '../renderer/src/lib/people';
import { senderSorting } from '../renderer/src/lib/senderSorting';
import { activePanelTab, EMPTY_MEMORY, panelTabs, rememberPanel } from '../renderer/src/lib/sidePanel';
import { EMPTY_THREAD_SIGNALS } from '../shared/threadSignals';
import type { ContactCard, MailMessage, MailThread, SenderSection } from '../shared/types';

const ME = 'me@work.test';
const accounts = [{ email: ME, displayName: 'Max Me' }];
const ann = { name: 'Ann Lee', email: 'ann@client.test' };
const me = { name: 'Max Me', email: ME };

function thread(id: string, over: Partial<MailThread> = {}): MailThread {
  return {
    id, accountId: ME, subject: `Subject ${id}`, snippet: '', lastMessageAt: '2027-01-01T10:00:00Z',
    senderNames: [ann.name], senderEmail: ann.email, to: [me], labelIds: ['INBOX'], hasAttachments: false, isUnread: false,
    signals: { ...EMPTY_THREAD_SIGNALS }, ...over,
  };
}
function contact(over: Partial<ContactCard> = {}): ContactCard {
  return { id: 'c', accountId: ME, displayName: 'Bob Stone', email: 'bob@x.test', phoneNumbers: [], organizations: ['Acme'], groupIds: [], updatedAt: '', ...over };
}
const people = (threads: MailThread[], contacts: ContactCard[] = []) => listPeople(contacts, indexCorrespondents(threads, { accounts }), accounts);

describe('people', () => {
  it('combines saved contacts with correspondents, once per address', () => {
    const list = people([thread('1')], [contact(), contact({ id: 'a', displayName: 'Ann L.', email: 'ANN@client.test' })]);
    expect(list.map(p => p.name)).toEqual(['Ann L.', 'Bob Stone']);
    expect(list[0].threads).toHaveLength(1);
  });

  it('leaves out automated senders, the account itself, spam and bystanders', () => {
    const list = people([
      thread('1', { senderEmail: 'noreply@shop.test', senderNames: ['Shop'] }),
      thread('2', { senderEmail: 'jane@news.test', signals: { ...EMPTY_THREAD_SIGNALS, isBulk: true } }),
      thread('3', { senderEmail: 'spam@x.test', labelIds: ['SPAM'] }),
      thread('4', { cc: [{ name: 'Cy', email: 'cy@client.test' }] }),
      thread('5', { senderEmail: ME, senderNames: ['Max Me'], signals: { ...EMPTY_THREAD_SIGNALS, fromUser: true }, labelIds: ['SENT'] }),
    ]);
    expect(list.map(p => p.email)).toEqual([ann.email]);
  });

  it('counts people the account wrote to and keeps a person after an out-of-office reply', () => {
    const list = people([
      thread('1', { senderEmail: ME, senderNames: ['Max Me'], to: [ann], labelIds: ['SENT'], signals: { ...EMPTY_THREAD_SIGNALS, fromUser: true } }),
      thread('2', { signals: { ...EMPTY_THREAD_SIGNALS, isAutoSubmitted: true }, lastMessageAt: '2027-01-02T10:00:00Z' }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0].threads.map(t => t.id)).toEqual(['2', '1']);
    expect(list[0].automated).toBe(false);
  });

  it('recognises people in group conversations', () => {
    const list = people([
      thread('1'),
      thread('2', { senderNames: ['Ann Lee', 'Inès Moreau'], senderEmail: 'ines.moreau@x.test', to: [{ name: 'Tom Ray', email: 'tom@x.test' }, me] }),
    ]);
    expect(list.map(p => p.name).sort()).toEqual(['Ann Lee', 'Inès Moreau']);
    expect(list.find(p => p.name === 'Ann Lee')?.threads).toHaveLength(2);
  });

  it('trusts the choice that a sender is a person', () => {
    const section: SenderSection = { id: 's', senderEmail: 'info@club.test', section: 'people', createdAt: '' };
    const index = indexCorrespondents([thread('1', { senderEmail: 'info@club.test' })], { accounts, sectionsFor: () => [section] });
    expect(listPeople([], index, accounts)).toHaveLength(1);
  });

  it('searches names, addresses, work and groups', () => {
    const list = people([thread('1')], [contact({ groupIds: ['g'] })]);
    expect(searchPeople(list, 'acme bob').map(p => p.name)).toEqual(['Bob Stone']);
    expect(searchPeople(list, 'client').map(p => p.name)).toEqual(['Ann Lee']);
    expect(searchPeople(list, '', 'g').map(p => p.name)).toEqual(['Bob Stone']);
  });

  it('describes an automated sender opened from a conversation', () => {
    const index = indexCorrespondents([thread('1', { senderEmail: 'noreply@shop.test', senderNames: ['Shop'] })], { accounts });
    expect(findPerson({ email: 'noreply@shop.test' }, [], index)).toMatchObject({ name: 'Shop', automated: true, accountId: ME });
  });

  it('finds the other party of a conversation', () => {
    const sent = thread('1', { senderEmail: ME, senderNames: ['Max Me'], to: [ann], signals: { ...EMPTY_THREAD_SIGNALS, fromUser: true } });
    expect(counterpartOf(sent, [], accounts)).toEqual({ ...ann, accountId: ME });
    const message = { id: 'm', threadId: '1', accountId: ME, senderName: 'Ann Lee', senderEmail: ann.email, receivedAt: '2027-01-01', labelIds: [], to: [me] } as unknown as MailMessage;
    expect(counterpartOf(sent, [message], accounts)?.email).toBe(ann.email);
    expect(counterpartOf({ ...sent, to: [me] }, [], accounts)).toBeNull();
  });
});

describe('sender sorting', () => {
  const rule = { id: 'r', senderEmail: ann.email, action: 'archive', enabled: true, createdAt: '', confirmations: 3, bringBacks: 0 };
  it('names the standing choice', () => {
    expect(senderSorting({}, ME, ann.email, [thread('1')])).toMatchObject({ text: 'Sorted automatically', custom: false, sample: { id: '1' } });
    expect(senderSorting({ accountOverrides: { [ME]: { agentAutonomy: 'prepareAndRules', senderRules: [rule] } } } as never, ME, ann.email, []).text).toBe('Archived on arrival');
    expect(senderSorting({ accountOverrides: { [ME]: { senderSections: [{ id: 's', senderEmail: ann.email, section: 'clear', createdAt: '' }] } } } as never, ME, ann.email, []).text).toBe('Always in Low priority');
  });
});

describe('side panel', () => {
  const none = { sideTab: null, sideContact: null, scheduleDay: null, scheduleProposal: null };
  const ref = { email: ann.email };

  it('offers Contact only with someone to show', () => {
    expect(panelTabs(false)).toEqual(['ask', 'schedule']);
    expect(activePanelTab(true, 'schedule', true)).toBe('ask');
    expect(activePanelTab(false, 'contact', false)).toBeNull();
    expect(activePanelTab(false, 'contact', true)).toBe('contact');
    expect(activePanelTab(false, 'contact', false, true)).toBe('schedule');
  });

  it('keeps an explicit contact across tabs and drops it for another conversation', () => {
    const kept = rememberPanel(EMPTY_MEMORY, { ...none, sideContact: ref }, 'a');
    expect(rememberPanel(kept, none, 'a')).toBe(kept);
    expect(rememberPanel(kept, { ...none, sideContact: ref }, 'b').contact).toBeNull();
    const closed = rememberPanel(kept, { ...none, sideContact: ref }, null);
    expect(closed.contact).toBe(ref);
    const next = { email: 'bob@x.test' };
    expect(rememberPanel(closed, { ...none, sideContact: next }, 'b').contact).toBe(next);
    expect(rememberPanel(kept, { ...none, sideTab: 'contact' }, 'a').contact).toBeNull();
    expect(rememberPanel(kept, { ...none, sideTab: 'contact', sideContact: ref }, 'a').contact).toBe(ref);
  });
});
