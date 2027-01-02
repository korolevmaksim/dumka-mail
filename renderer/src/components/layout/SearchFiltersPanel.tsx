import { useId } from 'react';
import { labelMatchesSearchQuery } from '../../../../shared/labels';
import { parseSearchQuery, type ParsedSearchQuery } from '../../../../shared/search';
import { searchDateDaysAgo, suggestSavedSearchName, updateSearchFilters } from '../../../../shared/searchFilters';
import { useAppStore } from '../../stores/AppStore';
import { Button, Segmented } from '../ui';
import { SavedSearches } from './search/SavedSearches';
import { SenderField } from './search/SenderField';
import { personName, useSearchPeople } from './search/useSearchPeople';

type Tri = 'any' | 'yes' | 'no';
const toTri = (value: boolean | undefined): Tri => (value === undefined ? 'any' : value ? 'yes' : 'no');
const fromTri = (value: Tri): boolean | undefined => (value === 'any' ? undefined : value === 'yes');
const dateValue = (value: string | undefined) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '');

const PERIODS = [{ days: 7, label: 'Past week' }, { days: 30, label: 'Past 30 days' }, { days: 365, label: 'Past year' }];

export function SearchFiltersPanel({ query, onChange, onDone, startSaving = false }: {
  query: string; onChange: (query: string) => void; onDone?: () => void; startSaving?: boolean;
}) {
  const { labelDefinitions } = useAppStore();
  const id = useId();
  const people = useSearchPeople(true);
  const parsed = parseSearchQuery(query);
  const set = (patch: Partial<ParsedSearchQuery>) => onChange(updateSearchFilters(query, patch));
  const label = parsed.label;
  const suggestedName = suggestSavedSearchName(query, {
    from: personName(people, parsed.from),
    label: label ? labelDefinitions.find(item => labelMatchesSearchQuery(item.id, label, [item]))?.name : null,
  });

  return (
    <div className="search-filters" onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.target.form) onDone?.();
    }}>
      <div className="search-filters-head">
        <h2>Filter mail</h2>
        <button type="button" className="ui-link" disabled={!query.trim()} onClick={() => onChange('')}>Clear search</button>
      </div>

      <div className="search-field">
        <label htmlFor={`${id}-from`}>From</label>
        <SenderField id={`${id}-from`} value={parsed.from || ''} people={people} onChange={from => set({ from: from || undefined })} />
      </div>

      <div className="search-field" role="group" aria-labelledby={`${id}-date`}>
        <span id={`${id}-date`}>Date</span>
        <div className="search-periods">
          {PERIODS.map(({ days, label: name }) => {
            const after = searchDateDaysAgo(days);
            const on = parsed.after === after && !parsed.before;
            return (
              <button key={days} type="button" className="ui-chip" aria-pressed={on}
                onClick={() => set({ after: on ? undefined : after, before: undefined })}>{name}</button>
            );
          })}
        </div>
        <div className="search-dates">
          <label><span className="ui-meta">Since</span>
            <input aria-label="From date" type="date" className="ui-input" value={dateValue(parsed.after)} max={dateValue(parsed.before) || undefined}
              onChange={event => set({ after: event.target.value || undefined })} /></label>
          <label><span className="ui-meta">Until</span>
            <input aria-label="Through date" type="date" className="ui-input" value={dateValue(parsed.before)} min={dateValue(parsed.after) || undefined}
              onChange={event => set({ before: event.target.value || undefined })} /></label>
        </div>
      </div>

      <div className="search-field">
        <span aria-hidden="true">Files</span>
        <Segmented<Tri> label="Files" value={toTri(parsed.hasAttachment)} onChange={value => set({ hasAttachment: fromTri(value) })}
          options={[{ value: 'any', label: 'Any' }, { value: 'yes', label: 'Has files' }, { value: 'no', label: 'No files' }]} />
      </div>

      <div className="search-field">
        <span aria-hidden="true">Status</span>
        <Segmented<Tri> label="Read status" value={toTri(parsed.isUnread)} onChange={value => set({ isUnread: fromTri(value) })}
          options={[{ value: 'any', label: 'All' }, { value: 'yes', label: 'Unread' }, { value: 'no', label: 'Read' }]} />
      </div>

      <SavedSearches query={query} suggestedName={suggestedName} startSaving={startSaving}
        onApply={next => { onChange(next); onDone?.(); }} />

      {onDone && <div className="search-filters-foot"><Button variant="primary" onClick={onDone}>Done</Button></div>}
    </div>
  );
}
