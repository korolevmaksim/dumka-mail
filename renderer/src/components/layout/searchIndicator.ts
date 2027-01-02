import type { MailSearchState } from '../../stores/mailSearchStatus';

export type SearchIndicatorKind = 'none' | 'searching' | 'complete' | 'error';

export interface SearchIndicatorInput {
  draftQuery: string;
  committedQuery: string;
  searchState: MailSearchState;
}

export interface SearchIndicatorState {
  kind: SearchIndicatorKind;
  label: string;
  title?: string;
}

function compactCount(value: number): string {
  return value >= 1000 ? `${Math.round(value / 1000)}k` : String(value);
}

export function getSearchIndicatorState({
  draftQuery,
  committedQuery,
  searchState,
}: SearchIndicatorInput): SearchIndicatorState {
  if (draftQuery !== committedQuery || searchState.phase === 'searching') {
    return { kind: 'searching', label: 'Searching' };
  }

  if (searchState.phase === 'complete') {
    switch (searchState.semantic) {
      case 'pending':
        return { kind: 'searching', label: 'Looking for related mail with AI' };
      case 'error':
        return { kind: 'error', label: 'AI search is unavailable. Showing exact matches.', title: searchState.errorMessage };
      case 'applied': {
        const coverage = searchState.coverage;
        if (coverage && coverage.scanned < coverage.totalIndexed) {
          return { kind: 'complete', label: `AI searched ${compactCount(coverage.scanned)} of ${compactCount(coverage.totalIndexed)} messages` };
        }
        return { kind: 'complete', label: 'Search complete, including related mail found by AI' };
      }
      case 'off':
        return { kind: 'complete', label: 'Search complete' };
      default: {
        const never: never = searchState.semantic;
        return never;
      }
    }
  }

  return { kind: 'none', label: '' };
}
