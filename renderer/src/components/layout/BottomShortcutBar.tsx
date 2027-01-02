import { useAppStore } from '../../stores/AppStore';
import { shortKey } from '../../../../shared/appKeymap';
import { hintsForContext, type ShortcutHint } from '../../../../shared/shortcutHints';
import { requestShell, useShellState } from '../../lib/shellState';
import { Kbd } from '../ui';
import './commands/commands.css';

const CALENDAR_HINTS: ShortcutHint[] = [
  { keys: 'N', label: 'New event' }, { keys: 'T', label: 'Today' }, { keys: '← →', label: 'Navigate' },
  { keys: '1–6', label: 'Change view' }, { keys: '/', label: 'Search' },
];
const FILE_HINTS: ShortcutHint[] = [{ keys: '↑↓', label: 'Next or previous file' }, { keys: 'Esc', label: 'Close' }];

const LABELS: Record<string, string> = {
  'read/unread': 'Read or unread', 'next/prev': 'Next or previous', mailbox: 'Next mailbox',
  // Esc in the editor keeps the draft.
  discard: 'Close',
};

function barLabel(label: string): string {
  return LABELS[label] ?? label.charAt(0).toUpperCase() + label.slice(1);
}

const ORDER = ['move', 'next/prev', 'open', 'close', 'archive', 'snooze', 'reply', 'compose', 'search', 'undo', 'read/unread', 'read', 'summarize', 'forward', 'reply all', 'mailbox'];
const rank = (hint: ShortcutHint) => ORDER.indexOf(hint.label);

export function BottomShortcutBar() {
  const store = useAppStore();
  const overlay = useShellState(state => state.readingOverlay);
  const page = useShellState(state => state.page);
  if (!store.settings.general.showBottomShortcutBar || store.accounts.length === 0) return null;

  const shortcuts = store.settings.shortcuts;
  const inCalendar = store.workspaceView === 'calendar';
  const context = store.activeDraft && !store.activeDraft.threadId ? 'compose'
    : store.openedThread ? 'reader'
      : store.searchQuery ? 'search' : 'list';
  const snooze = shortKey('remind', shortcuts);
  const hints = inCalendar ? CALENDAR_HINTS
    : overlay ? FILE_HINTS
      : page ? [{ keys: 'Esc', label: 'Back' }, { keys: '/', label: 'Search' }]
        : [
          ...hintsForContext(context, shortcuts).filter(hint => !['Ask Dumka', 'commands', 'shortcuts'].includes(hint.label)),
          ...(snooze && (context === 'list' || context === 'reader') ? [{ keys: snooze, label: 'snooze' }] : []),
        ].sort((a, b) => rank(a) - rank(b));
  const palette = shortKey('commandPalette', shortcuts);
  const guide = shortKey('shortcutGuide', shortcuts);

  return (
    <div className="shortcut-bar" role="group" aria-label="Keyboard hints">
      <div className="shortcut-bar-hints">
        {hints.map(hint => (
          <span key={hint.label}><Kbd>{hint.keys === 'esc' ? 'Esc' : hint.keys}</Kbd>{barLabel(hint.label)}</span>
        ))}
      </div>
      <div className="shortcut-bar-actions">
        <button type="button" onClick={() => { if (!requestShell({ type: 'ask' })) store.setAiPanelOpen(true); }}><Kbd>⌘J</Kbd>Ask Dumka</button>
        {palette && <button type="button" onClick={() => requestShell({ type: 'commands' })}><Kbd>{palette}</Kbd>Commands</button>}
        {guide && <button type="button" onClick={() => requestShell({ type: 'shortcuts' })}><Kbd>{guide}</Kbd>Shortcuts</button>}
      </div>
    </div>
  );
}
