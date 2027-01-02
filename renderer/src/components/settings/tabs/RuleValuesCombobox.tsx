import { useEffect, useId, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { EmailAddressSuggestion, Recipient } from '../../../../../shared/types';
import { filterEmailSuggestions } from '../../../../../shared/compose';
import { normalizeRuleValues, parseRuleValueInput } from '../../../../../shared/classificationRules';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { IconButton } from '../../ui';

interface RuleValuesComboboxProps {
  values: string[];
  inputValue: string;
  suggestions: EmailAddressSuggestion[];
  suggestionsLoading: boolean;
  onChange: (values: string[]) => void;
  onInputChange: (value: string) => void;
}

function suggestionRecipients(values: string[]): Recipient[] {
  return values.map(email => ({ name: '', email }));
}

export function RuleValuesCombobox({
  values,
  inputValue,
  suggestions,
  suggestionsLoading,
  onChange,
  onInputChange,
}: RuleValuesComboboxProps) {
  const generatedId = useId().replace(/:/g, '');
  const inputId = `classification-values-${generatedId}`;
  const helpId = `${inputId}-help`;
  const listboxId = `${inputId}-listbox`;
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const addressSuggestions = useMemo(
    () => suggestions.filter(suggestion => suggestion.kind !== 'group'),
    [suggestions],
  );
  const filteredSuggestions = useMemo(
    () => filterEmailSuggestions(addressSuggestions, inputValue, {
      existingRecipients: suggestionRecipients(values),
      limit: 8,
    }),
    [addressSuggestions, inputValue, values],
  );
  const visibleSuggestions = suggestionsOpen ? filteredSuggestions : [];
  const activeOptionId = visibleSuggestions[highlightedIndex]
    ? `${listboxId}-option-${highlightedIndex}`
    : undefined;

  useEffect(() => {
    setHighlightedIndex(0);
  }, [inputValue, suggestions]);

  useEffect(() => {
    if (highlightedIndex >= visibleSuggestions.length) {
      setHighlightedIndex(Math.max(0, visibleSuggestions.length - 1));
    }
  }, [highlightedIndex, visibleSuggestions.length]);

  const addValues = (additions: string[]) => {
    onChange(normalizeRuleValues('from', '', [...values, ...additions]));
  };

  const commitInput = () => {
    const additions = parseRuleValueInput(inputValue);
    if (additions.length === 0) return;
    addValues(additions);
    onInputChange('');
    setSuggestionsOpen(false);
  };

  const commitSuggestion = (suggestion: EmailAddressSuggestion) => {
    addValues([suggestion.email]);
    onInputChange('');
    setSuggestionsOpen(false);
  };

  useEscapeLayer(visibleSuggestions.length > 0, () => setSuggestionsOpen(false));

  return (
    <div className="st-field">
      <label htmlFor={inputId} className="st-field-label">People or addresses</label>
      <div className="ui-input st-tokens">
        {values.map(value => (
          <span key={value.toLowerCase()} className="ui-tag">
            <span className="truncate">{value}</span>
            <IconButton icon={X} size="sm" label={`Remove ${value}`} onClick={() => onChange(values.filter(item => item !== value))} />
          </span>
        ))}
        <input
          id={inputId}
          value={inputValue}
          placeholder={values.length === 0 ? 'Search people or type an address' : 'Add another'}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={visibleSuggestions.length > 0}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-describedby={helpId}
          onFocus={() => setSuggestionsOpen(true)}
          onBlur={() => {
            commitInput();
            setSuggestionsOpen(false);
          }}
          onChange={event => {
            onInputChange(event.currentTarget.value);
            setSuggestionsOpen(true);
          }}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' && filteredSuggestions.length > 0) {
              event.preventDefault();
              setSuggestionsOpen(true);
              setHighlightedIndex(index => suggestionsOpen
                ? Math.min(index + 1, filteredSuggestions.length - 1)
                : 0);
              return;
            }
            if (event.key === 'ArrowUp' && filteredSuggestions.length > 0) {
              event.preventDefault();
              setSuggestionsOpen(true);
              setHighlightedIndex(index => suggestionsOpen
                ? Math.max(index - 1, 0)
                : filteredSuggestions.length - 1);
              return;
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              const highlighted = visibleSuggestions[highlightedIndex];
              if (highlighted) commitSuggestion(highlighted);
              else commitInput();
              return;
            }
            if ((event.key === ',' || event.key === ';') && inputValue.trim()) {
              event.preventDefault();
              commitInput();
              return;
            }
            if (event.key === 'Backspace' && !inputValue && values.length > 0) {
              onChange(values.slice(0, -1));
            }
          }}
          spellCheck={false}
        />
      </div>

      <div
        id={listboxId}
        role="listbox"
        aria-label="Email suggestions"
        hidden={visibleSuggestions.length === 0}
        className="st-listbox"
      >
        {visibleSuggestions.map((suggestion, index) => {
          const highlighted = index === highlightedIndex;
          return (
            <button key={suggestion.email.toLowerCase()} id={`${listboxId}-option-${index}`} type="button" role="option" tabIndex={-1}
              aria-selected={highlighted} data-active={highlighted || undefined} className="ui-menu-item"
              onMouseEnter={() => setHighlightedIndex(index)}
              onMouseDown={event => { event.preventDefault(); commitSuggestion(suggestion); }}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{suggestion.name || suggestion.email}</span>
                {suggestion.name && <span className="ui-meta block truncate">{suggestion.email}</span>}
              </span>
              <span className="ui-meta shrink-0">{suggestion.kind === 'contact' ? 'Contact' : 'From mail'}</span>
            </button>
          );
        })}
      </div>
      <p id={helpId} className="st-desc">
        {suggestionsLoading ? 'Loading contacts…' : 'Pick a suggestion or type a name, part of an address, or a full address. Any of them can match.'}
      </p>
    </div>
  );
}
