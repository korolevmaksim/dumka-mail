import { resolveAccountSetting, type AccountSettingsSource } from '../../../../shared/accountSettings';
import { withAIRequestTimeout, AIRequestTimeoutError } from '../../../../shared/aiRequest';
import type { AIProviderPreference, Draft } from '../../../../shared/types';

export interface DraftAccess {
  draft: Draft;
  settings: AccountSettingsSource;
  getActiveDraft: () => Draft | null;
}

export function sameDraft(target: Draft, current: Draft | null): current is Draft {
  return current !== null && target.id === current.id && target.accountId === current.accountId
    && target.threadId === current.threadId && target.replyMessageId === current.replyMessageId;
}

export function canUseComposeAI({ draft, settings, getActiveDraft }: DraftAccess): boolean {
  return Boolean(draft.accountId.trim()) && sameDraft(draft, getActiveDraft())
    && resolveAccountSetting(settings, draft.accountId, 'modelMayReadMail').value;
}

interface ComposeRequest {
  action: 'compose' | 'smartCompose';
  context: string;
  userInstruction: string;
  provider: AIProviderPreference;
  model?: string;
  timeoutMs?: number;
}

// The chat transport supports cancellation and rechecks the account in main.
// All mail (including selected text) must stay in the permission-gated context.
export function requestComposeText(
  access: DraftAccess,
  request: ComposeRequest,
  api: Pick<Window['electronAPI'], 'streamAIChat' | 'cancelAI'> = window.electronAPI,
) {
  const snapshot = access.getActiveDraft();
  if (!snapshot || !canUseComposeAI(access) || request.provider === 'disabled') return null;
  const id = crypto.randomUUID();
  const stopped = Promise.withResolvers<null>();
  let cancelled = false;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    stopped.resolve(null);
    void api.cancelAI(id).catch(() => console.warn('Could not cancel the compose request.'));
  };
  const response = api.streamAIChat(id, {
    action: request.action,
    mailScope: { accountId: snapshot.accountId, threadId: snapshot.threadId },
    context: request.context,
    userInstruction: request.userInstruction,
    conversationHistory: [],
  }, request.provider, request.model);
  const result = withAIRequestTimeout(Promise.race([response, stopped.promise]), request.timeoutMs).then(reply => {
    if (!reply || cancelled || reply.cancelled || !canUseComposeAI(access)) return null;
    // The store replaces this object on every edit, including unrendered ones.
    return snapshot === access.getActiveDraft() ? reply.text : null;
  }).catch((error: unknown) => {
    if (cancelled) return null;
    if (error instanceof AIRequestTimeoutError) cancel();
    throw error;
  });
  return { cancel, result };
}

export type ComposeOperation = NonNullable<ReturnType<typeof requestComposeText>>;
