import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyDownHandler } from '../renderer/src/hooks/useKeyboard';
import { registerReplyDock } from '../renderer/src/lib/replyDockBridge';
import { answeredMessage, draftAnswers, unloadedMessageId } from '../renderer/src/lib/replyDockState';
import { inlineDraftIsOrphaned } from '../shared/sendFlow';

const A = { id: 'a', accountId: 'me@example.com', labelIds: ['INBOX'] };
const B = { ...A, id: 'b' };
const draftA = { accountId: A.accountId, threadId: A.id };

describe('an inline reply whose conversation is not open', () => {
  it('is orphaned only in the inline layout', () => {
    expect(inlineDraftIsOrphaned({ layout: 'inline', draft: draftA, opened: A })).toBe(false);
    expect(inlineDraftIsOrphaned({ layout: 'inline', draft: draftA, opened: B })).toBe(true);
    expect(inlineDraftIsOrphaned({ layout: 'inline', draft: draftA, opened: { ...A, accountId: 'other@example.com' } })).toBe(true);
    expect(inlineDraftIsOrphaned({ layout: 'inline', draft: draftA, opened: null })).toBe(true);
    expect(inlineDraftIsOrphaned({ layout: 'floating', draft: draftA, opened: B })).toBe(false);
  });

  class FakeElement { closest() { return null; } matches() { return false; } }
  const store = {
    workspaceView: 'mail', settingsOpen: false, openedThread: B as typeof A | null, activeDraft: draftA, getActiveDraft: () => draftA,
    composeLayout: 'inline', sendDraftWithUndo: vi.fn(),
  };
  const handler = createKeyDownHandler(() => ({ isComposeActive: true }) as never, () => store as never);
  const send = () => handler({ key: 'Enter', code: 'Enter', metaKey: true, preventDefault: vi.fn() } as never);
  let unregister = () => {};

  beforeEach(() => {
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('HTMLInputElement', class extends FakeElement {});
    vi.stubGlobal('document', { activeElement: new FakeElement(), querySelector: () => null });
    unregister = registerReplyDock({ reply: () => false, send: () => false, draft: () => false });
    Object.assign(store, { openedThread: B, composeLayout: 'inline' });
    store.sendDraftWithUndo.mockClear();
  });
  afterEach(() => { unregister(); vi.unstubAllGlobals(); });

  it('is not sent by the global shortcut', () => {
    send();
    store.openedThread = null;
    send();
    expect(store.sendDraftWithUndo).not.toHaveBeenCalled();
  });

  it('leaves visible drafts sendable', () => {
    store.openedThread = A;
    send();
    Object.assign(store, { openedThread: B, composeLayout: 'floating' });
    send();
    expect(store.sendDraftWithUndo).toHaveBeenCalledTimes(2);
  });
});

describe('the message an AI draft answers', () => {
  const loaded = [{ id: 'm1' }, { id: 'm2' }];
  const ready = (sourceMessageId?: string) => ({ status: 'ready' as const, bodyPlain: 'Hi', sourceMessageId });

  it('must be the loaded last message', () => {
    expect(draftAnswers(ready('m2'), loaded[1])).toBe(true);
    expect(draftAnswers(ready('m3'), loaded[1])).toBe(false);
    expect(draftAnswers(ready(undefined), loaded[1])).toBe(false);
    expect(draftAnswers(ready('m2'), null)).toBe(false);
  });

  it('notices mail the reader has not loaded', () => {
    const idle = { status: 'idle' as const, bodyPlain: '' };
    expect(unloadedMessageId('m3', loaded, idle)).toBe('m3');
    expect(unloadedMessageId('m2', loaded, ready('m3'))).toBe('m3');
    expect(unloadedMessageId(null, loaded, ready('m2'))).toBeNull();
    expect(unloadedMessageId('m1', loaded, idle)).toBeNull();
  });
});

describe('the message a reply draft answers', () => {
  const one = { id: 1, rfcMessageId: '<1@x>' };
  const two = { id: 2, rfcMessageId: '<2@x>' };
  const bare = { id: 3, rfcMessageId: null };

  it('is found by its Message-ID', () => {
    expect(answeredMessage([one, two], ' <1@x> ')).toBe(one);
    expect(answeredMessage([bare], null)).toBe(bare);
  });

  it('is never guessed', () => {
    expect(answeredMessage([bare, two], null)).toBeNull();
    expect(answeredMessage([one, two], '<gone@x>')).toBeNull();
    expect(answeredMessage([one], null)).toBeNull();
    expect(answeredMessage([one, { ...one, id: 9 }], '<1@x>')).toBeNull();
  });
});
