import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '../shared/types';
import { DEFAULT_SETTINGS } from '../renderer/src/stores/AppStore';
import { composeActions } from '../renderer/src/components/compose/ComposeActions';
import type { RichTextEditorHandle } from '../renderer/src/components/compose/RichTextEditor';

function setup() {
  const accountId = 'sender@example.test';
  const draft: Draft = {
    id: 'draft', accountId, subject: 'Team meeting', bodyPlain: 'Original',
    to: [{ name: '', email: 'recipient@example.test' }], cc: [],
    bcc: [{ name: '', email: 'private@example.test' }],
    attachments: [], updatedAt: '2027-01-01T10:00:00Z',
  };
  const editor: RichTextEditorHandle = {
    focus: vi.fn(), focusAtStart: vi.fn(), execute: vi.fn(), insertHtml: vi.fn(), insertText: vi.fn(),
    replaceHtml: vi.fn(), getSelectedText: () => '', getSelectionRange: () => null, restoreSelectionRange: vi.fn(),
  };
  const store = {
    settings: structuredClone(DEFAULT_SETTINGS), getActiveDraft: vi.fn(() => draft),
    updateSettings: vi.fn(), googleIntegrationStatus: null,
    authorizeGoogleIntegration: vi.fn(), syncCalendarAgenda: vi.fn(async () => []), queryCalendarFreeBusy: vi.fn(),
  };
  const created = Promise.withResolvers<{ conferenceUrl: string }>();
  const api = {
    getGoogleIntegrationStatus: vi.fn(async () => ({ accountId, calendarEnabled: true })),
    createGoogleMeetDraftEvent: vi.fn(() => created.promise),
  };
  vi.stubGlobal('window', { electronAPI: api });
  const actions = composeActions(store, { draft, editorRef: { current: editor } }, vi.fn());
  return { accountId, draft, store, actions, api, created, editor };
}

describe('composer scheduling', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('creates one event under the draft account without blind-copy addresses and inserts one link', async () => {
    const { accountId, draft, actions, api, created, editor } = setup();
    created.resolve({ conferenceUrl: 'https://meeting.example.test/room' });
    await actions.insertSchedulingLink('googleMeet');
    expect(api.getGoogleIntegrationStatus).toHaveBeenCalledExactlyOnceWith(accountId);
    expect(api.createGoogleMeetDraftEvent).toHaveBeenCalledExactlyOnceWith(accountId, {
      summary: draft.subject, attendees: ['recipient@example.test'],
      durationMinutes: DEFAULT_SETTINGS.calendar.defaultMeetingDurationMinutes,
    });
    expect(editor.insertHtml).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('href="https://meeting.example.test/room"'));
  });

  it('does not append a delayed meeting link to another sender’s draft with the same id', async () => {
    const { store, draft, api, actions, created, editor } = setup();
    const started = Promise.withResolvers<void>();
    api.createGoogleMeetDraftEvent.mockImplementation(() => {
      started.resolve();
      return created.promise;
    });
    const job = actions.insertSchedulingLink('googleMeet');
    await started.promise;
    store.getActiveDraft.mockReturnValue({ ...draft, accountId: 'other@example.test' });
    created.resolve({ conferenceUrl: 'https://meeting.example.test/room' });
    await job;
    expect(editor.insertHtml).not.toHaveBeenCalled();
    expect(store.syncCalendarAgenda).toHaveBeenCalledExactlyOnceWith(draft.accountId);
  });

  it('never creates a Google event when a booking URL is missing or invalid', async () => {
    const { actions, api, editor, store } = setup();
    store.settings.calendar.calendlyUrl = '';
    store.settings.calendar.calComUrl = 'javascript:void(0)';
    await actions.insertSchedulingLink('calendly');
    await actions.insertSchedulingLink('calCom');
    expect(api.getGoogleIntegrationStatus).not.toHaveBeenCalled();
    expect(api.createGoogleMeetDraftEvent).not.toHaveBeenCalled();
    expect(editor.insertHtml).not.toHaveBeenCalled();
  });
});
