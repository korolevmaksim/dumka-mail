import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '../shared/types';
import { AIRequestTimeoutError } from '../shared/aiRequest';
import { canUseComposeAI, requestComposeText, type DraftAccess } from '../renderer/src/components/compose/composeAI';

function fixture() {
  const draft: Draft = {
    id: 'draft', accountId: 'owner@example.test', threadId: 'thread', replyMessageId: 'reply',
    subject: 'Subject', bodyPlain: 'Original', to: [], cc: [], bcc: [], attachments: [],
    updatedAt: '2027-01-01T10:00:00Z',
  };
  const getActiveDraft = vi.fn<() => Draft | null>(() => draft);
  const access: DraftAccess = {
    draft, getActiveDraft,
    settings: { ai: { allowMailBodyContext: false }, accountOverrides: { [draft.accountId]: { modelMayReadMail: true } } },
  };
  const pending = Promise.withResolvers<{ text: string; cancelled?: boolean }>();
  const api = {
    streamAIChat: vi.fn<Window['electronAPI']['streamAIChat']>(() => pending.promise),
    cancelAI: vi.fn(async (_id: string) => undefined),
  };
  const request = {
    action: 'compose', context: 'Original', userInstruction: 'Make it concise.', provider: 'automatic',
  } as const;
  return { draft, access, api, request, pending, getActiveDraft };
}

describe('composer mail access', () => {
  afterEach(() => vi.useRealTimers());

  it.each(['compose', 'smartCompose'] as const)('does not dispatch %s on a denied draft account', action => {
    const { access, draft, api, request } = fixture();
    access.settings = {
      ai: { allowMailBodyContext: true },
      accountOverrides: { [draft.accountId]: { modelMayReadMail: false } },
    };
    expect(canUseComposeAI(access)).toBe(false);
    expect(requestComposeText(access, { ...request, action }, api)).toBeNull();
    expect(api.streamAIChat).not.toHaveBeenCalled();
  });

  it('uses the active draft scope and the account override, including for a new message', async () => {
    const { draft, access, api, request, pending } = fixture();
    draft.threadId = null;
    draft.replyMessageId = null;
    const job = requestComposeText(access, request, api);
    expect(api.streamAIChat).toHaveBeenCalledWith(expect.any(String), {
      action: request.action, context: request.context, userInstruction: request.userInstruction,
      mailScope: { accountId: draft.accountId, threadId: null }, conversationHistory: [],
    }, request.provider, undefined);
    pending.resolve({ text: 'Ready' });
    await expect(job?.result).resolves.toBe('Ready');
  });

  it.each(['id', 'accountId', 'threadId', 'replyMessageId'] as const)('ignores a stale %s before and after dispatch', async field => {
    const { draft, access, api, request, pending, getActiveDraft } = fixture();
    const job = requestComposeText(access, request, api);
    getActiveDraft.mockReturnValue({ ...draft, [field]: 'other' });
    expect(requestComposeText(access, request, api)).toBeNull();
    expect(api.streamAIChat).toHaveBeenCalledTimes(1);
    pending.resolve({ text: 'Late' });
    await expect(job?.result).resolves.toBeNull();
  });

  it('ignores results after an intervening edit, closing the draft or revoking access', async () => {
    for (const change of ['edit', 'close', 'revoke']) {
      const { draft, access, api, request, pending, getActiveDraft } = fixture();
      const job = requestComposeText(access, request, api);
      if (change === 'edit') getActiveDraft.mockReturnValue({ ...draft, bodyPlain: 'Keep this.' });
      if (change === 'close') getActiveDraft.mockReturnValue(null);
      if (change === 'revoke') access.settings = { ai: { allowMailBodyContext: false } };
      pending.resolve({ text: 'Late' });
      await expect(job?.result).resolves.toBeNull();
    }
  });

  it('cancels the specific request once and ignores a late completion', async () => {
    const { access, api, request, pending } = fixture();
    const job = requestComposeText(access, request, api);
    job?.cancel();
    job?.cancel();
    expect(api.cancelAI).toHaveBeenCalledExactlyOnceWith(api.streamAIChat.mock.calls[0][0]);
    await expect(job?.result).resolves.toBeNull();
    pending.resolve({ text: 'Late' });
    await expect(job?.result).resolves.toBeNull();
  });

  it('aborts timed-out Smart Compose requests in main', async () => {
    vi.useFakeTimers();
    const { access, api, request } = fixture();
    const job = requestComposeText(access, { ...request, action: 'smartCompose', timeoutMs: 4000 }, api);
    const rejected = expect(job?.result).rejects.toBeInstanceOf(AIRequestTimeoutError);
    await vi.advanceTimersByTimeAsync(4000);
    await rejected;
    expect(api.cancelAI).toHaveBeenCalledExactlyOnceWith(api.streamAIChat.mock.calls[0][0]);
  });
});
