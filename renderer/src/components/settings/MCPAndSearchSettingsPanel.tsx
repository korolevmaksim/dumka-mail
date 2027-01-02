import { useEffect, useState } from 'react';
import { Globe, Pencil, Plus, Terminal } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import type { MCPServerConfig, SearchProviderConfig, SearchProvidersSettings } from '../../../../shared/types';
import { Button, IconButton, Tag } from '../ui';
import { ConfirmDialog } from './ConfirmDialog';
import { MCPServerEditor } from './MCPServerEditor';
import { DeleteButton, LinkButton, StatusText, TextInput, Toggle } from './SettingsControls';
import { useRevealable } from './settingsContext';
import { countLabel, errorMessage } from './settingsValues';
import { SettingRow, SettingToggleRow, SettingsAnchor, SettingsBlock, SettingsCard, SettingsEmpty, SettingsGroup } from './tabs/SettingsPageParts';

type SearchId = keyof SearchProvidersSettings;
const SEARCH_PROVIDERS: Array<{ id: SearchId; name: string; keyLabel: string; placeholder: string }> = [
  { id: 'tavily', name: 'Tavily', keyLabel: 'Tavily API key', placeholder: 'tvly-…' },
  { id: 'brave', name: 'Brave Search', keyLabel: 'Brave Search token', placeholder: 'Subscription token' },
  { id: 'perplexity', name: 'Perplexity', keyLabel: 'Perplexity API key', placeholder: 'API key' },
];
const TYPE_TAGS: Record<MCPServerConfig['type'], string> = { stdio: 'Local', streamableHttp: 'HTTP', sse: 'SSE' };

function normalize(stored: Partial<SearchProvidersSettings> | undefined): SearchProvidersSettings {
  const one = (id: SearchId): SearchProviderConfig => ({ enabled: stored?.[id]?.enabled || false, apiKey: stored?.[id]?.apiKey || '' });
  return { tavily: one('tavily'), brave: one('brave'), perplexity: one('perplexity') };
}

function WebSearchSection() {
  const store = useAppStore();
  const stored = store.settings.searchProviders;
  const storedKey = JSON.stringify(normalize(stored));
  const [draft, setDraft] = useState(() => normalize(stored));
  // Only a real change of the stored providers replaces what is being typed.
  useEffect(() => setDraft(normalize(JSON.parse(storedKey))), [storedKey]);
  const dirty = JSON.stringify(draft) !== storedKey;
  const patch = (id: SearchId, change: Partial<SearchProviderConfig>) => setDraft(current => ({ ...current, [id]: { ...current[id], ...change } }));
  const save = async () => {
    await store.updateSettings(settings => { settings.searchProviders = draft; });
    emitToast({ type: 'success', message: 'Web search settings saved.' });
  };
  return (
    <SettingsGroup title="Web search" anchor="web-search">
      <SettingsCard>
        {SEARCH_PROVIDERS.map(provider => (
          <SettingToggleRow key={provider.id} rowKey={`search-${provider.id}`} title={provider.name} checked={draft[provider.id].enabled}
            onChange={enabled => patch(provider.id, { enabled })}>
            {draft[provider.id].enabled && (
              <TextInput type="password" autoComplete="off" aria-label={provider.keyLabel} placeholder={provider.placeholder}
                value={draft[provider.id].apiKey} onChange={apiKey => patch(provider.id, { apiKey })} />
            )}
          </SettingToggleRow>
        ))}
        {dirty && (
          <SettingsBlock inset>
            <div className="st-line" data-end>
              <span className="st-desc st-fill">Unsaved changes</span>
              <Button size="sm" variant="ghost" onClick={() => setDraft(normalize(stored))}>Discard</Button>
              <Button size="sm" variant="primary" onClick={() => void save()}>Save web search</Button>
            </div>
          </SettingsBlock>
        )}
      </SettingsCard>
    </SettingsGroup>
  );
}

type Check = { status: 'checking' } | { status: 'ok'; tools: number } | { status: 'error'; message: string };

function MCPServersSection() {
  const store = useAppStore();
  const servers = store.settings.mcpServers || [];
  const [editing, setEditing] = useState<MCPServerConfig | null>(null);
  const [toDelete, setToDelete] = useState<MCPServerConfig | null>(null);
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const change = (updater: (list: MCPServerConfig[]) => MCPServerConfig[]) =>
    store.updateSettings(settings => { settings.mcpServers = updater(settings.mcpServers || []); });

  const save = async (server: MCPServerConfig) => {
    await change(list => (list.some(item => item.id === server.id) ? list.map(item => (item.id === server.id ? server : item)) : [...list, server]));
    setEditing(null);
  };
  const test = async (server: MCPServerConfig) => {
    const report = (check: Check) => setChecks(current => ({ ...current, [server.id]: check }));
    report({ status: 'checking' });
    try {
      const result = await store.verifyMCPServer(server);
      report(result.success ? { status: 'ok', tools: result.toolsCount ?? 0 } : { status: 'error', message: result.error || 'Could not connect.' });
    } catch (error) {
      report({ status: 'error', message: errorMessage(error) });
    }
  };

  return (
    <SettingsGroup title="MCP servers" anchor="mcp-servers"
      actions={!editing && (
        <LinkButton icon={<Plus aria-hidden="true" />} onClick={() => setEditing({ id: crypto.randomUUID(), name: '', type: 'stdio', enabled: true })}>Add server</LinkButton>
      )}>
      {toDelete && (
        <ConfirmDialog title="Remove this server?" confirmLabel="Remove" onClose={() => setToDelete(null)}
          onConfirm={() => void change(list => list.filter(item => item.id !== toDelete.id))}>
          “{toDelete.name}” and its saved settings are removed.
        </ConfirmDialog>
      )}
      <SettingsCard>
        {editing && <MCPServerEditor key={editing.id} server={editing} isNew={!servers.some(item => item.id === editing.id)}
          onSave={server => void save(server)} onCancel={() => setEditing(null)} />}
        {servers.length === 0 && !editing && <SettingsEmpty>No MCP servers connected.</SettingsEmpty>}
        {servers.map(server => {
          const check = checks[server.id];
          return (
            <SettingRow key={server.id} rowKey={`mcp-${server.id}`} title={server.name}
              leading={server.type === 'stdio' ? <Terminal aria-hidden="true" /> : <Globe aria-hidden="true" />}
              badge={<Tag>{TYPE_TAGS[server.type] ?? server.type}</Tag>}
              description={<span className="st-mono">{server.type === 'stdio' ? [server.command, ...(server.args || [])].join(' ') : server.url}</span>}
              control={() => (
                <>
                  {server.enabled && <Button size="sm" disabled={check?.status === 'checking'} onClick={() => void test(server)}>{check?.status === 'checking' ? 'Testing…' : 'Test'}</Button>}
                  <Toggle checked={server.enabled} ariaLabel={`Use ${server.name}`}
                    onChange={enabled => void change(list => list.map(item => (item.id === server.id ? { ...item, enabled } : item)))} />
                  <IconButton icon={Pencil} label={`Edit ${server.name}`} onClick={() => setEditing(server)} />
                  <DeleteButton label={`Remove ${server.name}`} onClick={() => setToDelete(server)} />
                </>
              )}>
              {server.enabled && check?.status === 'ok' && <StatusText tone="success">Connected · {countLabel(check.tools, 'tool')}</StatusText>}
              {server.enabled && check?.status === 'error' && <StatusText tone="error">{check.message}</StatusText>}
            </SettingRow>
          );
        })}
      </SettingsCard>
    </SettingsGroup>
  );
}

export function MCPAndSearchSettingsPanel() {
  const store = useAppStore();
  const on = store.settings.ai.externalToolsEnabled;
  const [open, setOpen] = useRevealable(['mcp', 'web-search', 'mcp-servers']);
  const search = normalize(store.settings.searchProviders);
  const configured = SEARCH_PROVIDERS.filter(provider => search[provider.id].enabled).map(provider => provider.name);
  const servers = store.settings.mcpServers?.length ?? 0;
  const summary = [...configured, ...(servers ? [countLabel(servers, 'MCP server')] : [])].join(', ') || 'Nothing set up yet';

  return (
    <SettingsAnchor anchor="mcp">
      <SettingsGroup title="Tools">
        <SettingsCard>
          <SettingToggleRow rowKey="externalToolsEnabled" title="Let Ask Dumka use tools"
            description="Web search and connected MCP servers, only when you chat with Ask Dumka" checked={on}
            onChange={value => { void store.updateSettings(settings => { settings.ai.externalToolsEnabled = value; }); }} />
          <SettingRow rowKey="toolsSetup" title="Web search and MCP servers" description={on ? summary : `${summary}. Used only when tools are on`}
            control={() => <Button size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Configure'}</Button>} />
        </SettingsCard>
      </SettingsGroup>
      {open && <><WebSearchSection /><MCPServersSection /></>}
    </SettingsAnchor>
  );
}
