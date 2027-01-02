// What the reply dock at the bottom of the reader shows. Pure so the state
// table can be tested without React.
import type { AgentDraftState, ModelStatus } from '../stores/useAgentPrep';
import type { Decision } from '../../../shared/types';

export type ReplyDockMode =
  /** No messages yet: nothing to reply to. */
  | 'hidden'
  /** The inline editor for this thread is open. */
  | 'editing'
  /** This thread's reply is popped out into the floating composer. */
  | 'floating'
  /** A saved draft exists: one line, `R` to continue. */
  | 'saved'
  /** The agent's draft is shown, not focused; Send sends it as shown. */
  | 'prepared'
  /** The agent is preparing a draft. */
  | 'preparing'
  /** The model failed: `Draft unavailable` + Retry, empty editor for manual writing. */
  | 'unavailable'
  /** Plain reply strip (no agent involvement). */
  | 'idle';

export interface ReplyDockInput {
  hasMessages: boolean;
  inlineDraftActive: boolean;
  floatingDraftActive: boolean;
  savedDraft: boolean;
  modelStatus: ModelStatus;
  decision: Decision | null;
  agentDraft: AgentDraftState;
  /**
   * The account has drafts prepared ahead of time (background sorting and
   * "Prepare reply drafts in advance" both on). Off by default: a draft is
   * then written only when the user asks for one.
   */
  draftsInAdvance: boolean;
}

/**
 * Whether the agent prepares a draft for this thread without being asked:
 * only with drafts in advance on, and only for threads that need a reply.
 */
export function draftPreparedInAdvance(modelStatus: ModelStatus, decision: Decision | null, draftsInAdvance: boolean): boolean {
  if (!draftsInAdvance || modelStatus === 'none') return false;
  if (decision === 'reply') return true;
  // With the model unreachable the inbox falls back to rule sections (People).
  return modelStatus === 'unreachable' && decision === 'people';
}

export function resolveReplyDockMode(input: ReplyDockInput): ReplyDockMode {
  if (!input.hasMessages) return 'hidden';
  if (input.inlineDraftActive) return 'editing';
  if (input.floatingDraftActive) return 'floating';
  if (input.savedDraft) return 'saved';
  if (input.modelStatus === 'none') return 'idle';
  // A draft exists, is being written or failed because the user asked for it
  // (`Draft a reply`) or because it was prepared in advance.
  const { status, bodyPlain } = input.agentDraft;
  if (status === 'ready' && bodyPlain.trim()) return 'prepared';
  if (status === 'error') return 'unavailable';
  if (status === 'loading') return 'preparing';
  // A draft that should have been prepared in advance, but the model is down.
  if (input.modelStatus === 'unreachable' && draftPreparedInAdvance(input.modelStatus, input.decision, input.draftsInAdvance)) return 'unavailable';
  return 'idle';
}

/**
 * While the user edits, a draft from the agent that arrives later is only
 * offered (`Use the draft`), never written into the editor.
 */
export function shouldOfferPreparedDraft(input: {
  mode: ReplyDockMode;
  modelStatus: ModelStatus;
  agentDraft: AgentDraftState;
  draftCameFromAgent: boolean;
}): boolean {
  if (input.mode !== 'editing') return false;
  if (input.draftCameFromAgent) return false;
  if (input.modelStatus === 'none') return false;
  return input.agentDraft.status === 'ready' && input.agentDraft.bodyPlain.trim().length > 0;
}

/**
 * Whether `Draft a reply` is offered: a model is set up and the account lets
 * mail text reach it. The request is made only when the user presses it.
 */
export function canDraftOnRequest(modelStatus: ModelStatus, modelMayReadMail: boolean): boolean {
  return modelStatus !== 'none' && modelMayReadMail;
}

/**
 * A set of ids that keeps only the most recently added `limit` entries, so
 * module-level bookkeeping (drafts that started as the agent's text) cannot
 * grow for the life of the app.
 */
export interface BoundedIdSet {
  add(id: string): void;
  has(id: string): boolean;
  delete(id: string): void;
  readonly size: number;
}

export function createBoundedIdSet(limit: number): BoundedIdSet {
  const max = Math.max(1, Math.floor(limit));
  const ids = new Set<string>();
  return {
    add(id) {
      // Re-adding refreshes recency (Set keeps insertion order).
      ids.delete(id);
      ids.add(id);
      while (ids.size > max) {
        const oldest = ids.values().next().value;
        if (oldest === undefined) break;
        ids.delete(oldest);
      }
    },
    has: id => ids.has(id),
    delete: id => { ids.delete(id); },
    get size() { return ids.size; },
  };
}

/** How many agent-started drafts the dock remembers (only the open one matters). */
export const AGENT_DRAFT_ID_LIMIT = 50;

/** "Reply to Priya and Nora…" for the collapsed field. */
export function replyPrompt(names: readonly string[]): string {
  const list = names.map(name => name.trim()).filter(Boolean);
  if (list.length === 0) return 'Reply…';
  if (list.length === 1) return `Reply to ${list[0]}…`;
  if (list.length === 2) return `Reply to ${list[0]} and ${list[1]}…`;
  return `Reply to ${list[0]} and ${list.length - 1} others…`;
}

/** The written part of a saved reply on one line, without the quote and the signature. */
export function draftPreview(bodyPlain: string, signature = ''): string {
  let text = bodyPlain.replace(/\r\n?/g, '\n');
  const quote = /(?:^|\n)On [^\n]{5,300} wrote:\s*(?:\n|$)/.exec(text);
  if (quote) text = text.slice(0, quote.index);
  const flat = (value: string) => value.replace(/\s+/g, ' ').trim();
  let line = flat(text);
  const signed = flat(signature);
  if (signed && line.endsWith(signed)) line = line.slice(0, line.length - signed.length).trim();
  return line.slice(0, 200);
}

/**
 * The message a sync stored that the open reader does not show yet, or null.
 * The reader keeps its messages while the conversation's signals move on, and
 * an AI draft is written for the stored ones. Only an id missing from the
 * loaded messages counts: Gmail's order and the stored order may differ.
 */
export function unloadedMessageId(
  signalledId: string | null | undefined,
  loaded: readonly { id: string }[],
  draft: AgentDraftState,
): string | null {
  if (loaded.length === 0) return null;
  const known = (id: string) => loaded.some(message => message.id === id);
  if (signalledId && !known(signalledId)) return signalledId;
  if (draft.status === 'ready' && draft.sourceMessageId && !known(draft.sourceMessageId)) return draft.sourceMessageId;
  return null;
}

/** A ready AI draft may only be attached to the very message it answers. */
export function draftAnswers(draft: AgentDraftState, message: { id: string } | null | undefined): boolean {
  return draft.status === 'ready' && Boolean(message) && Boolean(draft.sourceMessageId) && draft.sourceMessageId === message?.id;
}

/**
 * The message a reply draft answers, when that is certain. A draft records it
 * only by RFC Message-ID; without one, only a conversation of a single message
 * leaves no doubt.
 */
export function answeredMessage<T extends { rfcMessageId?: string | null }>(messages: readonly T[], replyMessageId: string | null | undefined): T | null {
  const id = replyMessageId?.trim();
  if (!id) return messages.length === 1 && !messages[0].rfcMessageId?.trim() ? messages[0] : null;
  const matches = messages.filter(message => message.rfcMessageId?.trim() === id);
  return matches.length === 1 ? matches[0] : null;
}
