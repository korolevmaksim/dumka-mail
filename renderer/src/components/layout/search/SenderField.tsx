import { useEffect, useId, useState } from 'react';
import { matchSearchPeople, type SearchPerson } from '../../../../../shared/searchPeople';
import { Avatar } from '../../ui';

/** The sender filter. Keeps what is typed (spaces, capitals) while the query holds its normalized form. */
export function SenderField({ id, value, people, onChange }: {
  id: string; value: string; people: readonly SearchPerson[]; onChange: (value: string) => void;
}) {
  const listId = useId();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  useEffect(() => {
    setText(current => (current.trim().toLowerCase() === value ? current : value));
  }, [value]);

  const matches = open ? matchSearchPeople(people, text, 4).filter(person => person.email !== value) : [];
  const change = (next: string) => { setText(next); onChange(next.trim()); };
  const pick = (person: SearchPerson) => { change(person.email); setOpen(false); setActive(-1); };

  return (
    <div className="search-sender">
      <input id={id} className="ui-input" value={text} placeholder="Name or email" autoComplete="off" spellCheck={false}
        role="combobox" aria-autocomplete="list" aria-expanded={matches.length > 0} aria-controls={matches.length ? listId : undefined}
        aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
        onChange={event => { change(event.target.value); setOpen(true); setActive(-1); }}
        onBlur={() => setOpen(false)}
        onKeyDown={event => {
          if (!matches.length) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            setActive(current => (current < 0 && delta < 0 ? matches.length - 1 : (current + delta + matches.length) % matches.length));
          } else if (event.key === 'Enter' && matches[active]) {
            event.preventDefault();
            event.stopPropagation();
            pick(matches[active]);
          }
        }} />
      {matches.length > 0 && (
        <div id={listId} role="listbox" aria-label="Suggested senders" className="search-sender-list">
          {matches.map((person, index) => (
            <button key={person.email} id={`${listId}-${index}`} type="button" role="option" tabIndex={-1}
              aria-selected={index === active} data-active={index === active || undefined} className="ui-menu-item"
              onMouseDown={event => event.preventDefault()} onClick={() => pick(person)}>
              <Avatar name={person.name} seed={person.email} size={22} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{person.name}</span>
                {person.name !== person.email && <span className="ui-meta block truncate">{person.email}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
