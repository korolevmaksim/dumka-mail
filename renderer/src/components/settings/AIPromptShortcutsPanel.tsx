import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { Button, IconButton, Tag } from '../ui';
import { ConfirmDialog } from './ConfirmDialog';
import { Field, SettingRow, SettingsBlock, SettingsCard, SettingsEmpty, SettingsGroup } from './tabs/SettingsPageParts';
import { useAppStore } from '../../stores/AppStore';
import { DeleteButton, LinkButton, TextArea, TextInput, Toggle } from './SettingsControls';
import { emitToast } from '../../lib/toastBus';
import type { AIPromptShortcut } from '../../../../shared/types';

interface ShortcutDraft {
  id?: string;
  title: string;
  instruction: string;
  requiresThread: boolean;
}

function emptyDraft(): ShortcutDraft {
  return {
    title: '',
    instruction: '',
    requiresThread: true,
  };
}

function draftFromShortcut(shortcut: AIPromptShortcut): ShortcutDraft {
  return {
    id: shortcut.id,
    title: shortcut.title,
    instruction: shortcut.instruction,
    requiresThread: shortcut.requiresThread,
  };
}

export function AIPromptShortcutsPanel() {
  const store = useAppStore();
  const shortcuts = store.settings.ai.promptShortcuts || [];
  const [draft, setDraft] = useState<ShortcutDraft | null>(null);
  const [toDelete, setToDelete] = useState<AIPromptShortcut | null>(null);

  const saveDraft = () => {
    if (!draft) return;
    const title = draft.title.trim();
    const instruction = draft.instruction.trim();

    if (!title || !instruction) {
      emitToast({ type: 'warning', message: 'Add both a title and a prompt.' });
      return;
    }

    const shortcut: AIPromptShortcut = {
      id: draft.id || crypto.randomUUID(),
      title,
      instruction,
      requiresThread: draft.requiresThread,
    };

    void store.updateSettings(settings => {
      const current = settings.ai.promptShortcuts || [];
      settings.ai.promptShortcuts = draft.id
        ? current.map(item => item.id === draft.id ? shortcut : item)
        : [...current, shortcut];
    });
    setDraft(null);
  };

  const deleteShortcut = (shortcut: AIPromptShortcut) => {
    void store.updateSettings(settings => {
      settings.ai.promptShortcuts = (settings.ai.promptShortcuts || []).filter(item => item.id !== shortcut.id);
    });
    if (draft?.id === shortcut.id) {
      setDraft(null);
    }
  };

  return (
    <SettingsGroup title="Saved prompts" anchor="prompts" note="Questions you ask often, one click away in Ask Dumka."
      actions={!draft && <LinkButton icon={<Plus aria-hidden="true" />} onClick={() => setDraft(emptyDraft())}>New prompt</LinkButton>}>
      {toDelete && (
        <ConfirmDialog title="Delete this prompt?" confirmLabel="Delete" onClose={() => setToDelete(null)} onConfirm={() => deleteShortcut(toDelete)}>
          “{toDelete.title}” will be removed from Ask Dumka.
        </ConfirmDialog>
      )}
      <SettingsCard>
        {draft && (
          <SettingsBlock inset>
            <form className="st-form" onSubmit={event => { event.preventDefault(); saveDraft(); }}>
              <Field label="Name">
                <TextInput autoFocus value={draft.title} placeholder="Explain the request"
                  onChange={title => setDraft(current => current ? { ...current, title } : current)} />
              </Field>
              <Field label="Prompt">
                <TextArea rows={4} value={draft.instruction} placeholder="Explain what the sender wants and what I should do next"
                  onChange={instruction => setDraft(current => current ? { ...current, instruction } : current)} />
              </Field>
              <div className="st-line" data-between>
                <span className="st-line">
                  <Toggle checked={draft.requiresThread} ariaLabel="About the open conversation"
                    onChange={value => setDraft(current => current ? { ...current, requiresThread: value } : current)} />
                  About the open conversation
                </span>
                <span className="st-line">
                  <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
                  <Button type="submit" variant="primary" disabled={!draft.title.trim() || !draft.instruction.trim()}>Save</Button>
                </span>
              </div>
            </form>
          </SettingsBlock>
        )}
        {shortcuts.length === 0 && !draft && <SettingsEmpty>No saved prompts yet.</SettingsEmpty>}
        {shortcuts.map(shortcut => (
          <SettingRow key={shortcut.id} rowKey={`prompt-${shortcut.id}`} title={shortcut.title} description={shortcut.instruction} clamp
            badge={<Tag>{shortcut.requiresThread ? 'Open conversation' : 'All mail'}</Tag>}
            control={() => (
              <>
                <IconButton icon={Pencil} label={`Edit ${shortcut.title}`} onClick={() => setDraft(draftFromShortcut(shortcut))} />
                <DeleteButton label={`Delete ${shortcut.title}`} onClick={() => setToDelete(shortcut)} />
              </>
            )} />
        ))}
      </SettingsCard>
    </SettingsGroup>
  );
}
