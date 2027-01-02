import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ComposePopover } from './ComposePopover';
import { Users, X } from 'lucide-react';
import { Avatar } from '../ui';
import type { EmailAddressSuggestion, Recipient } from '../../../../shared/types';
import { filterEmailSuggestions, isValidEmail } from '../../../../shared/compose';

interface RecipientFieldProps {
  label: string;
  recipients: Recipient[];
  variant?: 'compose' | 'form';
  placeholder?: string;
  autoFocus?: boolean;
  suggestions?: EmailAddressSuggestion[];
  excludedEmails?: string[];
  onChange: (recipients: Recipient[]) => void;
  /** The label stays the accessible name only. */
  hideLabel?: boolean;
}

function recipientKey(email: string): string {
  return email.trim().toLowerCase();
}

function parseRecipientInput(input: string): Recipient[] {
  return input
    .split(/[,\s;]+/)
    .map(value => value.trim())
    .filter(Boolean)
    .map(email => ({ name: '', email }));
}

function mergeRecipients(existing: Recipient[], additions: Recipient[]): Recipient[] {
  const seen = new Set<string>();
  const merged: Recipient[] = [];
  for (const recipient of [...existing, ...additions]) {
    const email = recipient.email.trim();
    if (!email) continue;
    const key = recipientKey(email);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ name: recipient.name.trim(), email });
  }
  return merged;
}

export function RecipientField({
  label,
  recipients,
  variant = 'compose',
  placeholder,
  autoFocus,
  suggestions = [],
  excludedEmails = [],
  onChange,
  hideLabel = false,
}: RecipientFieldProps) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [inputValue, setInputValue] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const filteredSuggestions = useMemo(
    () => filterEmailSuggestions(suggestions, inputValue, {
      existingRecipients: recipients,
      excludedEmails,
      limit: 8,
    }),
    [excludedEmails, inputValue, recipients, suggestions],
  );
  const visibleSuggestions = suggestionsOpen ? filteredSuggestions : [];
  useEscapeLayer(visibleSuggestions.length > 0, () => setSuggestionsOpen(false));
  const isFormField = variant === 'form';

  useEffect(() => {
    setHighlightedIndex(0);
  }, [inputValue, suggestions]);

  useEffect(() => {
    if (highlightedIndex >= visibleSuggestions.length) {
      setHighlightedIndex(Math.max(0, visibleSuggestions.length - 1));
    }
  }, [highlightedIndex, visibleSuggestions.length]);

  useEffect(() => {
    listRef.current?.children[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex]);

  const commitInput = () => {
    const additions = parseRecipientInput(inputValue);
    if (additions.length === 0) return;
    onChange(mergeRecipients(recipients, additions));
    setInputValue('');
    setSuggestionsOpen(false);
  };

  const commitSuggestion = (suggestion: EmailAddressSuggestion) => {
    const additions = suggestion.kind === 'group' && suggestion.members?.length
      ? suggestion.members
      : [{ name: suggestion.name, email: suggestion.email }];
    onChange(mergeRecipients(recipients, additions));
    setInputValue('');
    setSuggestionsOpen(false);
  };

  return (
    <div className={isFormField
      ? 'rounded-md border border-[var(--border)] bg-[var(--app-bg)] px-2 py-1.5 text-[calc(12px*var(--font-scale))] focus-within:border-[var(--accent)]'
      : 'compose-field compose-addresses'}>
      {!hideLabel && (
        <span className={isFormField ? 'mb-1 block text-[calc(11px*var(--font-scale))] font-semibold text-[var(--text-tertiary)]' : 'compose-field-label'}>{label}</span>
      )}
      <div className={isFormField ? 'flex min-w-0 flex-1 flex-wrap items-center gap-1.5 min-h-[28px]' : 'compose-recipient-list'}>
        {recipients.map((recipient) => {
          const valid = isValidEmail(recipient.email.trim());
          const name = valid && recipient.name?.trim() ? recipient.name.trim() : '';
          if (isFormField) {
            // The calendar styles this variant itself.
            return (
              <span key={recipient.email} title={valid ? recipient.email : `Invalid address: ${recipient.email}`}
                className={`compose-recipient inline-flex max-w-[min(100%,240px)] items-center gap-1 rounded-md border px-2 py-1 text-[calc(12px*var(--font-scale))] ${
                  valid ? 'border-[var(--border)] bg-[var(--raised-surface)] text-[var(--text-primary)]' : 'border-[var(--danger)]/50 bg-[var(--danger)]/10 text-[var(--danger-solid)]'}`}>
                <span className="truncate">{recipient.name || recipient.email}</span>
                <button type="button" onClick={() => onChange(recipients.filter(item => item.email !== recipient.email))}
                  className="rounded p-0.5 text-current opacity-60 hover:bg-[var(--hover-row)] hover:opacity-100"
                  aria-label={`Remove ${recipient.email}`} title={`Remove ${recipient.email}`}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          }
          return (
            <span key={recipient.email} className="compose-pill compose-recipient" data-invalid={!valid || undefined}
              title={!valid ? `Invalid address: ${recipient.email}` : name ? `${name} <${recipient.email}>` : recipient.email}>
              {valid ? <Avatar name={name || recipient.email} seed={recipient.email} size={18} /> : null}
              <span className="truncate">{name || recipient.email}</span>
              <button
                type="button"
                onClick={() => onChange(recipients.filter(item => item.email !== recipient.email))}
                aria-label={`Remove ${recipient.email}`}
                title={`Remove ${recipient.email}`}
              >
                <X aria-hidden="true" />
              </button>
            </span>
          );
        })}
        <div className={isFormField ? 'relative min-w-[min(100%,150px)] flex-1' : 'compose-recipient-input'}>
          <input
            autoFocus={autoFocus}
            value={inputValue}
            placeholder={recipients.length === 0 ? placeholder : ''}
            onFocus={() => setSuggestionsOpen(true)}
            onBlur={() => {
              commitInput();
              setSuggestionsOpen(false);
            }}
            onChange={(event) => {
              setInputValue(event.currentTarget.value);
              setSuggestionsOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                // ⌘↩ sends: an address still being typed belongs to the message.
                commitInput();
                return;
              }
              if (visibleSuggestions.length > 0 && event.key === 'ArrowDown') {
                event.preventDefault();
                setHighlightedIndex(index => Math.min(index + 1, visibleSuggestions.length - 1));
                return;
              }
              if (visibleSuggestions.length > 0 && event.key === 'ArrowUp') {
                event.preventDefault();
                setHighlightedIndex(index => Math.max(index - 1, 0));
                return;
              }
              if (event.key === 'Escape' && visibleSuggestions.length > 0) {
                event.preventDefault();
                event.stopPropagation();
                setSuggestionsOpen(false);
                return;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                const highlighted = visibleSuggestions[highlightedIndex];
                if (highlighted) {
                  event.preventDefault();
                  commitSuggestion(highlighted);
                  return;
                }
              }
              if (event.key === 'Enter' || event.key === ',' || event.key === ';' || event.key === 'Tab') {
                const hasValue = inputValue.trim().length > 0;
                if (hasValue) {
                  event.preventDefault();
                  commitInput();
                }
              } else if (event.key === 'Backspace' && inputValue === '' && recipients.length > 0) {
                onChange(recipients.slice(0, -1));
              }
            }}
            role="combobox"
            aria-label={label}
            aria-controls={visibleSuggestions.length ? listId : undefined}
            aria-activedescendant={visibleSuggestions[highlightedIndex] ? `${listId}-${highlightedIndex}` : undefined}
            aria-autocomplete="list"
            aria-expanded={visibleSuggestions.length > 0}
            className={isFormField ? 'w-full bg-transparent py-1 text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)]' : undefined}
            
          />
          {visibleSuggestions.length > 0 && (
            <ComposePopover suggestions onClose={() => setSuggestionsOpen(false)}>
              <div role="listbox" id={listId} ref={listRef} aria-label={`${label} suggestions`} className="compose-options">
                {visibleSuggestions.map((suggestion, index) => {
                  const isHighlighted = index === highlightedIndex;
                  const primaryLabel = suggestion.name || suggestion.email;
                  const isGroup = suggestion.kind === 'group';
                  const subtitle = isGroup
                    ? suggestion.subtitle || `${suggestion.members?.length || suggestion.sourceCount} contacts`
                    : suggestion.name
                      ? suggestion.email
                      : suggestion.subtitle;
                  const origin = isGroup ? 'Group' : suggestion.kind === 'contact' ? 'Contact' : 'From mail';
                  return (
                    <button
                      key={isGroup ? `group:${suggestion.groupId || suggestion.name}` : suggestion.email}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      id={`${listId}-${index}`}
                      aria-selected={isHighlighted}
                      data-active={isHighlighted || undefined}
                      title={isGroup ? `Add ${primaryLabel}` : suggestion.name ? `${suggestion.name} <${suggestion.email}>` : suggestion.email}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => commitSuggestion(suggestion)}
                      className="ui-menu-item"
                    >
                      {isGroup ? <Users aria-hidden="true" /> : <Avatar name={primaryLabel} seed={suggestion.email} size={22} />}
                      <span className="compose-option-text">
                        <span className="truncate">{primaryLabel}</span>
                        {subtitle && <span className="ui-meta truncate">{subtitle}</span>}
                      </span>
                      {/* Where the suggestion comes from, in words (a bare message count read as noise). */}
                      <span className="ui-meta shrink-0"
                        title={!isGroup && suggestion.kind !== 'contact' && suggestion.sourceCount ? `Seen in ${suggestion.sourceCount} ${suggestion.sourceCount === 1 ? 'message' : 'messages'}` : undefined}>
                        {origin}
                      </span>
                    </button>
                  );
                })}
              </div>
            </ComposePopover>
          )}
        </div>
      </div>
    </div>
  );
}
