// Mail access of `api:completeAI`, from the stored settings to the provider call.
import fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ settings: '{}' as string | null, accounts: [] as string[] }));
const mcp = vi.hoisted(() => ({ whenReady: vi.fn(async () => {}), getActiveTools: vi.fn(), executeTool: vi.fn() }));
const provider = vi.hoisted(() => ({ preference: 'openAI' }));

vi.mock('../main/database', () => ({
  SettingsRepo: { get: () => db.settings },
  AccountsRepo: { list: () => db.accounts.map(email => ({ email })) },
  CalendarEventsRepo: { listBetween: () => [] },
}));
vi.mock('../main/mcpManager', () => ({ MCPManager: mcp }));
vi.mock('../main/agentActionProposalResolver', () => ({ resolveAgentActionProposals: vi.fn() }));
vi.mock('../main/aiConfig', () => ({
  getAIProviderDescriptor: async () => ({ preference: provider.preference, displayName: 'Test', model: 'test-model', status: 'Configured' }),
  loadAIConfigAsync: async () => ({ OPENAI_API_KEY: 'k', ANTHROPIC_API_KEY: 'k', GEMINI_API_KEY: 'k', OPENROUTER_API_KEY: 'k' }),
}));

import { completeAI, type AIRequest } from '../main/ai';
import { aiAccountAccess, isMailAccessPermitted, readAgentSettings } from '../main/aiAccountAccess';
import { isMailAccessError } from '../shared/aiAccess';

const A = 'a@example.test';
const B = 'b@example.test';
const store = (off: string[], allowMailBodyContext = true) => {
  db.settings = JSON.stringify({ ai: { allowMailBodyContext }, accountOverrides: Object.fromEntries(off.map(email => [email, { modelMayReadMail: false }])) });
};

const question: AIRequest = {
  action: 'chat', context: 'None', conversationHistory: [], userInstruction: 'Find the roof offer',
  toolPolicy: { enabled: false, allowMailboxSearch: true, mailboxAccountIds: [A] },
};
const ask = () => completeAI(question, 'automatic', undefined, { accountAccess: aiAccountAccess });

const args = { query: 'roof', accountId: 'all' };
const toolCalls: Record<string, object> = {
  openAI: { choices: [{ message: { tool_calls: [{ id: '1', function: { name: 'searchMailbox', arguments: JSON.stringify(args) } }] } }] },
  anthropic: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: '1', name: 'searchMailbox', input: args }] },
  gemini: { candidates: [{ content: { parts: [{ functionCall: { name: 'searchMailbox', args } }] } }] },
};
toolCalls.openRouter = toolCalls.openAI;
const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', fetchMock);
  provider.preference = 'openAI';
  db.accounts = [A, B];
  store([B]);
  mcp.getActiveTools.mockReturnValue([{ name: 'searchMailbox', description: '', inputSchema: {}, source: 'mailbox' }]);
  mcp.executeTool.mockResolvedValue({ sources: [] });
  fetchMock.mockReset();
});

describe('permitted accounts', () => {
  it('follow the account setting, then the app setting', () => {
    expect(aiAccountAccess.permittedAccounts()).toEqual([A]);
    store([], false);
    expect(aiAccountAccess.permittedAccounts()).toEqual([]);
  });
  it.each(['', '{broken', 'null', '[]'])('are none when the settings are unreadable (%s)', value => {
    db.settings = value;
    expect(readAgentSettings().ai?.allowMailBodyContext).toBe(false);
    expect(aiAccountAccess.permittedAccounts()).toEqual([]);
  });
});

describe('api:streamAIChat access', () => {
  it('needs a connected account that allows it, in any case of its address', () => {
    expect(isMailAccessPermitted(' A@Example.test')).toBe(true);
    expect(isMailAccessPermitted(B)).toBe(false);
    expect(isMailAccessPermitted('unknown@example.test')).toBe(false);
    expect(isMailAccessPermitted('')).toBe(false);
  });
  it('is refused when settings or accounts cannot be read', () => {
    db.settings = '{broken';
    expect(isMailAccessPermitted(A)).toBe(false);
    store([]);
    vi.spyOn(aiAccountAccess, 'permittedAccounts').mockImplementationOnce(() => { throw new Error('database is locked'); });
    expect(isMailAccessPermitted(A)).toBe(false);
  });
  it('is required by the handler', () => {
    const source = fs.readFileSync(new URL('../main/index.ts', import.meta.url), 'utf8');
    const handler = source.slice(source.indexOf("registerSecureHandler('api:streamAIChat'"), source.indexOf("registerSecureHandler('api:listProviderModels'"));
    expect(handler).toContain('requireMailAccess: () => isMailAccessPermitted(accountId)');
  });
});

describe('completeAI', () => {
  it('sends nothing when an account of the question is not permitted or not connected', async () => {
    store([A]);
    await expect(ask()).rejects.toSatisfy(isMailAccessError);
    store([]);
    db.accounts = [B];
    await expect(ask()).rejects.toSatisfy(isMailAccessError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(Object.keys(toolCalls))('with %s, searches only the granted account and sends no result after access is turned off', async preference => {
    provider.preference = preference;
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(toolCalls[preference])));
    mcp.executeTool.mockImplementation(async () => {
      store([A, B]);
      return { sources: [] };
    });
    await expect(ask()).rejects.toSatisfy(isMailAccessError);
    expect(mcp.executeTool.mock.calls).toEqual([['searchMailbox', { query: 'roof', accountId: A }]]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not use an answer that arrives after access was turned off', async () => {
    fetchMock.mockImplementation(async () => {
      store([A, B]);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'answer' } }] }));
    });
    await expect(ask()).rejects.toSatisfy(isMailAccessError);
  });

  it('still answers internal requests that name no account', async () => {
    store([A, B]);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'draft' } }] })));
    const { toolPolicy: _none, ...internal } = question;
    expect((await completeAI(internal, 'automatic')).text).toBe('draft');
  });

  it('is reached from the renderer only with a checked scope and the stored settings', () => {
    const source = fs.readFileSync(new URL('../main/index.ts', import.meta.url), 'utf8');
    expect(source.match(/completeAI\(/g)).toHaveLength(1);
    expect(source).toContain('completeAI(requireScopedAIRequest(request), preference, overrideModel, { accountAccess: aiAccountAccess })');
  });
});
