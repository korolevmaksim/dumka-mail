import { useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { Keyboard, Plus, Trash2 } from 'lucide-react';
import { SETTINGS_BUTTON_CLASS, SETTINGS_INPUT_CLASS, SETTINGS_SELECT_CLASS, Toggle } from '../SettingsControls';
import { ShortcutGuideOverlay } from '../../layout/ShortcutGuideOverlay';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { KeyCaps, SettingRow, SettingToggleRow, SettingsCard, SettingsGroup, SettingsPage } from './SettingsPageParts';
import { shortcutPresetSummary, shortcutSwitches } from './settingsCopy';
import { shortcutGuideSections } from '../../../../../shared/shortcutGuide';
import { KEYMAP_GROUP_LABELS, shortcutPresetLabel, type KeymapGroup } from '../../../../../shared/appKeymap';
import { createSnippetTemplateId } from '../../../../../shared/snippets';
import type { ShortcutSettings, SnippetTemplate } from '../../../../../shared/types';

export function ShortcutsTab() {
  const store = useAppStore();
  const shortcuts = store.settings.shortcuts;
  const [guideOpen, setGuideOpen] = useState(false);
  const sections = shortcutGuideSections(shortcuts);
  const switches = shortcutSwitches(shortcuts);
  // `gmail` binds the same keys as `superhuman`; it is offered only to a
  // person who already has it, so the stored value never has to migrate.
  const presets: Array<ShortcutSettings['mode']> = shortcuts.mode === 'gmail'
    ? ['superhuman', 'gmail', 'appleMail']
    : ['superhuman', 'appleMail'];
  useEscapeLayer(guideOpen, () => setGuideOpen(false));

  return (
    <SettingsPage
      pageKey="shortcuts"
      title="Shortcuts"
      description="Find the key for an action, or choose which keys work. Only keys that work with these settings are listed."
      actions={(
        <button type="button" onClick={() => setGuideOpen(true)} className={SETTINGS_BUTTON_CLASS}>
          <Keyboard aria-hidden="true" className="h-4 w-4" />
          Open the shortcut guide
        </button>
      )}
    >
      <SettingsCard>
        <SettingRow
          rowKey="shortcutPreset"
          title="Keys"
          description={shortcutPresetSummary(shortcuts)}
          labelForControl
          control={({ descriptionId, controlId }) => (
            <select
              id={controlId}
              aria-describedby={descriptionId}
              value={shortcuts.mode}
              onChange={event => {
                const value = event.target.value as ShortcutSettings['mode'];
                store.updateSettings(settings => { settings.shortcuts.mode = value; });
              }}
              className={SETTINGS_SELECT_CLASS}
            >
              {presets.map(mode => <option key={mode} value={mode}>{shortcutPresetLabel(mode)}</option>)}
            </select>
          )}
        />
        {switches.map(item => (
          <SettingToggleRow
            key={item.key}
            rowKey={item.key}
            title={item.title}
            description={item.description}
            checked={item.checked}
            disabled={item.disabled}
            onChange={value => store.updateSettings(settings => { settings.shortcuts[item.key] = value; })}
          />
        ))}
      </SettingsCard>

      {sections.map(section => (
        <SettingsGroup key={section.title} title={KEYMAP_GROUP_LABELS[section.title as KeymapGroup] ?? section.title}>
          <SettingsCard>
            {section.items.map(item => (
              <div
                key={`${section.title}:${item.label}`}
                data-shortcut-row={item.label}
                className="flex items-center justify-between gap-4 px-4 py-2.5"
              >
                <span className="min-w-0 text-[calc(13px*var(--font-scale))] text-[var(--text-primary)]">{item.label}</span>
                <KeyCaps keys={item.keys} />
              </div>
            ))}
          </SettingsCard>
        </SettingsGroup>
      ))}

      <ShortcutGuideOverlay isOpen={guideOpen} settings={shortcuts} onClose={() => setGuideOpen(false)} />
    </SettingsPage>
  );
}

export function SnippetsTab() {
  const store = useAppStore();
  const updateTemplate = (id: string, updater: (template: SnippetTemplate) => SnippetTemplate) => {
    store.updateSettings(s => {
      s.snippets.templates = s.snippets.templates.map(template => (
        template.id === id ? updater(template) : template
      ));
    });
  };
  const addTemplate = () => {
    store.updateSettings(s => {
      const title = `Snippet ${s.snippets.templates.length + 1}`;
      s.snippets.templates = [
        ...s.snippets.templates,
        {
          id: createSnippetTemplateId(title, s.snippets.templates),
          title,
          trigger: '',
          body: '',
          includeSignature: s.snippets.includeSignature,
        },
      ];
    });
  };
  const deleteTemplate = (id: string) => {
    store.updateSettings(s => {
      s.snippets.templates = s.snippets.templates.filter(template => template.id !== id);
    });
  };

  const snippetToggles = [
    { key: 'enabled', title: 'Enable Snippet Expansion', desc: 'Enable matching keyword expansions' },
    { key: 'expandWithTab', title: 'Expand using Tab Key', desc: 'Trigger text expansions when pressing Tab' },
    { key: 'includeSignature', title: 'Attach Signature inside Snippet', desc: 'Append profile email signature' },
  ] as const;

  return (
    <SettingsPage
      pageKey="snippets"
      title="Snippet Templates"
      description="Create text snippets that expand automatically when writing."
    >
      <SettingsCard>
        {snippetToggles.map(item => (
          <SettingToggleRow
            key={item.key}
            rowKey={item.key}
            title={item.title}
            description={item.desc}
            checked={Boolean(store.settings.snippets[item.key])}
            onChange={(val) => store.updateSettings(s => { s.snippets[item.key] = val; })}
          />
        ))}

        <SettingRow
          rowKey="defaultSnippetTrigger"
          title="Default Snippet Keyword Trigger"
          description="The prefix that starts a snippet expansion."
          labelForControl
          control={({ controlId }) => (
            <input
              id={controlId}
              type="text"
              placeholder="e.g. ;thanks"
              className={`${SETTINGS_INPUT_CLASS} max-w-[280px]`}
              value={store.settings.snippets.defaultSnippetTrigger}
              onChange={(e) => {
                const val = e.target.value;
                store.updateSettings(s => { s.snippets.defaultSnippetTrigger = val; });
              }}
            />
          )}
        />

        <SettingRow
          rowKey="defaultSnippet"
          title="Default Expansion Content"
          description="Text inserted when the default trigger matches."
        >
          <textarea
            aria-label="Default expansion content"
            className={`${SETTINGS_INPUT_CLASS} h-auto min-h-[60px] font-mono resize-y leading-normal py-2`}
            value={store.settings.snippets.defaultSnippet}
            onChange={(e) => {
              const val = e.target.value;
              store.updateSettings(s => { s.snippets.defaultSnippet = val; });
            }}
          />
        </SettingRow>
      </SettingsCard>

      <SettingsGroup title="Template Library">
        <SettingsCard>
          <div className="flex items-center justify-between gap-3 px-4 py-[max(var(--settings-row-py),10px)]">
            <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">Named snippets available from the composer menu.</span>
            <button
              type="button"
              onClick={addTemplate}
              className={SETTINGS_BUTTON_CLASS}
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>

          {store.settings.snippets.templates.length === 0 ? (
            <div className="px-4 py-[max(var(--settings-row-py),10px)]">
              <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] italic">No saved snippet templates.</span>
            </div>
          ) : (
            store.settings.snippets.templates.map(template => (
              <div key={template.id} className="flex flex-col gap-2 px-4 py-[max(var(--settings-row-py),10px)]">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Snippet template title"
                    value={template.title}
                    onChange={(event) => updateTemplate(template.id, current => ({ ...current, title: event.target.value }))}
                    className={`${SETTINGS_INPUT_CLASS} min-w-0 flex-1 font-medium`}
                  />
                  <button
                    type="button"
                    title="Delete template"
                    aria-label={`Delete snippet template ${template.title || template.id}`}
                    onClick={() => deleteTemplate(template.id)}
                    className="flex h-[var(--settings-control-h)] w-[var(--settings-control-h)] shrink-0 items-center justify-center rounded-[var(--control-radius)] text-[var(--text-tertiary)] hover:bg-[var(--hover-row)] hover:text-[var(--danger-solid)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="text"
                  aria-label="Snippet template trigger"
                  placeholder="Trigger, e.g. ;followup"
                  value={template.trigger}
                  onChange={(event) => updateTemplate(template.id, current => ({ ...current, trigger: event.target.value }))}
                  className={SETTINGS_INPUT_CLASS}
                />
                <textarea
                  aria-label="Snippet template body"
                  value={template.body}
                  onChange={(event) => updateTemplate(template.id, current => ({ ...current, body: event.target.value }))}
                  className={`${SETTINGS_INPUT_CLASS} h-auto min-h-[72px] resize-y font-mono leading-normal py-2`}
                />
                <div className="flex items-center justify-between">
                  <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">Include signature</span>
                  <Toggle
                    checked={template.includeSignature}
                    onChange={(value) => updateTemplate(template.id, current => ({ ...current, includeSignature: value }))}
                    ariaLabel="Include signature in snippet"
                  />
                </div>
              </div>
            ))
          )}
        </SettingsCard>
      </SettingsGroup>
    </SettingsPage>
  );
}
