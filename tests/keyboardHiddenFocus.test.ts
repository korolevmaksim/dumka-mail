// Shortcuts act only on the open conversation or a row the list shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyDownHandler } from '../renderer/src/hooks/useKeyboard';

class FakeElement {
  isContentEditable = false;
  tagName = 'BODY';
  closest() { return null; }
  matches() { return false; }
}
class FakeInput extends FakeElement {}

const thread = { id: 't1', accountId: 'me@example.com', labelIds: ['INBOX'] };
const makeStore = () => ({
  workspaceView: 'mail', settingsOpen: false, sectioned: true, inboxGrouped: true, handledItems: [], handledRowFocused: false,
  openedThread: null as typeof thread | null, openedThreadMessages: [],
  focusedCollapsedGroup: null as string | null, focusedThreadId: 't1', visibleThreads: [thread], listNavigationThreads: [thread],
  settings: { shortcuts: { mode: 'superhuman', singleKeyShortcuts: true, commandPaletteEnabled: true, vimNavigation: true, composeShortcutEnabled: true, reminderShortcutEnabled: true } },
  executeMailAction: vi.fn(), setFocusedThreadId: vi.fn(), toggleThreadSelection: vi.fn(),
});
const options = { commandPaletteOpen: false, isComposeActive: false, onOpenReminder: vi.fn() };
let store = makeStore();
const handler = createKeyDownHandler(() => options as never, () => store as never);

function press(key: string, modified = false) {
  handler({ key, code: `Key${key.toUpperCase()}`, metaKey: modified, shiftKey: modified, ctrlKey: false, altKey: false, preventDefault: vi.fn() } as never);
}
function pressAll() {
  press('e'); press('x');
  press('E', true); press('U', true); press('H', true);
}

beforeEach(() => {
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('HTMLInputElement', FakeInput);
  vi.stubGlobal('document', { activeElement: new FakeElement(), querySelector: () => null });
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.clearAllMocks();
  store = makeStore();
});
afterEach(() => vi.unstubAllGlobals());

describe('shortcuts on a focused conversation', () => {
  it('act on a listed row', () => {
    pressAll();
    expect(store.executeMailAction.mock.calls).toEqual([['markDone', 't1'], ['markDone', 't1'], ['markRead', 't1']]);
    expect(store.toggleThreadSelection).toHaveBeenCalledWith('t1');
    expect(options.onOpenReminder).toHaveBeenCalledWith(thread);
  });

  it('do nothing when a filter hides the focused conversation', () => {
    store.listNavigationThreads = [];
    pressAll();
    expect(store.executeMailAction).not.toHaveBeenCalled();
    expect(store.toggleThreadSelection).not.toHaveBeenCalled();
    expect(options.onOpenReminder).not.toHaveBeenCalled();
  });

  it('do nothing on a collapsed group', () => {
    store.focusedCollapsedGroup = 'clear';
    pressAll();
    expect(store.executeMailAction).not.toHaveBeenCalled();
    expect(store.toggleThreadSelection).not.toHaveBeenCalled();
    expect(options.onOpenReminder).not.toHaveBeenCalled();
  });

  it('still act on the open conversation, without selecting it when it is not listed', () => {
    store.openedThread = thread;
    store.listNavigationThreads = [];
    pressAll();
    expect(store.executeMailAction).toHaveBeenCalledTimes(3);
    expect(store.toggleThreadSelection).not.toHaveBeenCalled();
  });
});

describe('command palette shortcut', () => {
  it('respects the setting, and still closes an open palette', () => {
    const setCommandPaletteOpen = vi.fn();
    const toggle = (commandPaletteOpen: boolean) => createKeyDownHandler(() => ({ ...options, commandPaletteOpen, setCommandPaletteOpen }) as never, () => store as never)(
      { key: 'k', code: 'KeyK', metaKey: true, shiftKey: false, ctrlKey: false, altKey: false, preventDefault: vi.fn() } as never);
    store.settings.shortcuts.commandPaletteEnabled = false;
    toggle(false);
    expect(setCommandPaletteOpen).not.toHaveBeenCalled();
    toggle(true);
    expect(setCommandPaletteOpen).toHaveBeenLastCalledWith(false);
    store.settings.shortcuts.commandPaletteEnabled = true;
    toggle(false);
    expect(setCommandPaletteOpen).toHaveBeenLastCalledWith(true);
  });
});
