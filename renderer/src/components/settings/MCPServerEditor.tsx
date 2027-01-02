import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { MCPServerConfig } from '../../../../shared/types';
import { Button } from '../ui';
import { DeleteButton, LinkButton, Select, TextInput, Toggle } from './SettingsControls';
import { Field, SettingsBlock } from './tabs/SettingsPageParts';

export const MCP_TYPES: Array<{ value: MCPServerConfig['type']; label: string }> = [
  { value: 'stdio', label: 'Local command (stdio)' },
  { value: 'streamableHttp', label: 'Remote (streamable HTTP)' },
  { value: 'sse', label: 'Remote (older SSE)' },
];

interface Pair { key: string; value: string }

const toPairs = (map: Record<string, string> | undefined): Pair[] => Object.entries(map || {}).map(([key, value]) => ({ key, value: String(value) }));
const toMap = (pairs: Pair[]): Record<string, string> => Object.fromEntries(pairs.filter(pair => pair.key.trim()).map(pair => [pair.key.trim(), pair.value]));

function PairList({ label, noun, placeholder, pairs, onChange }: { label: string; noun: string; placeholder: string; pairs: Pair[]; onChange: (pairs: Pair[]) => void }) {
  const patch = (index: number, change: Partial<Pair>) => onChange(pairs.map((pair, i) => (i === index ? { ...pair, ...change } : pair)));
  return (
    <div className="st-field" role="group" aria-label={label}>
      <div className="st-line" data-between>
        <span className="st-field-label">{label}</span>
        <LinkButton icon={<Plus aria-hidden="true" />} onClick={() => onChange([...pairs, { key: '', value: '' }])}>Add {noun}</LinkButton>
      </div>
      {pairs.map((pair, index) => (
        <div key={index} className="st-line" data-nowrap>
          <TextInput width="grow" aria-label={`${noun} ${index + 1} name`} placeholder={placeholder} spellCheck={false} value={pair.key} onChange={key => patch(index, { key })} />
          <TextInput width="grow" type="password" autoComplete="off" aria-label={`${noun} ${index + 1} value`} placeholder="Value" value={pair.value} onChange={value => patch(index, { value })} />
          <DeleteButton label={`Remove ${noun} ${index + 1}`} onClick={() => onChange(pairs.filter((_, i) => i !== index))} />
        </div>
      ))}
    </div>
  );
}

export function MCPServerEditor({ server, isNew, onSave, onCancel }: {
  server: MCPServerConfig; isNew: boolean; onSave: (server: MCPServerConfig) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(server.name);
  const [type, setType] = useState(server.type);
  const [command, setCommand] = useState(server.command || '');
  const [args, setArgs] = useState(server.args ? server.args.join(', ') : '');
  const [url, setUrl] = useState(server.url || '');
  const [env, setEnv] = useState(() => toPairs(server.env));
  const [headers, setHeaders] = useState(() => toPairs(server.headers));
  const [enabled, setEnabled] = useState(server.enabled);

  const save = () => {
    if (!name.trim()) return;
    onSave({
      id: server.id,
      name: name.trim(),
      type,
      enabled,
      ...(type === 'stdio'
        ? { command: command.trim(), args: args.split(',').map(arg => arg.trim()).filter(Boolean), env: toMap(env) }
        : { url: url.trim(), headers: toMap(headers) }),
    });
  };

  return (
    <SettingsBlock inset data-mcp-editor>
      <form className="st-form" onSubmit={event => { event.preventDefault(); save(); }}>
        <span className="st-title">{isNew ? 'New MCP server' : `Edit ${server.name}`}</span>
        <div className="st-grid">
          <Field label="Name"><TextInput autoFocus value={name} placeholder="My files" onChange={setName} /></Field>
          <Field label="Connection"><Select full value={type} options={MCP_TYPES} onChange={setType} /></Field>
        </div>
        {type === 'stdio' ? (
          <>
            <div className="st-grid">
              <Field label="Command"><TextInput className="st-mono" spellCheck={false} value={command} placeholder="npx" onChange={setCommand} /></Field>
              <Field label="Arguments, separated by commas"><TextInput className="st-mono" spellCheck={false} value={args} placeholder="-y, @example/server" onChange={setArgs} /></Field>
            </div>
            <PairList label="Environment variables" noun="variable" placeholder="NAME" pairs={env} onChange={setEnv} />
          </>
        ) : (
          <>
            <Field label="Server address">
              <TextInput spellCheck={false} value={url} placeholder={type === 'sse' ? 'http://localhost:3000/sse' : 'http://localhost:3000/mcp'} onChange={setUrl} />
            </Field>
            <PairList label="HTTP headers" noun="header" placeholder="Authorization" pairs={headers} onChange={setHeaders} />
          </>
        )}
        <div className="st-line" data-between>
          <span className="st-line"><Toggle checked={enabled} onChange={setEnabled} ariaLabel="Server on" />On</span>
          <span className="st-line">
            <Button variant="ghost" onClick={onCancel}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!name.trim()}>Save server</Button>
          </span>
        </div>
      </form>
    </SettingsBlock>
  );
}
