// Pure, dependency-free label helpers shared by the Electron main process and
// the React renderer. Keep this file free of Electron, Node, React, and DOM
// imports.

import type { ParsedSearchQuery } from './search';
import type { MailLabelDefinition, MailThread } from './types';

/** Default pill color, mirrors `Palette.accent` (`--accent` in renderer/src/index.css). */
const ACCENT_HEX = '#668FEA';

/**
 * Labels that are pure system noise and never worth showing as a row pill.
 *
 * Swift `MailLabel.hiddenRowLabels` hides INBOX + UNREAD; the Electron port also
 * drops SENT because it carries no triage signal in the inbox list.
 */
const HIDDEN_ROW_LABELS: ReadonlySet<string> = new Set(['INBOX', 'UNREAD', 'SENT']);

export interface LabelTreeNode {
  segment: string;
  fullName: string;
  depth: number;
  label?: MailLabelDefinition;
  children: LabelTreeNode[];
}

function normalizeSegment(value: string): string {
  return value.trim().replace(/^\/+|\/+$/g, '');
}

export function labelSegments(name: string): string[] {
  return name
    .split('/')
    .map(normalizeSegment)
    .filter(Boolean);
}

export function labelLeafName(name: string): string {
  const segments = labelSegments(name);
  return segments[segments.length - 1] || name.trim();
}

export function labelParentName(name: string): string {
  const segments = labelSegments(name);
  return segments.length > 1 ? segments.slice(0, -1).join('/') : '';
}

export function labelDefinitionsForAccount(
  labels: MailLabelDefinition[],
  accountId?: string | null,
): MailLabelDefinition[] {
  const normalizedAccountId = accountId?.trim().toLowerCase();
  if (!normalizedAccountId) return [];
  return labels.filter(label => label.accountId.trim().toLowerCase() === normalizedAccountId);
}

export function composeNestedLabelName(parentName: string, leafName: string): string {
  const leafSegments = labelSegments(leafName);
  if (leafSegments.length > 1) return leafSegments.join('/');
  const leaf = leafSegments[0] || '';
  const parent = labelSegments(parentName).join('/');
  return [parent, leaf].filter(Boolean).join('/');
}

export function isDescendantLabel(candidateName: string, parentName: string): boolean {
  const candidate = labelSegments(candidateName).join('/');
  const parent = labelSegments(parentName).join('/');
  return Boolean(parent) && candidate.startsWith(`${parent}/`);
}

/**
 * Human-readable name for a Gmail label id.
 * Custom nested Gmail labels use only their leaf segment in tight row pills.
 */
export function labelDisplayName(labelId: string): string {
  switch (labelId.toUpperCase()) {
    case 'CATEGORY_PROMOTIONS':
      return 'marketing';
    case 'CATEGORY_UPDATES':
      return 'updates';
    case 'CATEGORY_SOCIAL':
      return 'social';
    case 'CATEGORY_FORUMS':
      return 'forums';
    case 'CATEGORY_PRIMARY':
      return 'primary';
    case 'IMPORTANT':
      return 'important';
    case 'SENT':
      return 'sent';
    case 'UNREAD':
      return 'unread';
    default: {
      if (labelId.toUpperCase().startsWith('CATEGORY_')) {
        return labelId
          .slice('CATEGORY_'.length)
          .replace(/_/g, ' ')
          .toLowerCase();
      }
      return labelLeafName(labelId).replace(/_/g, ' ').toLowerCase();
    }
  }
}

function normalizedLabelSearchValue(value: string): string {
  return value.trim().replace(/_/g, ' ').replace(/\s+/g, ' ').toLowerCase();
}

function labelSearchCandidates(labelId: string, labels: MailLabelDefinition[], accountId?: string): string[] {
  const candidates = [
    labelId,
    labelDisplayName(labelId),
    labelLeafName(labelId),
  ];
  const categoryPrefix = 'CATEGORY_';
  if (labelId.toUpperCase().startsWith(categoryPrefix)) {
    candidates.push(labelId.slice(categoryPrefix.length));
  }

  const definition = labels.find(label =>
    label.id.toLowerCase() === labelId.toLowerCase()
    && (accountId === undefined || label.accountId === accountId)
  );
  if (definition) {
    candidates.push(
      definition.id,
      definition.name,
      labelDisplayName(definition.name),
      labelLeafName(definition.name),
    );
  }

  return candidates;
}

export function labelMatchesSearchQuery(
  labelId: string,
  query: string,
  labels: MailLabelDefinition[] = [],
  accountId?: string,
): boolean {
  const normalizedQuery = normalizedLabelSearchValue(query);
  if (!normalizedQuery) return false;

  return labelSearchCandidates(labelId, labels, accountId)
    .some(candidate => normalizedLabelSearchValue(candidate) === normalizedQuery);
}

export function threadMatchesLabelSearchQuery(
  thread: Pick<MailThread, 'accountId' | 'labelIds'>,
  query: string,
  labels: MailLabelDefinition[] = [],
): boolean {
  return thread.labelIds.some(labelId => labelMatchesSearchQuery(labelId, query, labels, thread.accountId));
}

/**
 * Stable pill background color (hex) for a label id. Matches by
 * case-insensitive substring to preserve the Swift original's behavior.
 */
export function pillColorHex(labelId: string): string {
  const id = labelId.toUpperCase();
  if (id.includes('PROMOTION')) return '#DB8059';
  if (id.includes('UPDATE')) return '#BD8C2E';
  if (id.includes('IMPORTANT')) return '#AD63CC';
  return ACCENT_HEX;
}

/**
 * Display priority for a normalized (uppercased) label id. Lower sorts first.
 */
function labelPriority(normalized: string): number {
  if (normalized === 'CATEGORY_PRIMARY') return 100;
  if (normalized.includes('IMPORTANT')) return 0;
  if (normalized.includes('PROMOTION')) return 1;
  if (normalized.includes('UPDATE')) return 2;
  if (normalized.includes('SOCIAL')) return 3;
  if (normalized.includes('FORUM')) return 4;
  if (normalized.startsWith('CATEGORY_')) return 5;
  return 6;
}

/**
 * Display-worthy labels for a thread row: drops system noise, dedupes
 * case-insensitively, and orders by display priority.
 */
export function threadRowLabelIds(labelIds: string[]): string[] {
  const seen = new Set<string>();
  const visible: string[] = [];

  for (const id of labelIds) {
    const normalized = id.toUpperCase();
    if (HIDDEN_ROW_LABELS.has(normalized)) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    visible.push(id);
  }

  return visible
    .map((id, index) => ({ id, index, priority: labelPriority(id.toUpperCase()) }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((entry) => entry.id);
}

export interface RowLabel {
  id: string;
  name: string;
  color: string;
}

export type LabelPresence = 'none' | 'some' | 'all';

export function labelPresenceInThreads(
  labelId: string,
  threads: Array<Pick<MailThread, 'labelIds'>>,
): LabelPresence {
  if (threads.length === 0) return 'none';

  let matchingThreads = 0;
  for (const thread of threads) {
    if (thread.labelIds.includes(labelId)) matchingThreads += 1;
  }

  if (matchingThreads === 0) return 'none';
  return matchingThreads === threads.length ? 'all' : 'some';
}

export function primaryRowLabel(thread: MailThread): RowLabel | null {
  const [id] = threadRowLabelIds(thread.labelIds);
  if (id === undefined) return null;
  return {
    id,
    name: labelDisplayName(id),
    color: pillColorHex(id),
  };
}

function sortNodes(nodes: LabelTreeNode[]): LabelTreeNode[] {
  return nodes
    .sort((a, b) => a.segment.localeCompare(b.segment, undefined, { sensitivity: 'base' }))
    .map(node => ({ ...node, children: sortNodes(node.children) }));
}

export function buildLabelTree(labels: MailLabelDefinition[]): LabelTreeNode[] {
  const roots: LabelTreeNode[] = [];
  const byFullName = new Map<string, LabelTreeNode>();

  for (const label of labels) {
    const segments = labelSegments(label.name);
    if (segments.length === 0) continue;
    let siblings = roots;
    let fullName = '';

    segments.forEach((segment, index) => {
      fullName = fullName ? `${fullName}/${segment}` : segment;
      let node = byFullName.get(fullName);
      if (!node) {
        node = { segment, fullName, depth: index, children: [] };
        byFullName.set(fullName, node);
        siblings.push(node);
      }
      if (index === segments.length - 1) {
        node.label = label;
      }
      siblings = node.children;
    });
  }

  return sortNodes(roots);
}

export function flattenLabelTree(nodes: LabelTreeNode[]): LabelTreeNode[] {
  const result: LabelTreeNode[] = [];
  for (const node of nodes) {
    result.push(node);
    result.push(...flattenLabelTree(node.children));
  }
  return result;
}

/** A tree from nodes that may be a tree or an already flattened list whose parents still carry their children. */
export function normalizeLabelTree(nodes: LabelTreeNode[]): LabelTreeNode[] {
  const nested = new Set(nodes.flatMap(node => flattenLabelTree(node.children).map(child => child.fullName)));
  return nested.size === 0 ? nodes : nodes.filter(node => !nested.has(node.fullName));
}

export function labelTreeNodeMatchesQuery(node: LabelTreeNode, query: string): boolean {
  const normalizedQuery = normalizedLabelSearchValue(query);
  if (!normalizedQuery) return true;
  return [node.segment, node.fullName, node.label?.name, node.label?.id]
    .filter((value): value is string => Boolean(value))
    .some(value => normalizedLabelSearchValue(value).includes(normalizedQuery));
}

export function filterLabelTree(nodes: LabelTreeNode[], query: string): LabelTreeNode[] {
  if (!normalizedLabelSearchValue(query)) return nodes;
  return nodes.flatMap(node => {
    const children = filterLabelTree(node.children, query);
    if (children.length > 0 || labelTreeNodeMatchesQuery(node, query)) {
      return [{ ...node, children }];
    }
    return [];
  });
}

export function selectableLabeledNodes(nodes: LabelTreeNode[]): LabelTreeNode[] {
  return flattenLabelTree(nodes).filter((node): node is LabelTreeNode & { label: MailLabelDefinition } => Boolean(node.label));
}

const LABEL_DOT_COLORS = ['#D9822B', '#3F9B6B', '#4A7FD4', '#B45AA0', '#8A6FD1', '#C9A227', '#2F9AA0', '#D0533F'];

/** The label's Gmail colour, else a stable one derived from its name. */
export function labelDotColor(label: Pick<MailLabelDefinition, 'name' | 'colorHex'>): string {
  if (label.colorHex && /^#[0-9a-f]{6}$/i.test(label.colorHex)) return label.colorHex;
  let hash = 7;
  for (const char of label.name.toLowerCase()) hash = (hash * 31 + (char.codePointAt(0) || 0)) >>> 0;
  return LABEL_DOT_COLORS[hash % LABEL_DOT_COLORS.length];
}

/** Search that lists the conversations carrying this label. */
export function labelSearchQuery(label: Pick<MailLabelDefinition, 'name'>): string {
  return `label:"${label.name.replace(/"/g, '""')}"`;
}

/** Labels the person made, as shown in navigation. */
export function browsableLabels(labels: readonly MailLabelDefinition[], hiddenName = ''): MailLabelDefinition[] {
  return labels.filter(label => label.type === 'user' && label.labelListVisibility !== 'labelHide'
    && label.name.trim().toLowerCase() !== hiddenName.toLowerCase());
}

/** The person's own labels on a conversation, with their real names. */
export function userLabelsOfThread(thread: Pick<MailThread, 'accountId' | 'labelIds'>, labels: readonly MailLabelDefinition[], hiddenName = ''): MailLabelDefinition[] {
  if (labels.length === 0) return [];
  const account = thread.accountId.trim().toLowerCase();
  return browsableLabels(labels, hiddenName).filter(label => label.accountId.trim().toLowerCase() === account && thread.labelIds.includes(label.id));
}

/** The label a query browses when the query is nothing but `label:"…"`. */
export function browsedLabel(parsed: ParsedSearchQuery, labels: readonly MailLabelDefinition[]): MailLabelDefinition | null {
  if (!parsed.label) return null;
  for (const [key, value] of Object.entries(parsed)) {
    if (key === 'label' || value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    return null;
  }
  const wanted = normalizedLabelSearchValue(parsed.label);
  return browsableLabels(labels).find(label => normalizedLabelSearchValue(label.name) === wanted) || null;
}
