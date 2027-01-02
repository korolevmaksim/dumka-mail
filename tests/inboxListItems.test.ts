import { describe, expect, it } from 'vitest';
import { groupThreadsByDecision, type DecisionEntry } from '../shared/decision';
import { groupIntoInbox } from '../shared/inboxGroups';
import { threadEntryKey } from '../shared/inboxSections';
import type { Decision, MailThread, ThreadDecision } from '../shared/types';
import {
  buildFlatListItems,
  buildGroupListItems,
  buildNewestListItems,
  buildSectionListItems,
  collapsedGroupForThread,
  firstListedThread,
  itemIndexForThread,
  listItemHeight,
  listItemMetrics,
  navigationThreads,
  resolveCurrentSection,
  sectionJumpDestination,
  sectionJumpTargets,
  sectionPositionAt,
  selectableThreadIds,
  settledFocus,
  type GroupViewStates,
  type MailboxListItem,
  type ThreadListItem,
} from '../renderer/src/lib/inboxListItems';
import { buildItemOffsets } from '../renderer/src/lib/virtualList';

const NOW = Date.parse('2027-01-10T12:00:00Z');

function thread(id: string, minutesAgo: number, patch: Partial<MailThread> = {}): MailThread {
  return {
    id, accountId: 'me@work.example', subject: `Subject ${id}`, snippet: 'Notes from the meeting.',
    lastMessageAt: new Date(NOW - minutesAgo * 60000).toISOString(), senderNames: [`Sender ${id}`],
    senderEmail: `${id}@other.example`, labelIds: ['INBOX'], hasAttachments: false, isUnread: false, ...patch,
  };
}

function entry(id: string, decision: Decision, minutesAgo: number, patch: Partial<MailThread> = {}, extra: Partial<ThreadDecision> = {}): DecisionEntry {
  const isProtected = decision === 'reply' || decision === 'people' || decision === 'event';
  return { thread: thread(id, minutesAgo, patch), decision: { decision, reason: '', source: 'model', protected: isProtected, laterAt: null, ...extra } };
}

const many = (prefix: string, decision: Decision, count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => entry(`${prefix}${i}`, decision, offset + i + 1));

const entries = [
  ...many('r', 'reply', 4), entry('e0', 'event', 10, {}, { source: 'rule' }),
  ...many('p', 'people', 9, 20),
  ...many('a', 'automated', 7, 40), entry('l0', 'later', 0),
  ...many('c', 'clear', 3, 60), ...many('u', 'unsubscribe', 2, 50),
];
const sections = groupThreadsByDecision(entries, true);
const groups = groupIntoInbox(sections, NOW);
const keyOf = (id: string) => threadEntryKey({ accountId: 'me@work.example', id });
const review = (ids: string[], excluded: string[] = []): GroupViewStates => ({
  clear: { expanded: true, frozenKeys: new Set(ids.map(keyOf)), excludedKeys: new Set(excluded.map(keyOf)) },
});
const ALL_LOW = ['c0', 'c1', 'c2', 'u0', 'u1'];

const kinds = (items: MailboxListItem[]) => items.map(item => (item.kind === 'thread' ? `t:${item.thread.id}` : `${item.kind}:${'decision' in item ? item.decision : item.key}`));
const rows = (items: MailboxListItem[]) => items.filter((item): item is ThreadListItem => item.kind === 'thread');
const idsIn = (items: MailboxListItem[], section: Decision) => rows(items).filter(row => row.section === section).map(row => row.thread.id);

describe('grouped inbox', () => {
  it('shows four groups keyed by their representative decision, Low priority collapsed', () => {
    const items = buildSectionListItems(sections, {}, { now: NOW });
    expect(kinds(items.filter(item => item.kind !== 'thread'))).toEqual([
      'sectionHeader:reply', 'sectionHeader:people', 'showMore:people', 'sectionHeader:automated', 'showMore:automated', 'collapsedGroup:clear',
    ]);
    expect(items[0]).toMatchObject({ label: 'Needs you', count: 5 });
    expect(items[items.length - 1]).toMatchObject({ label: 'Low priority', count: 5 });
    expect(rows(items).map(row => row.position)).toEqual(rows(items).map((_, i) => i + 1));
    expect(rows(items).find(row => row.thread.id === 'e0')?.decision?.decision).toBe('event');
  });

  it('caps People and Updates and counts what is hidden', () => {
    const items = buildGroupListItems(groups);
    expect(idsIn(items, 'people')).toHaveLength(6);
    // Five by the cap, plus the row the group's snooze action covers.
    expect(idsIn(items, 'automated')).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'l0']);
    expect(items.find(item => item.kind === 'showMore')).toMatchObject({ hidden: 3 });
  });

  it('never hides unread mail from people or a pinned conversation', () => {
    const list = groupIntoInbox(groupThreadsByDecision([
      ...many('p', 'people', 8), entry('p-unread', 'people', 100, { isUnread: true }),
      ...many('a', 'automated', 6), entry('a-unread', 'automated', 100, { isUnread: true }),
    ], true), NOW);
    const items = buildGroupListItems(list, {}, { pinned: new Set([keyOf('a5')]) });
    expect(idsIn(items, 'people')).toContain('p-unread');
    expect(idsIn(items, 'people')).not.toContain('p7');
    expect(idsIn(items, 'automated')).toContain('a5');
    expect(idsIn(items, 'automated')).not.toContain('a-unread');
  });

  it('lifts one cap on request and every cap while filtering', () => {
    const lifted = buildGroupListItems(groups, {}, { uncapped: new Set(['people']) });
    expect(idsIn(lifted, 'people')).toHaveLength(9);
    expect(lifted.find(item => item.kind === 'showMore')).toMatchObject({ hidden: 0 });
    const filtered = buildGroupListItems(groups, {}, { noCaps: true });
    expect(rows(filtered)).toHaveLength(5 + 9 + 8);
    expect(filtered.some(item => item.kind === 'showMore')).toBe(false);
  });

  it('collapses any group', () => {
    const items = buildGroupListItems(groups, { reply: { expanded: false, frozenKeys: null, excludedKeys: new Set() } });
    expect(items[0]).toMatchObject({ kind: 'collapsedGroup', decision: 'reply' });
    expect(firstListedThread(items)?.id).toBe('p0');
  });
});

describe('Low priority under review', () => {
  it('lists checked rows, then mail to unsubscribe from, then later arrivals', () => {
    const items = buildGroupListItems(groups, review(['c0', 'c1', 'u0', 'u1'], ['c0']));
    const start = items.findIndex(item => item.kind === 'sectionHeader' && item.decision === 'clear');
    const tail = items.slice(start);
    expect(kinds(tail)).toEqual(['sectionHeader:clear', 't:c0', 't:c1', 'asideDivider:clear', 't:u0', 't:u1', 'lateDivider:clear', 't:c2']);
    expect(tail[1]).toMatchObject({ group: { inBatch: true, checked: false } });
    expect(tail[2]).toMatchObject({ group: { inBatch: true, checked: true } });
    expect(tail[4]).toMatchObject({ group: { inBatch: false, checked: false } });
    expect(tail[7]).toMatchObject({ group: { inBatch: false, checked: false } });
  });

  it('shows protected rows without a checkbox', () => {
    const items = buildSectionListItems(groupThreadsByDecision([entry('x', 'clear', 1, {}, { source: 'user', protected: true })], false), review(['x']));
    expect(items[1]).toMatchObject({ kind: 'thread', group: { inBatch: false, checked: false } });
  });
});

describe('navigation and selection', () => {
  it('follows display order and stops once on a collapsed group', () => {
    const items = buildGroupListItems(groups);
    const order = navigationThreads(items);
    expect(order).toHaveLength(5 + 6 + 6 + 1);
    expect(order[order.length - 1].id).toBe('u0');
    expect(itemIndexForThread(items, 'c1')).toBe(items.length - 1);
    expect(collapsedGroupForThread(items, 'c1')?.decision).toBe('clear');
    expect(collapsedGroupForThread(items, 'r0')).toBeNull();
  });

  it('keeps focus on a listed row and drops it when nothing is listed', () => {
    const items = buildGroupListItems(groups);
    const order = navigationThreads(items);
    expect(settledFocus(items, order, 'p1')).toBe('p1');
    expect(settledFocus(items, order, 'c1')).toBe('u0');
    expect(settledFocus(items, order, 'gone')).toBe('r0');
    expect(settledFocus([], [], 'r0')).toBeNull();
  });

  it('⌘A selects only rows shown on their own', () => {
    expect(selectableThreadIds(buildGroupListItems(groups))).toHaveLength(17);
    expect(selectableThreadIds(buildGroupListItems(groups, review(ALL_LOW)))).toHaveLength(22);
  });
});

describe('flat lists', () => {
  it('adds search headers around the top results', () => {
    const items = buildFlatListItems([thread('a', 1), thread('b', 2), thread('c', 3)], 2);
    expect(kinds(items)).toEqual(['searchHeader:search:top', 't:a', 't:b', 'searchHeader:search:all', 't:c']);
    expect(sectionJumpTargets(items)).toEqual([]);
  });

  it('orders newest first across decisions and keeps each decision', () => {
    const items = buildNewestListItems(sections);
    expect(items).toHaveLength(entries.length);
    expect(items[0]).toMatchObject({ kind: 'thread', thread: { id: 'l0' }, decision: { decision: 'later' } });
    expect(sectionJumpTargets(items)).toEqual([]);
  });
});

describe('item heights', () => {
  it('grows with density and font scale', () => {
    const compact = listItemMetrics('compact', 1);
    const comfortable = listItemMetrics('comfortable', 1);
    expect(compact.row).toBe(64);
    expect(comfortable.row).toBe(68);
    expect(listItemMetrics('spacious', 1).row).toBeGreaterThan(comfortable.row);
    const large = listItemMetrics('compact', 1.2);
    expect(large.row).toBeGreaterThanOrEqual(large.line * 3);
    expect(large.row).toBeGreaterThan(compact.row);
    expect(listItemMetrics('compact', 0.9).line).toBeGreaterThanOrEqual(18);
    expect(listItemMetrics('compact', NaN)).toEqual(compact);
  });
});

describe('group jump targets', () => {
  const items = buildGroupListItems(groups);
  const targets = sectionJumpTargets(items);

  it('lists every group in order', () => {
    expect(targets.map(target => target.label)).toEqual(['Needs you', 'People', 'Updates', 'Low priority']);
    expect(targets.reduce((sum, target) => sum + target.count, 0)).toBe(entries.length);
    const order = navigationThreads(items).map(t => t.id);
    for (const target of targets) expect(order).toContain(target.firstThreadId);
  });

  it('uses the first reviewed row of an opened group, not a later arrival', () => {
    const opened = buildGroupListItems(groups, review(['c1', 'c2']));
    expect(sectionJumpTargets(opened)[3].firstThreadId).toBe('c1');
  });

  it('finds the group a list position belongs to', () => {
    expect(sectionPositionAt(targets, 0)).toBe(0);
    expect(sectionPositionAt(targets, targets[1].index - 1)).toBe(0);
    expect(sectionPositionAt(targets, targets[1].index)).toBe(1);
    expect(sectionPositionAt([], 3)).toBe(-1);
  });

  it('moves with ] and [', () => {
    expect(sectionJumpDestination(targets, 'reply', 1, false)?.decision).toBe('people');
    expect(sectionJumpDestination(targets, 'clear', 1, true)).toBeNull();
    expect(sectionJumpDestination(targets, 'people', -1, false)?.decision).toBe('people');
    expect(sectionJumpDestination(targets, 'people', -1, true)?.decision).toBe('reply');
    expect(sectionJumpDestination(targets, 'reply', -1, true)).toBeNull();
    expect(sectionJumpDestination(targets, 'later', 1, true)?.decision).toBe('reply');
    expect(sectionJumpDestination([], 'people', 1, true)).toBeNull();
  });
});

describe('resolveCurrentSection', () => {
  const items = buildGroupListItems(groups);
  const targets = sectionJumpTargets(items);
  const metrics = listItemMetrics('compact', 1);
  const offsets = buildItemOffsets(items.map(item => listItemHeight(item, metrics)));
  const viewportHeight = 600;
  const maxScrollTop = offsets.offsets[offsets.count] - viewportHeight;
  const find = (decision: string) => targets.find(target => target.decision === decision)!;
  const headerTop = (decision: string) => offsets.offsets[find(decision).index];
  const on = (decision: string) => ({ targetThreadId: find(decision).firstThreadId, targetItemIndex: itemIndexForThread(items, find(decision).firstThreadId) });
  const resolve = (scrollTop: number, extra: Partial<Parameters<typeof resolveCurrentSection>[0]> = {}) => resolveCurrentSection({
    targets, offsets, scrollTop, viewportHeight, headerHeight: metrics.sectionHeader,
    targetItemIndex: -1, targetThreadId: null, anchor: null, ...extra,
  });
  const at = (scrollTop: number, extra: Partial<Parameters<typeof resolveCurrentSection>[0]> = {}) => {
    const { decision, atStart } = resolve(scrollTop, extra);
    return { decision, atStart };
  };

  it('names the group at the top of the list', () => {
    expect(at(0)).toEqual({ decision: 'reply', atStart: true });
    expect(at(headerTop('people'))).toEqual({ decision: 'people', atStart: true });
    expect(at(headerTop('people') + 40)).toEqual({ decision: 'people', atStart: false });
    expect(at(headerTop('people') - 3)).toEqual({ decision: 'people', atStart: false });
    expect(at(headerTop('people') - metrics.row).decision).toBe('reply');
  });

  it('follows the focused row while it is on screen', () => {
    expect(at(headerTop('people') - 100, on('people'))).toEqual({ decision: 'people', atStart: false });
    expect(at(0, on('automated')).decision).toBe('reply');
  });

  it('keeps a group jumped to at the end of the list until something moves', () => {
    expect(headerTop('clear')).toBeGreaterThan(maxScrollTop);
    const anchor = { decision: 'clear' as const, scrollTop: maxScrollTop, threadId: on('automated').targetThreadId };
    const held = { anchor, ...on('automated') };
    expect(resolve(maxScrollTop, held)).toEqual({ decision: 'clear', atStart: true, anchored: true });
    expect(resolve(0, held).anchored).toBe(false);
    expect(resolve(maxScrollTop, { ...held, anchor: null }).decision).toBe('automated');
    expect(resolve(maxScrollTop, { anchor, ...on('clear') }).anchored).toBe(false);
    expect(at(maxScrollTop, on('clear'))).toEqual({ decision: 'clear', atStart: true });
  });

  it('drops the jump when rows arriving above push the header away', () => {
    const anchor = { decision: 'people' as const, scrollTop: headerTop('people') - 100, threadId: null };
    expect(at(anchor.scrollTop, { anchor })).toEqual({ decision: 'reply', atStart: false });
  });

  it('ignores a jump to a group that has emptied, and an empty list', () => {
    const anchor = { decision: 'later' as const, scrollTop: 0, threadId: null };
    expect(at(0, { anchor })).toEqual({ decision: 'reply', atStart: true });
    expect(resolve(0, { targets: [], offsets: buildItemOffsets([]), anchor })).toEqual({ decision: null, atStart: false, anchored: false });
  });
});
