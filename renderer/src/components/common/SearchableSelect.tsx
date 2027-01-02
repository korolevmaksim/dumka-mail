import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { filterSearchableOptions } from '../../../../shared/searchableOptions';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { cx } from '../ui';
import './menus.css';

interface SearchableSelectProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  className?: string;
}

const POPOVER_HEIGHT = 300;

export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = 'Search…',
  emptyLabel = 'No matches',
  className = '',
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const selectableOptions = useMemo(() => {
    if (!value || options.includes(value)) return options;
    return [value, ...options];
  }, [options, value]);

  const filteredOptions = useMemo(
    () => filterSearchableOptions(selectableOptions, query),
    [selectableOptions, query]
  );

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };
  useEscapeLayer(open, close);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active, query]);

  const toggle = () => {
    if (open) { setOpen(false); return; }
    const rect = triggerRef.current?.getBoundingClientRect();
    setUp(Boolean(rect && window.innerHeight - rect.bottom < POPOVER_HEIGHT && rect.top > window.innerHeight - rect.bottom));
    setQuery('');
    setActive(Math.max(0, selectableOptions.indexOf(value)));
    setOpen(true);
  };

  const pick = (nextValue: string) => {
    onChange(nextValue);
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && filteredOptions.length) {
      event.preventDefault();
      setActive(current => (current + (event.key === 'ArrowDown' ? 1 : -1) + filteredOptions.length) % filteredOptions.length);
    } else if (event.key === 'Enter' && filteredOptions[active] !== undefined) {
      event.preventDefault();
      pick(filteredOptions[active]);
    }
  };

  return (
    <div ref={rootRef} className={cx('select-root', className)}>
      <button ref={triggerRef} type="button" onClick={toggle} className="ui-input select-trigger"
        aria-haspopup="listbox" aria-expanded={open} title={value || undefined}>
        <span data-empty={value ? undefined : true}>{value || placeholder}</span>
        <ChevronDown aria-hidden="true" />
      </button>

      {open && (
        <div className="ui-pop menu-surface select-pop" data-up={up || undefined}>
          <div className="ui-search menu-input">
            <Search aria-hidden="true" />
            <input ref={inputRef} value={query} role="combobox" aria-expanded aria-controls={listId} aria-label={placeholder}
              aria-activedescendant={filteredOptions[active] !== undefined ? `${listId}-${active}` : undefined}
              onChange={event => { setQuery(event.target.value); setActive(0); }}
              onKeyDown={onKeyDown} placeholder={placeholder} autoComplete="off" spellCheck={false} />
          </div>
          <div ref={listRef} id={listId} role="listbox" aria-label={placeholder} className="menu-list">
            {filteredOptions.map((option, index) => (
              <button key={option} id={`${listId}-${index}`} type="button" role="option" tabIndex={-1}
                aria-selected={option === value} data-active={index === active || undefined} className="ui-menu-item" title={option}
                onMouseDown={event => event.preventDefault()} onMouseMove={() => setActive(index)} onClick={() => pick(option)}>
                <span className="menu-text">{option}</span>
                {option === value && <Check className="label-check" aria-hidden="true" />}
              </button>
            ))}
          </div>
          {filteredOptions.length === 0 && <p className="menu-note" role="status">{emptyLabel}</p>}
        </div>
      )}
    </div>
  );
}
