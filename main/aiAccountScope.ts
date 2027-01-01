// Which accounts one model request may use (SPEC §8: "model may read mail").
//
// The request names its accounts; that list never grows while the request
// runs, so an account connected meanwhile is not searched. Every account in it
// must be permitted by the settings stored now, both when the request starts
// and before anything more is sent: one that is not stops the whole request,
// because its mail may already be part of the conversation with the provider,
// and an answer from the remaining accounts would be silently incomplete.
//
// Pure: `main/aiAccountAccess.ts` supplies the database.
import type { CalendarEvent, MailboxSearchSource } from '../shared/types';
import { MAIL_ACCESS_CHANGED_MESSAGE } from '../shared/aiAccess';
import { normalizeAccountId } from '../shared/accountSettings';
import {
  CALENDAR_ASSISTANT_PRIVACY_NOTE, CALENDAR_FREE_SLOTS_TOOL_NAME, CALENDAR_SEARCH_TOOL_NAME, findCalendarFreeSlots,
} from '../shared/calendarAssistant';
import { MAILBOX_SEARCH_TOOL_NAME, normalizeMailboxSearchLimit } from '../shared/mailboxSearchTool';
import type { AIRequest } from './ai';

export interface AIAccountAccess {
  /** Emails of the connected accounts whose mail the model may read, from the settings stored now. */
  permittedAccounts(): string[];
  calendarEvents(accountId: string, startAt: string, endAt: string): CalendarEvent[];
}

export class MailAccessError extends Error {
  constructor() {
    super(`${MAIL_ACCESS_CHANGED_MESSAGE}.`);
    this.name = 'MailAccessError';
  }
}

type ToolExecutor = (name: string, args: Record<string, unknown>) => Promise<unknown>;

const EVERY_ACCOUNT = new Set(['', 'all', 'unified']);
const DEFAULT_CALENDAR_LIMIT = 8;
const MAX_CALENDAR_LIMIT = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Lowercased, without repeats. Null when anything in it is not the id of one account. */
function accountIdList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.map(id => (typeof id === 'string' ? normalizeAccountId(id) : ''));
  return ids.some(id => EVERY_ACCOUNT.has(id)) ? null : [...new Set(ids)];
}

/**
 * A request from the renderer. It must name the account of every piece of mail
 * it carries or may search: a missing or malformed name is refused, never read
 * as "every account". Permission itself is checked by `createAccountScope`.
 */
export function requireScopedAIRequest(raw: unknown): AIRequest {
  if (!isRecord(raw)) throw new Error('Invalid AI request.');
  const policy = raw.toolPolicy === undefined ? {} : raw.toolPolicy;
  if (!isRecord(policy)) throw new Error('Invalid AI request.');
  const named = [
    ...(policy.allowMailboxSearch || policy.mailboxAccountIds !== undefined ? [accountIdList(policy.mailboxAccountIds)] : []),
    ...(policy.allowCalendarSearch || policy.calendarAccountIds !== undefined ? [accountIdList(policy.calendarAccountIds)] : []),
    ...(raw.mailScope !== undefined ? [accountIdList([isRecord(raw.mailScope) ? raw.mailScope.accountId : null])] : []),
  ];
  if (named.length === 0 || named.some(ids => !ids || ids.length === 0)) throw new Error('Invalid account in AI request.');
  return raw as unknown as AIRequest;
}

export function createAccountScope(request: AIRequest, access: AIAccountAccess | undefined) {
  // Copied once: nothing that happens later can add an account.
  const mailbox = accountIdList(request.toolPolicy?.mailboxAccountIds) ?? [];
  const calendar = accountIdList(request.toolPolicy?.calendarAccountIds) ?? [];
  const context = request.mailScope ? [normalizeAccountId(request.mailScope.accountId)] : [];
  const named = [...new Set([...mailbox, ...calendar, ...context])];

  /** Stored emails by normalized id. Throws unless every named account is permitted now. */
  function permitted(): Map<string, string> {
    if (named.length === 0) return new Map();
    const current = new Map((access?.permittedAccounts() ?? []).map(email => [normalizeAccountId(email), email]));
    if (named.some(id => !current.has(id))) throw new MailAccessError();
    return current;
  }

  /** The accounts a call may use, or why it may not run. */
  function accountsFor(granted: string[], requested: unknown): string[] | { error: string } {
    const current = permitted();
    const emails = (ids: string[]) => ids.map(id => current.get(id)!);
    if (granted.length === 0) return { error: 'This request may not search any account.' };
    if (requested === undefined || requested === null) return emails(granted);
    const id = typeof requested === 'string' ? normalizeAccountId(requested) : null;
    if (id !== null && EVERY_ACCOUNT.has(id)) return emails(granted);
    if (id !== null && granted.includes(id)) return emails([id]);
    return { error: `That account is not part of this question. Use one of: ${emails(granted).join(', ')}.` };
  }

  /** One search per account, so the tool is never asked for "every account". A failure of any fails the call. */
  async function searchEach(name: string, args: Record<string, unknown>, accounts: string[], execute: ToolExecutor) {
    const results: Array<{ sources: Array<Record<string, unknown>>; rest: Record<string, unknown> }> = [];
    for (const accountId of accounts) {
      permitted();
      const result = await execute(name, { ...args, accountId });
      if (!isRecord(result) || !Array.isArray(result.sources)) throw new Error('The local search returned no usable result.');
      if (result.sources.some(source => !isRecord(source) || normalizeAccountId(String(source.accountId ?? '')) !== normalizeAccountId(accountId))) {
        throw new Error('The local search returned a result of another account.');
      }
      const { sources, ...rest } = result;
      results.push({ sources, rest });
    }
    permitted();
    return results;
  }

  return {
    /** Before anything is sent to the provider, and before its answer is used. */
    assertPermitted(): void {
      permitted();
    },

    isLocalTool(name: string): boolean {
      return name === MAILBOX_SEARCH_TOOL_NAME || name === CALENDAR_SEARCH_TOOL_NAME || name === CALENDAR_FREE_SLOTS_TOOL_NAME;
    },

    async runLocalTool(name: string, rawArgs: unknown, execute: ToolExecutor): Promise<unknown> {
      const args = isRecord(rawArgs) ? rawArgs : {};
      const isMailbox = name === MAILBOX_SEARCH_TOOL_NAME;
      if (!(isMailbox ? request.toolPolicy?.allowMailboxSearch : request.toolPolicy?.allowCalendarSearch)) {
        return { error: `Tool "${name}" is not approved for this request.` };
      }
      const accounts = accountsFor(isMailbox ? mailbox : calendar, args.accountId);
      if (!Array.isArray(accounts)) return accounts;

      if (name === CALENDAR_FREE_SLOTS_TOOL_NAME) {
        // Free in one calendar is not free in all of them, so results cannot be
        // merged: the events of the permitted accounts are read together.
        const startAt = typeof args.startAt === 'string' ? args.startAt : '';
        const endAt = typeof args.endAt === 'string' ? args.endAt : '';
        const durationMinutes = typeof args.durationMinutes === 'number' ? args.durationMinutes : 30;
        const events = accounts.flatMap(accountId => access!.calendarEvents(accountId, startAt, endAt));
        return {
          privacyNote: CALENDAR_ASSISTANT_PRIVACY_NOTE, accountIds: accounts, startAt, endAt, durationMinutes,
          slots: findCalendarFreeSlots(events, startAt, endAt, durationMinutes),
        };
      }

      const results = await searchEach(name, args, accounts, execute);
      if (results.length === 1) return { ...results[0].rest, sources: results[0].sources };
      const warnings = results.flatMap(({ rest }) => (Array.isArray(rest.warnings) ? rest.warnings : []));
      const shared = { ...results[0].rest, accountId: null, searchedAccountIds: accounts, ...(warnings.length > 0 ? { warnings } : {}) };
      if (isMailbox) {
        const sources = results.flatMap(result => result.sources as unknown as MailboxSearchSource[]);
        return { ...shared, sources: sources.sort(byRelevance).slice(0, normalizeMailboxSearchLimit(args.limit)) };
      }
      const limit = typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.floor(args.limit) : DEFAULT_CALENDAR_LIMIT;
      return { ...shared, sources: interleave(results.map(result => result.sources)).slice(0, Math.max(1, Math.min(MAX_CALENDAR_LIMIT, limit))) };
    },
  };
}

export type AccountScope = ReturnType<typeof createAccountScope>;

function byRelevance(a: MailboxSearchSource, b: MailboxSearchSource): number {
  const date = (source: MailboxSearchSource) => Date.parse(source.receivedAt || source.lastMessageAt || '') || 0;
  return (b.score ?? 0) - (a.score ?? 0) || date(b) - date(a);
}

/** Calendar results carry no score: the best of each account first, then the second best. */
function interleave<T>(lists: T[][]): T[] {
  const longest = Math.max(0, ...lists.map(list => list.length));
  return Array.from({ length: longest }, (_, index) => lists.flatMap(list => list.slice(index, index + 1))).flat();
}
