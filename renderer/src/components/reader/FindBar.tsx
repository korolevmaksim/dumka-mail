import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { cx, IconButton } from '../ui';

export interface FindBarProps {
  id: string;
  label: string;
  query: string;
  count: number;
  index: number;
  onQuery: (query: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  className?: string;
}

export function FindBar({ id, label, query, count, index, onQuery, onNext, onPrev, onClose, className }: FindBarProps) {
  return (
    <div className={cx('ui-pop reader-find print-hidden', className)} role="search" aria-label={label}>
      <Search aria-hidden="true" />
      <input id={id} type="text" placeholder={`${label}…`} aria-label={label} value={query} onChange={event => onQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (event.shiftKey) onPrev();
          else onNext();
        }} />
      {query && <span className="ui-meta" role="status">{count > 0 ? `${index + 1} of ${count}` : 'No matches'}</span>}
      <IconButton icon={ChevronUp} size="sm" label="Previous match" title="Previous match (⇧↩)" disabled={count === 0} onClick={onPrev} />
      <IconButton icon={ChevronDown} size="sm" label="Next match" title="Next match (↩)" disabled={count === 0} onClick={onNext} />
      <IconButton icon={X} size="sm" label="Close find" title="Close find (Esc)" onClick={onClose} />
    </div>
  );
}
