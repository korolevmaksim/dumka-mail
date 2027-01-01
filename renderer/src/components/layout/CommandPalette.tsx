import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Archive, ArrowRight, CalendarDays, CalendarPlus, Clock, Command, ContactRound, CornerDownLeft, CornerUpLeft, Keyboard, Mail, MailOpen,
  Navigation, OctagonAlert, PenLine, RefreshCw, Search, Settings2, Sparkles, SunMoon, Tag, Trash2, Undo2, VolumeX,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { MAILBOX_VIEW_ORDER } from '../../../../shared/mailboxNavigation';
import { DEFAULT_COMMAND_GROUP_ORDER, groupRankedCommands, rankCommands } from '../../../../shared/commandPalette';
import { MAILBOX_ICONS } from '../mailbox/mailboxIcons';
import { buildPaletteCommands, paletteTarget, type PaletteCommandWithAction, type PaletteHandlers } from './commands/paletteCommands';
import './commands/commands.css';

export type { PaletteCommandWithAction } from './commands/paletteCommands';

interface CommandPaletteProps extends PaletteHandlers {
  isOpen: boolean;
  onClose: () => void;
  /** Commands of surfaces the palette does not know (activity, files, …). Shown after its own in each group. */
  extraCommands?: readonly PaletteCommandWithAction[];
}

const ICONS: Record<string, LucideIcon> = {
  ...Object.fromEntries(MAILBOX_VIEW_ORDER.map(view => [`open-mailbox-${view}`, MAILBOX_ICONS[view]])),
  'open-calendar': CalendarDays, 'search-mail': Search,
  'mark-done': Archive, 'archive-clear-section': Archive, 'mark-read': MailOpen, 'mark-unread': Mail, 'move-trash': Trash2,
  'move-spam': OctagonAlert, 'ignore-thread': VolumeX, 'set-reminder': Clock, 'remind-later-section': Clock, 'move-to-section': Tag,
  'accept-invitation': CalendarDays, 'decline-invitation': CalendarDays, 'undo-last-action': Undo2,
  reply: CornerUpLeft, 'create-calendar-event-from-thread': CalendarPlus,
  'open-contacts': ContactRound, 'open-labels': Tag, 'keyboard-shortcuts': Keyboard, 'toggle-theme': SunMoon,
  navigation: Navigation, mail: Mail, compose: PenLine, ai: Sparkles, sync: RefreshCw, settings: Settings2,
};

const optionId = (commandId: string) => `palette-option-${commandId}`;

export function CommandPalette({ isOpen, ...props }: CommandPaletteProps) {
  return isOpen ? <OpenPalette {...props} /> : null;
}

function OpenPalette({ onClose, extraCommands = [], ...handlers }: Omit<CommandPaletteProps, 'isOpen'>) {
  const store = useAppStore();
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRowRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onClose);
  useDialogFocus(dialogRef, inputRef, onClose);

  const ranked = rankCommands(query, [...buildPaletteCommands(store, handlers), ...extraCommands]);
  const sections = groupRankedCommands(ranked, query.trim() ? undefined : DEFAULT_COMMAND_GROUP_ORDER);
  const shown = group ? sections.filter(section => section.group === group) : sections;
  // Visual / keyboard order follows grouped sections so ↑↓ matches the list.
  const ordered = shown.flatMap(section => section.commands);
  const active = ordered.find(command => command.id === activeId) ?? ordered[0];
  const target = paletteTarget(store);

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

  const pickGroup = (next: string | null) => {
    setGroup(next);
    setActiveId(null);
    inputRef.current?.focus();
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
    // Enter on Esc or a group presses that button.
    if (event.key === 'Enter' && event.target === inputRef.current) {
      event.preventDefault();
      if (!event.repeat && !event.metaKey && !event.ctrlKey) run(active);
    }
  };

  return (
    <div className="palette-shade absolute inset-0 z-[60] flex items-start justify-center bg-black/40 select-none" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="dm-overlay palette"
        onClick={event => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="palette-search">
          <Search aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Find an action or destination"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="command-palette-results"
            aria-activedescendant={active ? optionId(active.id) : undefined}
            placeholder="Find an action or destination"
            value={query}
            onChange={event => {
              setQuery(event.target.value);
              setGroup(null);
              setActiveId(null);
            }}
          />
          <button type="button" aria-label="Close the command palette" onClick={onClose}>Esc</button>
        </div>

        <div className="palette-body">
          <div className="palette-groups" role="group" aria-label="Show">
            <button type="button" aria-pressed={!group} onClick={() => pickGroup(null)}>
              <Command aria-hidden="true" /><span>All</span><small>{ranked.length}</small>
            </button>
            {sections.map(section => {
              const Icon = ICONS[section.group] ?? ArrowRight;
              return (
                <button key={section.group} type="button" aria-pressed={group === section.group} onClick={() => pickGroup(section.group)}>
                  <Icon aria-hidden="true" /><span>{section.label}</span>
                </button>
              );
            })}
          </div>

          <div id="command-palette-results" role="listbox" aria-label="Commands" className="palette-results">
            {shown.map(section => (
              <div key={section.group} role="group" aria-label={section.label}>
                <h3 aria-hidden="true">{section.label}</h3>
                {section.commands.map(command => {
                  const Icon = ICONS[command.id] ?? ICONS[command.group] ?? ArrowRight;
                  const isActive = command === active;
                  return (
                    <button
                      key={command.id}
                      id={optionId(command.id)}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={isActive}
                      ref={isActive ? activeRowRef : undefined}
                      // Moving, not entering: scrolling by keyboard slides rows under a resting pointer.
                      onMouseMove={() => { if (!isActive) setActiveId(command.id); }}
                      onClick={() => run(command)}
                    >
                      <Icon aria-hidden="true" />
                      <span>{command.title}</span>
                      {command.shortcut ? <kbd>{command.shortcut}</kbd> : isActive && <CornerDownLeft aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ))}
            {ordered.length === 0 && <p role="status">No commands found. Try “later” or “calendar”.</p>}
          </div>
        </div>

        <footer>
          <span title={target?.subject}>{target ? target.subject.trim() || '(no subject)' : 'No conversation selected'}</span>
          <kbd>↑ ↓</kbd> Choose <kbd>↵</kbd> Run
        </footer>
      </div>
    </div>
  );
}
