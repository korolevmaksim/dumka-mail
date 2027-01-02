// Flattens the mailbox into the items of one virtualized list: thread rows,
// group headers, "Show more" rows, the dividers of a group under review and
// the search-result headers. Pure; heights come from `listItemMetrics`.
import { isBatchEligible, type DecisionEntry, type DecisionSection } from '../../../shared/decision';
import {
  INBOX_GROUP_CAP,
  INBOX_GROUP_KEY,
  INBOX_GROUP_LABELS,
  groupIntoInbox,
  type InboxGroup,
  type InboxGroupSection,
} from '../../../shared/inboxGroups';
import { summarizeSenders, threadEntryKey } from '../../../shared/inboxSections';
import type { Decision, MailThread, ThreadDecision } from '../../../shared/types';
import { listRowMetrics, type WorkspaceDensity } from './density';
import { itemIndexAt, totalItemsHeight, type ItemOffsets } from './virtualList';

export interface GroupViewState {
  expanded: boolean;
  /** Thread keys captured when the group was opened; later arrivals are not in it. */
  frozenKeys: ReadonlySet<string> | null;
  /** Rows the user unchecked; they stay out of the group action. */
  excludedKeys: ReadonlySet<string>;
}

/** Keyed by `INBOX_GROUP_KEY`. A group without an entry is in its default state. */
export type GroupViewStates = Partial<Record<Decision, GroupViewState>>;

/** Only Low priority starts collapsed, and opening it is a review of what its action covers. */
export function isReviewGroup(group: InboxGroup): boolean {
  return group === 'lowPriority';
}

export function isGroupExpanded(group: InboxGroup, groups: GroupViewStates): boolean {
  return groups[INBOX_GROUP_KEY[group]]?.expanded ?? !isReviewGroup(group);
}

export interface ThreadListItem {
  kind: 'thread';
  key: string;
  thread: MailThread;
  /** 1-based position among thread rows (aria-posinset). */
  position: number;
  /** `INBOX_GROUP_KEY` of the group the row is listed in. */
  section?: Decision;
  decision?: ThreadDecision;
  /** Present for rows of the group under review. */
  group?: {
    decision: Decision;
    /** Part of the frozen set: carries a checkbox and joins the group action when checked. */
    inBatch: boolean;
    checked: boolean;
  };
}

export interface SectionHeaderItem {
  kind: 'sectionHeader';
  key: string;
  decision: Decision;
  group: InboxGroup;
  label: string;
  count: number;
  entries: DecisionEntry[];
}

export interface CollapsedGroupItem {
  kind: 'collapsedGroup';
  key: string;
  decision: Decision;
  group: InboxGroup;
  label: string;
  count: number;
  summary: string;
  entries: DecisionEntry[];
}

export interface ShowMoreItem {
  kind: 'showMore';
  key: string;
  decision: Decision;
  group: InboxGroup;
  label: string;
  /** Rows hidden by the cap; 0 when the group shows everything and the row hides them again. */
  hidden: number;
}

export interface LateDividerItem {
  kind: 'lateDivider';
  key: string;
  decision: Decision;
  count: number;
}

/** Rows of the reviewed group that its archive action never covers. */
export interface AsideDividerItem {
  kind: 'asideDivider';
  key: string;
  decision: Decision;
  count: number;
}

export interface SearchHeaderItem {
  kind: 'searchHeader';
  key: string;
  label: string;
}

export type MailboxListItem =
  | ThreadListItem | SectionHeaderItem | CollapsedGroupItem | ShowMoreItem
  | LateDividerItem | AsideDividerItem | SearchHeaderItem;

/** Flat list (search results, Sent, Snoozed, …) with the optional "Top results" split. */
export function buildFlatListItems(threads: readonly MailThread[], searchTopCount = 0): MailboxListItem[] {
  const items: MailboxListItem[] = [];
  threads.forEach((thread, index) => {
    if (searchTopCount > 0 && index === 0) items.push({ kind: 'searchHeader', key: 'search:top', label: 'Top results' });
    if (searchTopCount > 0 && index === searchTopCount) items.push({ kind: 'searchHeader', key: 'search:all', label: 'All matches' });
    items.push({ kind: 'thread', key: threadEntryKey(thread), thread, position: index + 1 });
  });
  return items;
}

/** The inbox as one chronological list. Rows keep their decision for tags and actions. */
export function buildNewestListItems(sections: readonly DecisionSection[]): MailboxListItem[] {
  const time = (entry: DecisionEntry) => Date.parse(entry.thread.lastMessageAt) || 0;
  return sections.flatMap(section => section.entries)
    .sort((a, b) => time(b) - time(a))
    .map((entry, index) => ({
      kind: 'thread', key: threadEntryKey(entry.thread), thread: entry.thread, position: index + 1, decision: entry.decision,
    }));
}

export interface GroupListOptions {
  /** Groups whose cap the person lifted. */
  uncapped?: ReadonlySet<InboxGroup>;
  /** No caps at all (a filter is on). */
  noCaps?: boolean;
  /** Thread keys that stay visible beyond the cap: the open and the focused conversation. */
  pinned?: ReadonlySet<string>;
}

/**
 * The rows a capped group shows: the first ones, unread mail from people,
 * pinned rows, and rows the group's snooze action covers, so that action
 * never reaches a hidden conversation.
 */
export function cappedEntries(section: InboxGroupSection, pinned?: ReadonlySet<string>): DecisionEntry[] {
  const cap = INBOX_GROUP_CAP[section.group];
  if (cap === null || section.entries.length <= cap) return section.entries;
  return section.entries.filter((entry, index) => index < cap
    || (section.group === 'people' && entry.thread.isUnread)
    || isBatchEligible(entry.decision)
    || Boolean(pinned?.has(threadEntryKey(entry.thread))));
}

const SUMMARY_ROWS = 12;

/** Grouped inbox. */
export function buildGroupListItems(
  sections: readonly InboxGroupSection[],
  groups: GroupViewStates = {},
  options: GroupListOptions = {},
): MailboxListItem[] {
  const items: MailboxListItem[] = [];
  let position = 0;
  const pushThread = (entry: DecisionEntry, section: Decision, group?: ThreadListItem['group']) => {
    position += 1;
    items.push({
      kind: 'thread',
      key: threadEntryKey(entry.thread),
      thread: entry.thread,
      position,
      section,
      decision: entry.decision,
      ...(group ? { group } : {}),
    });
  };

  for (const section of sections) {
    const { group, entries } = section;
    const decision = INBOX_GROUP_KEY[group];
    const head = { decision, group, label: INBOX_GROUP_LABELS[group], count: entries.length, entries };
    if (!isGroupExpanded(group, groups)) {
      items.push({
        kind: 'collapsedGroup', key: `group:${decision}`, ...head,
        summary: summarizeSenders(entries.slice(0, SUMMARY_ROWS).map(entry => entry.thread)),
      });
      continue;
    }
    items.push({ kind: 'sectionHeader', key: `group:${decision}`, ...head });

    const state = groups[decision];
    if (isReviewGroup(group) && state) {
      const frozen: DecisionEntry[] = [];
      const aside: DecisionEntry[] = [];
      const late: DecisionEntry[] = [];
      for (const entry of entries) {
        if (state.frozenKeys && !state.frozenKeys.has(threadEntryKey(entry.thread))) late.push(entry);
        else if (entry.decision.decision === 'clear') frozen.push(entry);
        else aside.push(entry);
      }
      const outside = { decision, inBatch: false, checked: false };
      for (const entry of frozen) {
        const inBatch = isBatchEligible(entry.decision);
        pushThread(entry, decision, {
          decision, inBatch, checked: inBatch && !state.excludedKeys.has(threadEntryKey(entry.thread)),
        });
      }
      if (aside.length > 0) {
        if (frozen.length > 0) items.push({ kind: 'asideDivider', key: `aside:${decision}`, decision, count: aside.length });
        for (const entry of aside) pushThread(entry, decision, outside);
      }
      if (late.length > 0) {
        items.push({ kind: 'lateDivider', key: `late:${decision}`, decision, count: late.length });
        for (const entry of late) pushThread(entry, decision, outside);
      }
      continue;
    }

    const capped = options.noCaps ? entries : cappedEntries(section, options.pinned);
    const hidden = entries.length - capped.length;
    const lifted = Boolean(options.uncapped?.has(group));
    for (const entry of lifted ? entries : capped) pushThread(entry, decision);
    if (hidden > 0) {
      items.push({ kind: 'showMore', key: `more:${decision}`, decision, group, label: head.label, hidden: lifted ? 0 : hidden });
    }
  }
  return items;
}

/** Grouped inbox straight from decision sections. */
export function buildSectionListItems(
  sections: readonly DecisionSection[],
  groups: GroupViewStates = {},
  options: GroupListOptions & { now?: number } = {},
): MailboxListItem[] {
  return buildGroupListItems(groupIntoInbox(sections, options.now), groups, options);
}

export interface ListItemMetrics {
  row: number;
  /** One text line inside a row. */
  line: number;
  avatar: number;
  sectionHeader: number;
  more: number;
  divider: number;
}

/** Row heights for a density and font scale. Rows render with exactly these heights. */
export function listItemMetrics(density: WorkspaceDensity, fontScale: number): ListItemMetrics {
  const scale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  const base = listRowMetrics(density);
  // Tags are 18px tall at every scale.
  const line = Math.max(18, Math.round(base.line * scale));
  const scaled = (value: number) => Math.round(value * Math.max(1, scale));
  return {
    row: line * 3 + base.padding * 2,
    line,
    avatar: base.avatar,
    sectionHeader: scaled(base.header),
    more: scaled(base.more),
    divider: scaled(28),
  };
}

export function listItemHeight(item: MailboxListItem, metrics: ListItemMetrics): number {
  switch (item.kind) {
    case 'thread': return metrics.row;
    case 'sectionHeader':
    case 'collapsedGroup':
    case 'searchHeader': return metrics.sectionHeader;
    case 'showMore': return metrics.more;
    case 'lateDivider':
    case 'asideDivider': return metrics.divider;
    default: { const never: never = item; return never; }
  }
}

/**
 * Keyboard order (J/K, arrows, "next after archive"): every thread row in list
 * order; a collapsed group contributes its first thread as a stand-in so focus
 * can land on the group row.
 */
export function navigationThreads(items: readonly MailboxListItem[]): MailThread[] {
  const threads: MailThread[] = [];
  for (const item of items) {
    if (item.kind === 'thread') threads.push(item.thread);
    else if (item.kind === 'collapsedGroup' && item.entries[0]) threads.push(item.entries[0].thread);
  }
  return threads;
}

/** The first conversation shown as its own row. */
export function firstListedThread(items: readonly MailboxListItem[]): MailThread | null {
  for (const item of items) if (item.kind === 'thread') return item.thread;
  return null;
}

/**
 * `⌘A`: only threads shown as their own row. Threads inside a collapsed group
 * or behind "Show more" are not selected.
 */
export function selectableThreadIds(items: readonly MailboxListItem[]): string[] {
  const ids: string[] = [];
  for (const item of items) if (item.kind === 'thread') ids.push(item.thread.id);
  return ids;
}

/** List index of the item that shows `threadId` (its row, or the collapsed group holding it). */
export function itemIndexForThread(items: readonly MailboxListItem[], threadId: string | null | undefined): number {
  if (!threadId) return -1;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.kind === 'thread' && item.thread.id === threadId) return index;
    if (item.kind === 'collapsedGroup' && item.entries.some(entry => entry.thread.id === threadId)) return index;
  }
  return -1;
}

/** The collapsed group that holds `threadId`, if any. */
export function collapsedGroupForThread(items: readonly MailboxListItem[], threadId: string | null | undefined): CollapsedGroupItem | null {
  if (!threadId) return null;
  for (const item of items) {
    if (item.kind === 'collapsedGroup' && item.entries.some(entry => entry.thread.id === threadId)) return item;
  }
  return null;
}

/**
 * Where the keyboard focus belongs in a list that chooses its own order.
 * With nothing listed there is no focus: a stale id would stay the target of shortcuts.
 */
export function settledFocus(items: readonly MailboxListItem[], order: readonly MailThread[], focusedId: string | null): string | null {
  if (order.length === 0) return null;
  if (focusedId && order.some(thread => thread.id === focusedId)) return focusedId;
  return collapsedGroupForThread(items, focusedId)?.entries[0]?.thread.id || order[0].id;
}

// --- Group jump (`[` / `]`, the command palette) ---------------------------

export interface SectionJumpTarget {
  decision: Decision;
  /** Full section label, as in the section header. */
  label: string;
  count: number;
  /** List index of the section's header, or of its collapsed group row. */
  index: number;
  /** Thread that takes keyboard focus after a jump: the first row, or the collapsed group's stand-in. */
  firstThreadId: string | null;
}

/** One target per section shown in the list, in list order. Flat lists have none. */
export function sectionJumpTargets(items: readonly MailboxListItem[]): SectionJumpTarget[] {
  const targets: SectionJumpTarget[] = [];
  let open: SectionJumpTarget | null = null;
  items.forEach((item, index) => {
    if (item.kind === 'collapsedGroup') {
      open = null;
      targets.push({ decision: item.decision, label: item.label, count: item.count, index, firstThreadId: item.entries[0]?.thread.id || null });
    } else if (item.kind === 'sectionHeader') {
      open = { decision: item.decision, label: item.label, count: item.count, index, firstThreadId: null };
      targets.push(open);
    } else if (item.kind === 'thread' && open && !open.firstThreadId) {
      open.firstThreadId = item.thread.id;
    }
  });
  return targets;
}

/** Position in `targets` of the section that holds list item `itemIndex`; -1 above the first section. */
export function sectionPositionAt(targets: readonly SectionJumpTarget[], itemIndex: number): number {
  let position = -1;
  for (let index = 0; index < targets.length; index += 1) {
    if (targets[index].index > itemIndex) break;
    position = index;
  }
  return position;
}

/**
 * The section `[` / `]` moves to. `]` goes to the next section and stops at
 * the last one. `[` first returns to the start of the current section when the
 * list is somewhere inside it, and only from its start goes to the previous
 * one. An unknown current section (it emptied meanwhile) starts from the top.
 */
export function sectionJumpDestination(
  targets: readonly SectionJumpTarget[],
  current: Decision | null,
  delta: 1 | -1,
  atSectionStart: boolean,
): SectionJumpTarget | null {
  if (targets.length === 0) return null;
  const position = current ? targets.findIndex(target => target.decision === current) : -1;
  if (position === -1) return targets[0];
  if (delta === -1 && !atSectionStart) return targets[position];
  return targets[position + delta] || null;
}

/** Where a jump left the list: the section, the scroll position it produced and the row that had the keyboard. */
export interface SectionJumpAnchor {
  decision: Decision;
  scrollTop: number;
  threadId: string | null;
}

export interface CurrentSectionInput {
  targets: readonly SectionJumpTarget[];
  offsets: ItemOffsets;
  scrollTop: number;
  viewportHeight: number;
  /** Height of a section header row. */
  headerHeight: number;
  /** List index of the focused / opened row, -1 when it is not in the list. */
  targetItemIndex: number;
  targetThreadId: string | null;
  anchor: SectionJumpAnchor | null;
}

export interface CurrentSection {
  decision: Decision | null;
  /** The list is already where a jump to this section would put it, so `[` goes to the previous section. */
  atStart: boolean;
  /**
   * The answer comes from the jump anchor. Once this is false the caller must
   * drop the anchor: scrolling away and back to the same position, or moving
   * focus away and back, must not bring an old jump back.
   */
  anchored: boolean;
}

/**
 * The group `[` / `]` continue from.
 *
 * 1. Right after a jump, the section jumped to. Near the end of the list its
 *    header cannot reach the top, so the position alone would name another
 *    section. This holds only while nothing moved: same scroll position, same
 *    focused row, and the header still at the top (or the list at its end).
 *    The first time it does not hold, the caller forgets the anchor.
 * 2. Else the section of the focused / opened row while that row is on screen.
 * 3. Else the section at the top of the list. A header within its own height
 *    of the top counts, so a sliver of the previous section does not win.
 */
export function resolveCurrentSection(input: CurrentSectionInput): CurrentSection {
  const { targets, offsets, scrollTop, viewportHeight, anchor } = input;
  if (targets.length === 0) return { decision: null, atStart: false, anchored: false };
  const headerTop = (target: SectionJumpTarget) => offsets.offsets[target.index] ?? 0;
  const maxScrollTop = Math.max(0, totalItemsHeight(offsets) - viewportHeight);

  const anchorTarget = anchor ? targets.find(target => target.decision === anchor.decision) : undefined;
  if (anchor && anchorTarget
    && Math.abs(scrollTop - anchor.scrollTop) < 1
    && anchor.threadId === input.targetThreadId
    && (Math.abs(headerTop(anchorTarget) - scrollTop) < 1 || scrollTop >= maxScrollTop - 1)) {
    return { decision: anchor.decision, atStart: true, anchored: true };
  }

  const index = input.targetItemIndex;
  const onScreen = index >= 0 && index < offsets.count
    && offsets.offsets[index] < scrollTop + viewportHeight
    && offsets.offsets[index + 1] > scrollTop;
  const probe = onScreen ? index : itemIndexAt(offsets, scrollTop + Math.max(0, input.headerHeight - 1));
  const target = targets[sectionPositionAt(targets, probe)];
  if (!target) return { decision: null, atStart: false, anchored: false };
  return { decision: target.decision, atStart: Math.abs(Math.min(headerTop(target), maxScrollTop) - scrollTop) < 1, anchored: false };
}
