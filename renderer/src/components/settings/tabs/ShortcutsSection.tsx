import { useId, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { KEYMAP_GROUP_LABELS, shortcutPresetLabel, type KeymapGroup } from '../../../../../shared/appKeymap';
import { shortcutGuideSections } from '../../../../../shared/shortcutGuide';
import type { ShortcutSettings } from '../../../../../shared/types';
import { LinkButton } from '../SettingsControls';
import { useRevealable } from '../settingsContext';
import { GeneralToggleRow } from './GeneralToggleRow';
import { KeyCaps, SettingSelectRow, SettingToggleRow, SettingsBlock, SettingsCard, SettingsEmpty, SettingsGroup } from './SettingsPageParts';
import { shortcutPresetSummary, shortcutSwitches, type ShortcutSwitchCopy } from './settingsCopy';

function ShortcutSwitch({ item, before }: { item: ShortcutSwitchCopy; before?: ReactNode }) {
  const store = useAppStore();
  return (
    <SettingToggleRow rowKey={item.key} title={item.title} description={item.description} checked={item.checked}
      disabled={item.disabled} before={before}
      onChange={value => { void store.updateSettings(settings => { settings.shortcuts[item.key] = value; }); }} />
  );
}

function ShortcutList({ id }: { id: string }) {
  const store = useAppStore();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const sections = shortcutGuideSections(store.settings.shortcuts)
    .map(section => ({
      title: KEYMAP_GROUP_LABELS[section.title as KeymapGroup] ?? section.title,
      items: section.items.filter(item => !needle || `${item.label} ${item.keys}`.toLowerCase().includes(needle)),
    }))
    .filter(section => section.items.length > 0);
  return (
    <div id={id} data-settings-anchor="shortcutList">
      <SettingsBlock inset>
        <div className="ui-search">
          <Search aria-hidden="true" />
          <input type="text" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a shortcut" aria-label="Find a shortcut" />
        </div>
      </SettingsBlock>
      <div className="st-scroll">
        {sections.length === 0 && <SettingsEmpty>No shortcut matches “{query}”.</SettingsEmpty>}
        {sections.map(section => (
          <div key={section.title} role="group" aria-label={section.title}>
            <div className="st-list-label">{section.title}</div>
            {section.items.map(item => (
              <div key={`${section.title}:${item.label}`} data-shortcut-row={item.label} className="st-row" data-compact>
                <div className="st-row-main">
                  <span className="st-row-text">{item.label}</span>
                  <KeyCaps keys={item.keys} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ShortcutsSection() {
  const store = useAppStore();
  const [open, setOpen] = useRevealable(['shortcuts', 'shortcutList']);
  const listId = useId();
  const single = shortcutSwitches(store.settings.shortcuts).find(item => item.key === 'singleKeyShortcuts');
  return (
    <SettingsGroup title="Keyboard shortcuts" anchor="shortcuts">
      <SettingsCard>
        {single && (
          <ShortcutSwitch item={single}
            before={<LinkButton aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide all' : 'View all'}</LinkButton>} />
        )}
        {open && <ShortcutList id={listId} />}
      </SettingsCard>
    </SettingsGroup>
  );
}

export const ADVANCED_SHORTCUT_ROWS = ['shortcutPreset', 'commandPaletteEnabled', 'composeShortcutEnabled', 'reminderShortcutEnabled', 'showBottomShortcutBar'];

export function AdvancedShortcutsSection() {
  const store = useAppStore();
  const shortcuts = store.settings.shortcuts;
  // `gmail` binds the same keys as `superhuman`; it is offered only to a
  // person who already has it, so the stored value never has to migrate.
  const presets: Array<ShortcutSettings['mode']> = shortcuts.mode === 'gmail' ? ['superhuman', 'gmail', 'appleMail'] : ['superhuman', 'appleMail'];
  return (
    <SettingsGroup title="More shortcuts">
      <SettingsCard>
        <SettingSelectRow rowKey="shortcutPreset" title="Shortcut set" description={shortcutPresetSummary(shortcuts)} value={shortcuts.mode}
          options={presets.map(mode => ({ value: mode, label: shortcutPresetLabel(mode) }))}
          onChange={value => { void store.updateSettings(settings => { settings.shortcuts.mode = value; }); }} />
        {shortcutSwitches(shortcuts).filter(item => item.key !== 'singleKeyShortcuts').map(item => <ShortcutSwitch key={item.key} item={item} />)}
        <GeneralToggleRow name="showBottomShortcutBar" />
      </SettingsCard>
    </SettingsGroup>
  );
}
