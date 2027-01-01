// The mailbox shortcuts must not act on what is behind a dialog or a menu.
// The repository has no DOM test environment, so the few globals the handler
// reads are stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyDownHandler } from '../renderer/src/hooks/useKeyboard';
import { pushEscapeLayer } from '../renderer/src/hooks/useEscapeLayer';

class FakeElement {
  isContentEditable = false;
  constructor(readonly tagName: string, readonly inside: string[] = [], readonly type = '') {}
  closest(selector: string) {
    return this.inside.some(part => selector.split(',').includes(part)) ? this : null;
  }
  matches() {
    return false;
  }
}
class FakeInput extends FakeElement {}

const body = new FakeElement('BODY');
const page = { activeElement: body as FakeElement, modal: false, querySelector: (selector: string) => page.modal && selector.includes('aria-modal') ? {} : null };

const thread = { id: 't1', accountId: 'me@example.com', labelIds: ['INBOX'] };
const store = {
  workspaceView: 'mail', settingsOpen: false, sectioned: false, openedThread: null as typeof thread | null, openedThreadMessages: [],
  focusedCollapsedGroup: null, focusedThreadId: 't1', listNavigationThreads: [thread], selectedThreadIds: [], searchQuery: '',
  settings: { shortcuts: { mode: 'superhuman', singleKeyShortcuts: true, commandPaletteEnabled: true, vimNavigation: true, composeShortcutEnabled: true, reminderShortcutEnabled: true } },
  executeMailAction: vi.fn(), setFocusedThreadId: vi.fn(), selectAllThreads: vi.fn(), sendDraftWithUndo: vi.fn(), setWorkspaceView: vi.fn(),
  setSettingsOpen: vi.fn(), setCleanupOpen: vi.fn(),
};
const options = {
  commandPaletteOpen: false, isComposeActive: false,
  setCommandPaletteOpen: vi.fn(), onEscape: vi.fn(), onOpenShortcutGuide: vi.fn(), onOpenReminder: vi.fn(), onOpenMoveToSection: vi.fn(),
};
const handler = createKeyDownHandler(() => options as never, () => store as never);

function press(key: string, modifiers: Partial<KeyboardEvent> = {}) {
  const event = {
    key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
    preventDefault: vi.fn(), stopPropagation: vi.fn(), ...modifiers,
  };
  handler(event as never);
  return event;
}

beforeEach(() => {
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('HTMLInputElement', FakeInput);
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  page.activeElement = body;
  store.settingsOpen = false;
  store.workspaceView = 'mail';
  page.modal = false;
  options.commandPaletteOpen = false;
  options.isComposeActive = false;
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

describe('shortcuts behind an overlay', () => {
  it('keeps hidden mail and drafts out of calendar, settings and search', () => {
    options.isComposeActive = true;
    store.settingsOpen = true;
    press('e');
    press('Enter', { metaKey: true });
    store.settingsOpen = false;
    store.workspaceView = 'calendar';
    press('a', { metaKey: true });
    press('Enter', { metaKey: true });
    store.workspaceView = 'mail';
    page.activeElement = new FakeInput('INPUT');
    press('Enter', { metaKey: true });
    expect(store.sendDraftWithUndo).not.toHaveBeenCalled();
    expect(store.executeMailAction).not.toHaveBeenCalled();
    expect(store.selectAllThreads).not.toHaveBeenCalled();
  });

  it('archives with E when nothing is open', () => {
    press('e');
    expect(store.executeMailAction).toHaveBeenCalledWith('markDone', expect.anything());
  });

  it('never archives behind a dialog, with or without modifiers', () => {
    page.modal = true;
    press('e');
    press('e', { metaKey: true, shiftKey: true });
    press('a', { metaKey: true });
    expect(store.executeMailAction).not.toHaveBeenCalled();
    expect(store.selectAllThreads).not.toHaveBeenCalled();
  });

  it('does not send the draft behind a dialog', () => {
    options.isComposeActive = true;
    press('Enter', { metaKey: true });
    expect(store.sendDraftWithUndo).toHaveBeenCalledTimes(1);
    page.modal = true;
    press('Enter', { metaKey: true });
    expect(store.sendDraftWithUndo).toHaveBeenCalledTimes(1);
  });

  it('still closes the palette with ⌘K, and opens nothing over another dialog', () => {
    page.modal = true;
    press('k', { metaKey: true });
    expect(options.setCommandPaletteOpen).not.toHaveBeenCalled();
    options.commandPaletteOpen = true;
    press('k', { metaKey: true });
    expect(options.setCommandPaletteOpen).toHaveBeenCalledWith(false);
  });

  it('still hands Escape to the layer chain', () => {
    page.modal = true;
    press('Escape');
    expect(options.onEscape).toHaveBeenCalledTimes(1);
  });

  it('waits while a menu is open', () => {
    const close = pushEscapeLayer(() => undefined);
    press('e');
    press('a', { metaKey: true });
    expect(store.executeMailAction).not.toHaveBeenCalled();
    expect(store.selectAllThreads).not.toHaveBeenCalled();
    close();
    press('e');
    expect(store.executeMailAction).toHaveBeenCalledTimes(1);
  });

  it('still archives while the focus is on a button of the list', () => {
    page.activeElement = new FakeElement('BUTTON', ['.dm-thread-list']);
    press('e');
    expect(store.executeMailAction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a button of the Ask Dumka panel', new FakeElement('BUTTON', ['[data-ask-dumka-panel]'])],
    ['a button of the compose window', new FakeElement('BUTTON', ['.dm-compose'])],
    ['a select', new FakeElement('SELECT')],
  ])('leaves single keys alone while the focus is on %s', (_name, element) => {
    page.activeElement = element;
    press('e');
    expect(store.executeMailAction).not.toHaveBeenCalled();
  });
});
