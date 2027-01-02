import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ShortcutSettings } from '../shared/types';
import { AICopilotPanel } from '../renderer/src/components/layout/AICopilotPanel';
import { resolveAskAccess } from '../renderer/src/lib/askDumka';
import { CommandPalette } from '../renderer/src/components/layout/CommandPalette';
import { ShortcutGuideOverlay } from '../renderer/src/components/layout/ShortcutGuideOverlay';

const { useStore } = vi.hoisted(() => ({ useStore: vi.fn() }));
vi.mock('../renderer/src/stores/AppStore', () => ({ useAppStore: useStore }));

const A = 'a@example.test';
const shortcuts: ShortcutSettings = { mode: 'superhuman', singleKeyShortcuts: true, commandPaletteEnabled: true, vimNavigation: true, composeShortcutEnabled: true, reminderShortcutEnabled: true };
const thread = { id: 't', accountId: A, subject: 'Roof repair', senderNames: ['Ann'] };
const message = {
  id: 'm', threadId: 't', accountId: A, senderName: 'Ann', senderEmail: 'ann@example.test', receivedAt: '2027-01-01T10:00:00Z',
  attachments: [{ id: 'f', filename: 'offer.pdf' }],
};

function setStore(overrides: Record<string, unknown> = {}, allowed = true) {
  const store = {
    workspaceView: 'mail', settingsOpen: false, openedThread: null, openedThreadMessages: [], openedThreadMessagesStatus: 'ready',
    focusedCollapsedGroup: null, focusedThreadId: null, listNavigationThreads: [], threads: [], searchQuery: '', draftsList: [], activeDraft: null,
    accounts: [{ id: A, email: A }], activeAccount: { id: A, email: A }, calendarLists: [], calendarEvents: [],
    activeAIMessages: [], aiStreamingMessageId: null, aiPanelLoading: false, aiRequestFailure: null,
    aiProvider: 'automatic', aiProviderDesc: { preference: 'openai', displayName: 'Provider', model: 'test', transport: 'test', status: 'Ready' }, aiModel: '',
    modelsCache: {}, customEnv: {},
    settings: {
      shortcuts, accountOverrides: { [A]: { modelMayReadMail: allowed } },
      ai: { allowMailBodyContext: true, translationEnabled: true, promptShortcuts: [] },
    },
    ...overrides,
  };
  const open = (store as { openedThread: typeof thread | null }).openedThread;
  useStore.mockReturnValue({
    ...store, askScope: open ? 'thread' : 'mailbox', askScopeThread: open, askThread: open, askHistory: [], askUnsentText: null,
    askAccess: resolveAskAccess(store as never),
  });
}

beforeAll(() => {
  vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 });
  return () => vi.unstubAllGlobals();
});

describe('Ask Dumka panel', () => {
  it('names the conversation and what will be sent', () => {
    setStore({ openedThread: thread, openedThreadMessages: [message] });
    const html = renderToStaticMarkup(<AICopilotPanel />);
    expect(html).toContain('data-ask-context="conversation"');
    expect(html).toContain('Roof repair');
    expect(html).toContain('1 message and 1 file name in scope');
    expect(html).toContain('Which files are in this conversation?');
  });

  it('offers no question when the account keeps its mail from the model', () => {
    setStore({ openedThread: thread, openedThreadMessages: [message] }, false);
    const html = renderToStaticMarkup(<AICopilotPanel />);
    expect(html).toContain('AI is off for this account');
    expect(html).not.toContain('Which files');
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });

  it('asks across the allowed accounts and names the one left out', () => {
    const blocked = 'b@example.test';
    setStore({
      accounts: [A, blocked, 'c@example.test'].map(email => ({ id: email, email })), activeAccount: { id: 'unified', email: 'unified' },
      settings: { shortcuts, accountOverrides: { [blocked]: { modelMayReadMail: false } }, ai: { allowMailBodyContext: true, promptShortcuts: [] } },
    });
    const html = renderToStaticMarkup(<AICopilotPanel />);
    expect(html).toContain('2 of 3 accounts');
    expect(html).toContain(`Not included: ${blocked}`);
    expect(html).not.toMatch(/<textarea[^>]*disabled/);
  });
});

describe('command palette', () => {
  const props = { onClose: vi.fn(), onOpenReminder: vi.fn(), onOpenMoveToSection: vi.fn(), onAnswerInvite: vi.fn() };

  it('renders nothing while closed', () => {
    setStore();
    expect(renderToStaticMarkup(<CommandPalette isOpen={false} {...props} />)).toBe('');
  });

  it('points the field at one selected option and names the target', () => {
    setStore({ openedThread: thread });
    const html = renderToStaticMarkup(<CommandPalette isOpen {...props} />);
    const active = html.match(/aria-activedescendant="([^"]+)"/)?.[1];
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain(`id="${active}"`);
    expect(html).toMatch(/<footer><span title="Roof repair">/);
  });

  it('shows the commands of other surfaces', () => {
    setStore();
    const html = renderToStaticMarkup(
      <CommandPalette isOpen {...props} extraCommands={[{ id: 'open-activity', group: 'navigation', title: 'Activity', action: vi.fn() }]} />,
    );
    expect(html).toContain('palette-option-open-activity');
    expect(html).toContain('No conversation selected');
  });
});

it('lists the shortcuts that work with the settings', () => {
  const html = renderToStaticMarkup(<ShortcutGuideOverlay isOpen settings={shortcuts as ShortcutSettings} onClose={vi.fn()} />);
  expect(html).toContain('aria-modal="true"');
  expect(html).toContain('<kbd class="ui-kbd">');
});
