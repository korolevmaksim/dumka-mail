import { formatDay } from './dateFormat';
import { parseSearchQuery, searchDateBoundaryMs, type ParsedSearchQuery } from './search';
import type { SavedMailSearch } from './productivity';

function quoted(value: string): string { return `"${value.replace(/"/g, '""')}"`; }
/** Quotes only where the parser needs them, so the field stays readable. */
function operand(value: string): string { return /[\s"]/.test(value) ? quoted(value) : value; }
function phrase(value: string): string { return /[":]/.test(value) ? quoted(value) : value; }

export function serializeSearchQuery(parsed: ParsedSearchQuery): string {
  return [
    parsed.from ? `from:${operand(parsed.from)}` : '',
    parsed.domain ? `domain:${operand(parsed.domain)}` : '',
    parsed.hasAttachment === undefined ? '' : `has:${parsed.hasAttachment ? 'attachment' : 'noattachment'}`,
    parsed.isUnread === undefined ? '' : `is:${parsed.isUnread ? 'unread' : 'read'}`,
    parsed.label ? `label:${operand(parsed.label)}` : '',
    parsed.inSplit ? `in:${operand(parsed.inSplit)}` : '',
    parsed.after ? `after:${parsed.after}` : '', parsed.before ? `before:${parsed.before}` : '',
    ...parsed.textTerms.map(phrase),
  ].filter(Boolean).join(' ');
}
export function updateSearchFilters(query: string, patch: Partial<ParsedSearchQuery>): string {
  return serializeSearchQuery({ ...parseSearchQuery(query), ...patch });
}

/** The `YYYY-MM-DD` value `days` before `now`. */
export function searchDateDaysAgo(days: number, now = new Date()): string {
  const date = new Date(now);
  date.setDate(date.getDate() - days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function resolveSavedSearch(saved: SavedMailSearch, now = new Date()): string {
  if (saved.period === 'fixed') return saved.query;
  return updateSearchFilters(saved.query, { after: searchDateDaysAgo(30, now), before: undefined });
}

export type SearchFilterKey = Exclude<keyof ParsedSearchQuery, 'textTerms'>;

export interface SearchFilterChip { key: SearchFilterKey; label: string; remove: string }

function dayLabel(value: string, now: Date): string {
  const at = searchDateBoundaryMs(value, 'start');
  return at === null ? value : formatDay(at, now);
}

/** The filters of a query in words. `names` resolves an address or label to what people call it. */
export function searchFilterChips(
  parsed: ParsedSearchQuery,
  names: { from?: string | null; label?: string | null } = {},
  now = new Date(),
): SearchFilterChip[] {
  const chips: SearchFilterChip[] = [];
  if (parsed.from) chips.push({ key: 'from', label: `From: ${names.from || parsed.from}`, remove: 'Remove sender filter' });
  if (parsed.domain) chips.push({ key: 'domain', label: `Domain: ${parsed.domain}`, remove: 'Remove domain filter' });
  if (parsed.hasAttachment !== undefined) chips.push({ key: 'hasAttachment', label: parsed.hasAttachment ? 'Has files' : 'No files', remove: 'Remove file filter' });
  if (parsed.isUnread !== undefined) chips.push({ key: 'isUnread', label: parsed.isUnread ? 'Unread' : 'Read', remove: 'Remove read status filter' });
  if (parsed.label) chips.push({ key: 'label', label: `Label: ${names.label || parsed.label.toLowerCase()}`, remove: 'Remove label filter' });
  if (parsed.inSplit) chips.push({ key: 'inSplit', label: `In: ${parsed.inSplit}`, remove: 'Remove mailbox filter' });
  if (parsed.after) {
    const label = !parsed.before && parsed.after === searchDateDaysAgo(7, now) ? 'Past week'
      : !parsed.before && parsed.after === searchDateDaysAgo(30, now) ? 'Past 30 days'
        : `Since ${dayLabel(parsed.after, now)}`;
    chips.push({ key: 'after', label, remove: 'Remove start date filter' });
  }
  if (parsed.before) chips.push({ key: 'before', label: `Until ${dayLabel(parsed.before, now)}`, remove: 'Remove end date filter' });
  return chips;
}

export function removeSearchFilter(query: string, key: SearchFilterKey): string {
  return updateSearchFilters(query, { [key]: undefined });
}

/** A readable default name for saving this query. */
export function suggestSavedSearchName(query: string, names: { from?: string | null; label?: string | null } = {}, now = new Date()): string {
  const parsed = parseSearchQuery(query);
  const parts = [...parsed.textTerms, ...searchFilterChips(parsed, names, now).map(chip => chip.label)];
  return parts.join(', ').slice(0, 120);
}
