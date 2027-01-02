import { describe, expect, it } from 'vitest';
import {
  draftSaveStatusLabel,
  findReusableThreadDraft,
  isEmptyNewDraft,
  shouldPersistDraftWrite,
  undoSendScheduledAt,
  undoSendWorkerScheduledAt,
  visibleDrafts,
} from '../shared/draftLifecycle';
import type { Draft } from '../shared/types';

function draft(partial: Partial<Draft> = {}): Draft {
  return {
    id: partial.id || 'd1',
    accountId: partial.accountId || 'me@example.com',
    threadId: partial.threadId === undefined ? 't1' : partial.threadId,
    to: [],
    cc: [],
    bcc: [],
    subject: 'Hello',
    bodyPlain: 'Hi',
    attachments: [],
    updatedAt: partial.updatedAt || '2026-09-01T10:00:00.000Z',
    sendAt: partial.sendAt,
    rfcMessageId: partial.rfcMessageId,
  };
}

describe('shouldPersistDraftWrite', () => {
  it('always persists send/schedule even when restore is off', () => {
    expect(shouldPersistDraftWrite({
      keepDraftsAcrossLaunches: false,
      autoSaveDrafts: false,
      reason: 'send',
    })).toBe(true);
  });

  it('honours Auto Save Drafts only for keystroke autosave', () => {
    expect(shouldPersistDraftWrite({
      keepDraftsAcrossLaunches: true,
      autoSaveDrafts: false,
      reason: 'autosave',
    })).toBe(false);
    expect(shouldPersistDraftWrite({
      keepDraftsAcrossLaunches: true,
      autoSaveDrafts: true,
      reason: 'autosave',
    })).toBe(true);
    expect(shouldPersistDraftWrite({
      keepDraftsAcrossLaunches: true,
      autoSaveDrafts: false,
      reason: 'explicit',
    })).toBe(true);
  });
});

describe('findReusableThreadDraft', () => {
  it('reuses the newest unsent draft for the same account and thread', () => {
    expect(findReusableThreadDraft([
      draft({ id: 'old', updatedAt: '2026-09-01T09:00:00.000Z' }),
      draft({ id: 'scheduled', sendAt: '2026-09-01T12:00:00.000Z', updatedAt: '2026-09-01T11:00:00.000Z' }),
      draft({ id: 'fresh', updatedAt: '2026-09-01T10:30:00.000Z' }),
      draft({ id: 'other', accountId: 'you@example.com', updatedAt: '2026-09-01T11:00:00.000Z' }),
    ], 'me@example.com', 't1')?.id).toBe('fresh');
  });

  it('returns null when only scheduled drafts exist', () => {
    expect(findReusableThreadDraft([
      draft({ sendAt: '2026-09-01T12:00:00.000Z' }),
    ], 'me@example.com', 't1')).toBeNull();
  });
});

describe('visibleDrafts and undo-send schedule', () => {
  it('hides discarded drafts from the list', () => {
    expect(visibleDrafts([draft({ id: 'keep' }), draft({ id: 'gone' })], new Set(['gone'])).map(item => item.id))
      .toEqual(['keep']);
  });

  it('schedules undo-send from now plus the configured delay', () => {
    expect(undoSendScheduledAt(10, new Date('2026-09-01T12:00:00.000Z'))).toBe('2026-09-01T12:00:10.000Z');
    expect(undoSendWorkerScheduledAt(10, new Date('2026-09-01T12:00:00.000Z'))).toBe('2026-09-01T12:01:10.000Z');
  });
});

describe('draftSaveStatusLabel', () => {
  it('labels each status for the composer', () => {
    expect(draftSaveStatusLabel('idle')).toBeNull();
    expect(draftSaveStatusLabel('unsaved')).toBe('Not saved');
    expect(draftSaveStatusLabel('saving')).toBe('Saving…');
    expect(draftSaveStatusLabel('saved')).toBe('Saved');
    expect(draftSaveStatusLabel('error')).toBe('Save failed');
  });
});

describe('an empty new draft', () => {
  const blank = (patch: Partial<Draft> = {}): Draft => ({
    ...draft(), threadId: null, to: [], cc: [], bcc: [], subject: '', bodyPlain: '', bodyHtml: null, attachments: [], sendAt: null, rfcMessageId: null, ...patch,
  });

  it('holds nothing but the signature it started with', () => {
    expect(isEmptyNewDraft(blank(), [''])).toBe(true);
    expect(isEmptyNewDraft(blank({ bodyPlain: ' \n\u00a0' }), [''])).toBe(true);
    expect(isEmptyNewDraft(blank({ bodyPlain: '\nAlex  Morgan\nNorthwind\n' }), ['Alex Morgan\n\nNorthwind'])).toBe(true);
  });

  it('is kept as soon as anything was added', () => {
    const person = [{ name: '', email: 'a@example.test' }];
    const file = { id: 'f', filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1 };
    const touched: Array<Partial<Draft>> = [
      { to: person }, { cc: person }, { bcc: person }, { subject: 'Hi' }, { bodyPlain: 'Hi\nAlex' }, { attachments: [file] },
      { threadId: 't1' }, { sendAt: '2027-01-01T10:00:00Z' }, { rfcMessageId: '<a@b>' }, { bodyHtml: '<p><img src="cid:x"></p>' },
    ];
    for (const patch of touched) expect(isEmptyNewDraft(blank(patch), ['Alex'])).toBe(false);
  });

  it('keeps images and other content added next to a signature', () => {
    const logo = '<img src="https://x.test/logo?a=1&amp;b=2" alt="">';
    const signature = `<div class="gmail_signature"><a href="https://x.test">Alex</a>${logo}</div>`;
    const empty = (bodyHtml: string) => isEmptyNewDraft(blank({ bodyPlain: 'Alex', bodyHtml }), ['Alex'], `<p><br></p>${signature}`);
    expect(empty(`<p><br></p>${signature}`)).toBe(true);
    expect(empty(`<div><br></div><p><br></p>${signature.replace('&amp;', '&')}`)).toBe(true);
    expect(empty('<p>Alex</p>')).toBe(true);
    expect(empty(`<p><img src="https://x.test/chart.png" alt=""></p>${signature}`)).toBe(false);
    expect(empty(`<p>${logo}</p>${signature}`)).toBe(false);
    expect(empty(`<p><img src="https://x.test/chart.png" alt=""></p>${signature.replace(logo, '')}`)).toBe(false);
    expect(empty(`<table><tr><td></td></tr></table>${signature}`)).toBe(false);
    expect(empty(`<p>Hello</p>${signature}`)).toBe(false);
  });
});
