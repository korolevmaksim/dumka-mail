import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPaletteCommands, paletteTarget, type PaletteHandlers } from '../renderer/src/components/layout/commands/paletteCommands';
import { rankCommands } from '../shared/commandPalette';
import { MAILBOX_VIEW_ORDER } from '../shared/mailboxNavigation';

const thread = (id: string) => ({ id, accountId: 'me@example.com', subject: `Subject ${id}` });

function makeStore(overrides: Record<string, unknown> = {}) {
  return {
    workspaceView: 'mail', settingsOpen: false, openedThread: null, openedThreadMessages: [], focusedCollapsedGroup: null,
    focusedThreadId: 'b', listNavigationThreads: [thread('a'), thread('b')], activeDraft: null, composeLayout: 'inline',
    settings: { shortcuts: { mode: 'superhuman', singleKeyShortcuts: true, commandPaletteEnabled: true, vimNavigation: true, composeShortcutEnabled: true, reminderShortcutEnabled: true }, ai: { translationEnabled: true } },
    executeMailAction: vi.fn(), runAIAction: vi.fn(), setWorkspaceView: vi.fn(), setSettingsOpen: vi.fn(), setCleanupOpen: vi.fn(),
    setMailboxView: vi.fn(), setSearchQuery: vi.fn(), setComposeLayout: vi.fn(),
    ...overrides,
  };
}
const handlers: PaletteHandlers = { onOpenReminder: vi.fn(), onOpenMoveToSection: vi.fn(), onAnswerInvite: vi.fn() };
const build = (store: ReturnType<typeof makeStore>, extra: Partial<PaletteHandlers> = {}) =>
  buildPaletteCommands(store as never, { ...handlers, ...extra });
const run = (store: ReturnType<typeof makeStore>, id: string) => build(store).find(command => command.id === id)!.action();

beforeEach(() => vi.clearAllMocks());

describe('paletteTarget', () => {
  it('prefers the open conversation, then the focused row', () => {
    expect(paletteTarget(makeStore() as never)?.id).toBe('b');
    expect(paletteTarget(makeStore({ openedThread: thread('a') }) as never)?.id).toBe('a');
  });

  it.each([
    ['a collapsed group is focused', { focusedCollapsedGroup: 'clear' }],
    ['Settings cover the list', { settingsOpen: true }],
    ['the calendar is shown', { workspaceView: 'calendar' }],
    ['the focused row is gone', { focusedThreadId: 'gone' }],
  ])('is nothing when %s', (_name, overrides) => {
    expect(paletteTarget(makeStore(overrides) as never)).toBeNull();
  });
});

describe('buildPaletteCommands', () => {
  it('has unique ids and every mailbox', () => {
    const ids = build(makeStore(), { onOpenShortcutGuide: vi.fn(), onSearchFocus: vi.fn() }).map(command => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(MAILBOX_VIEW_ORDER.map(view => `open-mailbox-${view}`)));
  });

  it('archives the named conversation and nothing when there is none', () => {
    const store = makeStore();
    run(store, 'mark-done');
    expect(store.executeMailAction).toHaveBeenCalledWith('markDone', 'b');
    const hidden = makeStore({ focusedCollapsedGroup: 'clear' });
    run(hidden, 'mark-done');
    run(hidden, 'move-trash');
    run(hidden, 'set-reminder');
    expect(hidden.executeMailAction).not.toHaveBeenCalled();
    expect(handlers.onOpenReminder).not.toHaveBeenCalled();
  });

  it('asks the model only about a conversation that is open', () => {
    const store = makeStore();
    run(store, 'summarize-conversation');
    expect(store.runAIAction).not.toHaveBeenCalled();
    const open = makeStore({ openedThread: thread('a') });
    run(open, 'summarize-conversation');
    expect(open.runAIAction).toHaveBeenCalledWith('summarize');
  });

  it('opens a mailbox without the old search and keeps a reply on screen', () => {
    const store = makeStore({ activeDraft: { id: 'd' } });
    run(store, 'open-mailbox-sent');
    expect(store.setComposeLayout).toHaveBeenCalledWith('floating');
    expect(store.setSearchQuery).toHaveBeenCalledWith('');
    expect(store.setMailboxView).toHaveBeenCalledWith('sent');
  });

  it('offers commands only when something handles them', () => {
    const ids = build(makeStore({ settings: { ...makeStore().settings, ai: { translationEnabled: false } } })).map(command => command.id);
    expect(ids).not.toContain('keyboard-shortcuts');
    expect(ids).not.toContain('search-mail');
    expect(ids).not.toContain('translate-message');
  });

  it.each([['later', 'set-reminder'], ['calendar', 'open-calendar'], ['archive', 'mark-done'], ['ask', 'open-ai-assistant']])('finds “%s”', (query, id) => {
    expect(rankCommands(query, build(makeStore())).slice(0, 4).map(command => command.id)).toContain(id);
  });
});
