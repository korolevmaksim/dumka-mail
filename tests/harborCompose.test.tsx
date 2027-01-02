import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '../shared/types';
import { FloatingComposeDrawer } from '../renderer/src/components/layout/FloatingComposeDrawer';
import { InlineReplyComposer } from '../renderer/src/components/layout/InlineReplyComposer';

const { useStore } = vi.hoisted(() => ({ useStore: vi.fn() }));
vi.mock('../renderer/src/stores/AppStore', () => ({ useAppStore: useStore }));

function setDraft(layout: 'inline' | 'floating', allowed = true) {
  const draft: Draft = {
    id: 'one', accountId: 'sender@example.test', threadId: layout === 'inline' ? 'one' : null,
    to: [{ name: 'Recipient', email: 'recipient@example.test' }], cc: [], bcc: [], subject: 'Subject',
    attachments: [], bodyPlain: '', updatedAt: '2027-01-01T12:00:00Z',
  };
  const store = {
    activeDraft: draft, getActiveDraft: () => draft, draftBodySeed: 0,
    draftSaveStatusLabel: 'Saved', aiProvider: 'automatic', composeLayout: layout,
    openedThread: { id: 'one', accountId: draft.accountId, labelIds: ['INBOX'] },
    accounts: [{ email: draft.accountId }, { email: 'other@example.test' }],
    settings: {
      ai: { allowMailBodyContext: !allowed }, compose: { smartCompose: true, afterSend: 'archive' },
      accountOverrides: { [draft.accountId]: { modelMayReadMail: allowed } },
      snippets: { templates: [] }, calendar: {},
    },
  };
  useStore.mockReturnValue(store);
  return store;
}

describe('Harbor draft surfaces', () => {
  it('shows one inline editor with recipients, send options and the dock controls', () => {
    setDraft('inline');
    const html = renderToStaticMarkup(<><InlineReplyComposer footerExtra={<label>Remind me if no reply</label>} /><FloatingComposeDrawer /></>);
    expect(html.match(/contentEditable="true"/gi)).toHaveLength(1);
    expect(html).toContain('data-reply-edit-recipients');
    expect(html).toContain('aria-label="Remove recipient@example.test"');
    expect(html).toContain('aria-keyshortcuts="Meta+Enter"');
    expect(html).toContain('Send and archive');
    expect(html).toContain('Remind me if no reply');
    expect(html).toContain('aria-label="More send options"');
    expect(html).toContain('aria-label="Discard draft"');
  });

  it('does not show a reply for a same-id thread on another account', () => {
    const store = setDraft('inline');
    store.openedThread.accountId = 'other@example.test';
    expect(renderToStaticMarkup(<InlineReplyComposer />)).toBe('');
  });

  it('keeps new mail controls and account selection accessible', () => {
    setDraft('floating');
    const html = renderToStaticMarkup(<><InlineReplyComposer /><FloatingComposeDrawer /></>);
    expect(html.match(/contentEditable="true"/gi)).toHaveLength(1);
    for (const label of ['From', 'To', 'Templates and snippets', 'Scheduling links', 'Formatting', 'Send later', 'Insert inline image', 'AI compose', 'Close composer']) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html).toContain('placeholder="Add a subject"');
    expect(html).toContain('role="combobox"');
    expect(html).not.toContain('Mail access is off');
  });

  it.each(['inline', 'floating'] as const)('disables the %s AI entry point for the denied draft', layout => {
    setDraft(layout, false);
    const html = renderToStaticMarkup(<><InlineReplyComposer /><FloatingComposeDrawer /></>);
    expect(html).toMatch(/<button[^>]*aria-label="AI (?:compose|assistant)"[^>]*disabled=""/);
    expect(html).toContain('Mail access is off for this account');
    expect(html).not.toContain('ask AI to draft');
  });
});
