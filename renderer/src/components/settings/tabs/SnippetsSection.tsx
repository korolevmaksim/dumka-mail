import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { createSnippetTemplateId } from '../../../../../shared/snippets';
import type { SnippetTemplate } from '../../../../../shared/types';
import { Button, IconButton, Tag } from '../../ui';
import { DeleteButton, LinkButton, TextArea, TextInput } from '../SettingsControls';
import { useRevealable } from '../settingsContext';
import { Field, SettingRow, SettingToggleRow, SettingsBlock, SettingsCard, SettingsEmpty, SettingsGroup } from './SettingsPageParts';

const DEFAULT_ID = '::default::';
const TOKEN_HINT = 'Placeholders: {first_name}, {full_name}, {role} and {company} come from your profile.';

function SnippetEditor({ snippet, onChange, onDone, named = true }: {
  snippet: SnippetTemplate; onChange: (patch: Partial<SnippetTemplate>) => void; onDone: () => void; named?: boolean;
}) {
  return (
    <SettingsBlock inset data-snippet-editor={snippet.id}>
      <div className="st-grid">
        {named && <Field label="Name"><TextInput autoFocus value={snippet.title} onChange={title => onChange({ title })} /></Field>}
        <Field label="Shortcut"><TextInput value={snippet.trigger} placeholder=";thanks" spellCheck={false} onChange={trigger => onChange({ trigger })} /></Field>
      </div>
      <Field label="Text" hint={TOKEN_HINT}>
        <TextArea rows={4} value={snippet.body} onChange={body => onChange({ body })} />
      </Field>
      <div className="st-line" data-end><Button size="sm" onClick={onDone}>Done</Button></div>
    </SettingsBlock>
  );
}

export function SnippetsSection() {
  const store = useAppStore();
  const snippets = store.settings.snippets;
  const [defaultOpen, setDefaultOpen] = useRevealable(['defaultSnippet']);
  const [editing, setEditing] = useState<string | null>(null);
  const edit = (id: string | null) => { setEditing(id); setDefaultOpen(id === DEFAULT_ID); };

  const update = (id: string, patch: Partial<SnippetTemplate>) => {
    void store.updateSettings(settings => {
      settings.snippets.templates = settings.snippets.templates.map(item => (item.id === id ? { ...item, ...patch } : item));
    });
  };
  const add = () => {
    const title = `Snippet ${snippets.templates.length + 1}`;
    const id = createSnippetTemplateId(title, snippets.templates);
    void store.updateSettings(settings => {
      settings.snippets.templates = [...settings.snippets.templates, { id, title, trigger: '', body: '', includeSignature: settings.snippets.includeSignature }];
    });
    edit(id);
  };
  const remove = (id: string) => {
    void store.updateSettings(settings => { settings.snippets.templates = settings.snippets.templates.filter(item => item.id !== id); });
  };

  const fallback: SnippetTemplate = {
    id: DEFAULT_ID, title: 'Default snippet', trigger: snippets.defaultSnippetTrigger, body: snippets.defaultSnippet, includeSignature: snippets.includeSignature,
  };
  const updateFallback = (patch: Partial<SnippetTemplate>) => {
    void store.updateSettings(settings => {
      if (patch.trigger !== undefined) settings.snippets.defaultSnippetTrigger = patch.trigger;
      if (patch.body !== undefined) settings.snippets.defaultSnippet = patch.body;
      if (patch.includeSignature !== undefined) settings.snippets.includeSignature = patch.includeSignature;
    });
  };

  const entry = (snippet: SnippetTemplate, open: boolean, onChange: (patch: Partial<SnippetTemplate>) => void, named: boolean) => {
    const name = snippet.title || 'Untitled snippet';
    return (
      <div key={snippet.id}>
        <SettingRow rowKey={named ? `snippet-${snippet.id}` : 'defaultSnippet'} title={name} clamp
          badge={snippet.trigger ? <Tag>{snippet.trigger}</Tag> : undefined}
          description={snippet.body.trim() || 'Empty'}
          control={() => (
            <>
              <IconButton icon={Pencil} label={`Edit ${name}`} active={open} aria-expanded={open} onClick={() => edit(open ? null : snippet.id)} />
              {named && <DeleteButton label={`Delete ${name}`} onClick={() => remove(snippet.id)} />}
            </>
          )} />
        {open && (
          <>
            <SnippetEditor snippet={snippet} onChange={onChange} onDone={() => edit(null)} named={named} />
            <SettingToggleRow rowKey={`snippet-signature-${snippet.id}`} title="Add my signature" compact
              description={named ? 'When the message does not have one yet' : 'When the message does not have one yet. New snippets start with this choice'}
              checked={snippet.includeSignature} onChange={includeSignature => onChange({ includeSignature })} />
          </>
        )}
      </div>
    );
  };

  return (
    <SettingsGroup title="Snippets" anchor="snippets" note="Saved text you insert while writing."
      actions={<LinkButton icon={<Plus aria-hidden="true" />} onClick={add}>New snippet</LinkButton>}>
      <SettingsCard>
        <SettingToggleRow rowKey="snippetsEnabled" title="Use snippets"
          description={snippets.enabled ? 'Snippets are available in the composer' : 'Snippets are kept here but not offered in the composer'}
          checked={snippets.enabled}
          onChange={value => { void store.updateSettings(settings => { settings.snippets.enabled = value; }); }} />
        <SettingToggleRow rowKey="expandWithTab" title="Insert with Tab"
          description={snippets.expandWithTab ? 'Type a snippet’s shortcut and press Tab' : 'Snippets are inserted from the composer menu only'}
          checked={snippets.expandWithTab} disabled={!snippets.enabled}
          onChange={value => { void store.updateSettings(settings => { settings.snippets.expandWithTab = value; }); }} />
      </SettingsCard>
      <SettingsCard label="Your snippets">
        {snippets.templates.map(snippet => entry(snippet, editing === snippet.id && !defaultOpen, patch => update(snippet.id, patch), true))}
        {entry(fallback, defaultOpen, updateFallback, false)}
        {snippets.templates.length === 0 && <SettingsEmpty>You have not added snippets of your own yet.</SettingsEmpty>}
      </SettingsCard>
    </SettingsGroup>
  );
}
