import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidePanel } from '../renderer/src/components/panel/SidePanel';
import { noteAnswer, resolveAskAccess, type AskScopeKind } from '../renderer/src/lib/askDumka';
import { resetShellState, setShellState, showSchedule } from '../renderer/src/lib/shellState';
import type { AIChatMessage } from '../shared/types';

const { useStore } = vi.hoisted(() => ({ useStore: vi.fn() }));
vi.mock('../renderer/src/stores/AppStore', () => ({ useAppStore: useStore }));

const A = 'a@example.test';
const thread = { id: 't', accountId: A, subject: 'Roof repair', snippet: '', senderNames: ['Ann Lee'], senderEmail: 'ann@x.test', labelIds: ['INBOX'], lastMessageAt: '2027-01-01T10:00:00Z', hasAttachments: false };
const message = { id: 'm', threadId: 't', accountId: A, senderName: 'Ann Lee', senderEmail: 'ann@x.test', receivedAt: '2027-01-01T10:00:00Z', attachments: [], to: [], labelIds: [] };

function render(over: Record<string, unknown> = {}, scope: AskScopeKind = 'thread') {
  const base = {
    aiPanelOpen: true, workspaceView: 'mail', openedThread: thread, openedThreadMessages: [message], openedThreadMessagesStatus: 'ready',
    threads: [thread], searchQuery: '', draftsList: [], activeDraft: null, contacts: [], contactGroups: [],
    accounts: [{ id: A, email: A, displayName: 'Me' }], activeAccount: { id: A, email: A, displayName: 'Me' }, calendarLists: [], calendarEvents: [],
    activeAIMessages: [], aiStreamingMessageId: null, aiPanelLoading: false, aiRequestFailure: null, askHistory: [], askUnsentText: null, askRequestCount: 0,
    aiProvider: 'automatic', aiProviderDesc: { preference: 'openai', displayName: 'Provider', model: 'test', transport: 'test', status: 'Ready' }, aiModel: '',
    modelsCache: {}, customEnv: {},
    settings: {
      accountOverrides: { [A]: { modelMayReadMail: true } }, calendar: { hiddenCalendarIds: [] }, profile: { fullName: '' },
      appearance: { showAvatars: true }, privacy: { loadRemoteImages: false },
      ai: { allowMailBodyContext: true, promptShortcuts: [{ id: 'p', title: 'My prompt', instruction: 'x', requiresThread: true }] },
    },
    ...over,
  };
  const askThread = scope === 'thread' ? base.openedThread : null;
  useStore.mockReturnValue({ ...base, askScope: scope, askScopeThread: base.openedThread, askThread, askAccess: resolveAskAccess({ ...base, openedThread: askThread } as never) });
  return renderToStaticMarkup(<SidePanel />);
}

afterEach(() => resetShellState());

describe('side panel', () => {
  it('renders nothing while closed', () => expect(render({ aiPanelOpen: false })).toBe(''));

  it('shows the tabs, the scope switch and the privacy note', () => {
    const html = render();
    expect(html).toContain('data-side-panel-root');
    for (const text of ['Ask', 'Contact', 'Schedule', 'This conversation', 'All mail', 'My prompt', `Only this conversation from ${A}`]) expect(html).toContain(text);
  });

  it('follows the chosen scope while a conversation is open', () => {
    const html = render({}, 'mailbox');
    expect(html).toContain('data-ask-context="mailbox"');
    expect(html).toContain('This conversation');
    expect(html).toContain('Find mail about…');
  });

  it('has no Contact tab or scope switch without a conversation', () => {
    const html = render({ openedThread: null }, 'mailbox');
    expect(html).not.toContain('data-tab="contact"');
    expect(html).not.toContain('This conversation');
    expect(html).not.toContain('My prompt');
  });

  it('names the calendar and tools when tools are on', () => {
    const html = render({ settings: {
      accountOverrides: { [A]: { modelMayReadMail: true } }, calendar: { hiddenCalendarIds: [] },
      ai: { allowMailBodyContext: true, externalToolsEnabled: true, promptShortcuts: [] },
    } });
    expect(html).toContain(`This conversation and the calendar of ${A}, plus your tools`);
    expect(html).toContain('AI may also check your calendar');
    expect(html).not.toContain('Only this conversation');
  });

  it('offers no Contact tab for a conversation behind a file preview', () => {
    setShellState({ readingOverlay: true });
    expect(render({}, 'mailbox')).not.toContain('data-tab="contact"');
  });

  it('offers Stop while answering, Retry after a failure and the reply handoff', () => {
    expect(render({ aiPanelLoading: true, activeAIMessages: [{ id: 'u', role: 'user', text: 'q' }] })).toContain('Stop answering');
    expect(render({ activeAIMessages: [{ id: 'e', role: 'system', text: 'Failed.' }], aiRequestFailure: { messageId: 'e' } })).toContain('Retry');
    const answer: AIChatMessage = { id: 'a', role: 'assistant', text: 'Hi Ann' };
    noteAnswer(answer, { lastMessageId: 'm', isReply: true });
    expect(render({ activeAIMessages: [answer] })).toContain('Edit this reply');
  });

  it('explains missing setup', () => {
    expect(render({ aiProvider: 'disabled' })).toContain('AI is not set up');
  });

  it('draws a proposed time on the schedule', () => {
    const start = new Date(2027, 0, 21, 10);
    showSchedule(start.toISOString(), { startAt: start.toISOString(), endAt: new Date(2027, 0, 21, 11).toISOString(), title: 'Kickoff' });
    const html = render({ aiPanelOpen: false });
    expect(html).toContain('data-proposal');
    expect(html).toContain('Kickoff');
    expect(html).toContain('10:00–11:00');
    expect(html).toContain('Checking this time…');
    expect(html).not.toContain('You’re free');
  });
});
