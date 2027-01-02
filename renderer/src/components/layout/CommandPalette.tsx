import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { DEFAULT_COMMAND_GROUP_ORDER, groupRankedCommands, rankCommands } from '../../../../shared/commandPalette';
import { Kbd } from '../ui';
import { buildPaletteCommands, paletteTarget, type PaletteCommandWithAction, type PaletteHandlers } from './commands/paletteCommands';
import { isAICommand, paletteIcon } from './commands/paletteIcons';
import { withPaletteSearch } from './commands/paletteSearch';
import './commands/commands.css';

export type { PaletteCommandWithAction } from './commands/paletteCommands';

interface CommandPaletteProps extends PaletteHandlers {
  isOpen: boolean;
  onClose: () => void;
  /** Commands of surfaces the palette does not know (activity, files, …). Shown after its own in each group. */
  extraCommands?: readonly PaletteCommandWithAction[];
}

const optionId = (commandId: string) => `palette-option-${commandId.replace(/\s+/g, '-')}`;

export function CommandPalette({ isOpen, ...props }: CommandPaletteProps) {
  return isOpen ? <OpenPalette {...props} /> : null;
}

function OpenPalette({ onClose, extraCommands = [], ...handlers }: Omit<CommandPaletteProps, 'isOpen'>) {
  const store = useAppStore();
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRowRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onClose);
  useDialogFocus(dialogRef, inputRef, onClose);

  const target = paletteTarget(store);
  const searching = Boolean(query.trim());
  const commands = [...buildPaletteCommands(store, handlers), ...extraCommands];
  const ranked = searching
    ? withPaletteSearch(store, query, rankCommands(query, commands))
    : rankCommands('', commands.filter(command => !command.searchOnly));
  const sections = groupRankedCommands(ranked, searching ? undefined : DEFAULT_COMMAND_GROUP_ORDER);
  // Visual / keyboard order follows grouped sections so ↑↓ matches the list.
  const ordered = sections.flatMap(section => section.commands);
  const active = ordered.find(command => command.id === activeId) ?? ordered[0];

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [active?.id]);

  const run = (command: PaletteCommandWithAction | undefined) => {
    if (!command) return;
    onClose();
    // After the palette has closed and given the focus back, so whatever the
    // command opens (an editor, a menu, Ask Dumka) keeps the focus it takes.
    window.setTimeout(command.action, 0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Nothing typed here may reach the mailbox shortcuts: by the time the
    // event gets to the window the palette can already be closed.
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyK' || event.key === 'k')) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!active) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveId(ordered[(ordered.indexOf(active) + step + ordered.length) % ordered.length].id);
      return;
    }
    // Enter on Esc presses that button.
    if (event.key === 'Enter' && event.target === inputRef.current) {
      event.preventDefault();
      if (!event.repeat && !event.metaKey && !event.ctrlKey) run(active);
    }
  };

  return (
    <div className="ui-scrim palette-scrim" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="ui-dialog palette"
        onClick={event => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="palette-search">
          <Search aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Type a command or search"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="command-palette-results"
            aria-activedescendant={active ? optionId(active.id) : undefined}
            placeholder="Type a command or search…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={event => {
              setQuery(event.target.value);
              setActiveId(null);
            }}
          />
          <button type="button" className="ui-kbd" aria-label="Close the command palette" title="Close" onClick={onClose}>Esc</button>
        </div>

        <div id="command-palette-results" role="listbox" aria-label="Commands" className="palette-results">
          {sections.map(section => (
            <div key={section.group} role="group" aria-label={section.label}>
              <div className="ui-menu-label" aria-hidden="true">{section.label}</div>
              {section.commands.map(command => {
                const Icon = paletteIcon(command);
                const isActive = command === active;
                return (
                  <button
                    key={command.id}
                    id={optionId(command.id)}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    className="ui-menu-item"
                    data-tone={isAICommand(command) ? 'ai' : undefined}
                    data-active={isActive || undefined}
                    aria-selected={isActive}
                    ref={isActive ? activeRowRef : undefined}
                    // Moving, not entering: scrolling by keyboard slides rows under a resting pointer.
                    onMouseMove={() => { if (!isActive) setActiveId(command.id); }}
                    onClick={() => run(command)}
                  >
                    <Icon aria-hidden="true" />
                    <span className="palette-title">{command.title}</span>
                    {command.subtitle && <span className="ui-meta palette-subtitle">{command.subtitle}</span>}
                    {command.shortcut && <kbd aria-hidden="true">{command.shortcut}</kbd>}
                  </button>
                );
              })}
            </div>
          ))}
          {ordered.length === 0 && <p role="status" className="palette-empty">No commands found. Try “snooze” or “calendar”.</p>}
        </div>

        <footer>
          <span title={target?.subject}>{target ? target.subject.trim() || '(no subject)' : 'No conversation selected'}</span>
          <span className="palette-keys" aria-hidden="true"><Kbd>↑↓</Kbd> Choose <Kbd>↵</Kbd> Run</span>
        </footer>
      </div>
    </div>
  );
}
