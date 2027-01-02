import { useEffect, useState } from 'react';
import { Pipette } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import type { AppearanceSettings } from '../../../../../shared/types';
import { TextInput } from '../SettingsControls';
import { SettingRow, SettingSegmentedRow, SettingToggleRow, SettingsCard, SettingsGroup } from './SettingsPageParts';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DENSITY_OPTIONS,
  INTERFACE_STYLE_OPTIONS,
  MESSAGE_WIDTH_OPTIONS,
  SIDEBAR_STYLE_OPTIONS,
  TEXT_SIZE_OPTIONS,
  THEME_OPTIONS,
  appearanceToggleCopy,
  isHexColor,
  optionFor,
  textSizeOption,
} from './settingsCopy';

type ToggleKey = 'showAvatars' | 'enablePreviewPane';

function useAppearance() {
  const store = useAppStore();
  const set = <K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]) => {
    void store.updateSettings(settings => { settings.appearance[key] = value; });
  };
  return { store, appearance: store.settings.appearance, set };
}

function AppearanceToggle({ name }: { name: ToggleKey }) {
  const { appearance, set } = useAppearance();
  const on = Boolean(appearance[name]);
  const copy = appearanceToggleCopy(name, on);
  return <SettingToggleRow rowKey={name} title={copy.title} description={copy.description} checked={on} onChange={value => set(name, value)} />;
}

const segmented = <T extends string>(options: ReadonlyArray<{ value: T; label: string; summary: string }>) =>
  options.map(option => ({ value: option.value, label: option.label, title: option.summary }));

export function AppearanceSection() {
  const { store, appearance, set } = useAppearance();
  const theme = optionFor(THEME_OPTIONS, store.theme ?? appearance.theme, 'system');
  const sidebar = optionFor(SIDEBAR_STYLE_OPTIONS, appearance.sidebarStyle, 'tinted');
  const density = optionFor(DENSITY_OPTIONS, appearance.density, 'comfortable');
  const textSize = textSizeOption(appearance.fontScale);
  const width = optionFor(MESSAGE_WIDTH_OPTIONS, appearance.readerMaxWidth, 'standard');
  const accent = isHexColor(appearance.accentColorHex) ? appearance.accentColorHex : DEFAULT_ACCENT;
  const custom = !ACCENT_PRESETS.some(preset => preset.value.toLowerCase() === accent.toLowerCase());

  return (
    <SettingsGroup title="Appearance" anchor="appearance">
      <SettingsCard>
        <SettingSegmentedRow rowKey="theme" title="Theme" description={theme.summary} value={theme.value}
          options={segmented(THEME_OPTIONS)}
          onChange={value => { set('theme', value); store.setTheme(value); }} />
        <SettingRow rowKey="accentColor" title="Accent color" description="Used for selection, switches and main buttons"
          control={({ titleId }) => (
            <div className="st-swatches" role="group" aria-labelledby={titleId}>
              {ACCENT_PRESETS.map(preset => (
                <button key={preset.value} type="button" className="st-swatch" style={{ background: preset.value }}
                  aria-label={preset.label} title={preset.label}
                  aria-pressed={preset.value.toLowerCase() === accent.toLowerCase()}
                  onClick={() => set('accentColorHex', preset.value)} />
              ))}
              <span className="st-swatch st-swatch-custom" data-active={custom || undefined}
                style={custom ? { background: accent } : undefined} title="Custom color">
                <Pipette aria-hidden="true" />
                <input type="color" aria-label="Custom accent color" value={accent.toLowerCase()}
                  onChange={event => set('accentColorHex', event.target.value)} />
              </span>
            </div>
          )} />
        <SettingSegmentedRow rowKey="sidebarStyle" title="Sidebar" description={sidebar.summary} value={sidebar.value}
          options={segmented(SIDEBAR_STYLE_OPTIONS)} onChange={value => set('sidebarStyle', value)} />
        <SettingSegmentedRow rowKey="density" title="Density" description={density.summary} value={density.value}
          options={segmented(DENSITY_OPTIONS)} onChange={value => set('density', value)} />
        <SettingSegmentedRow rowKey="fontScale" title="Text size" description={textSize.summary} value={String(textSize.value)}
          options={TEXT_SIZE_OPTIONS.map(option => ({ value: String(option.value), label: option.label, title: option.summary }))}
          onChange={value => set('fontScale', Number(value))} />
        <SettingSegmentedRow rowKey="readerMaxWidth" title="Message width" description={width.summary} value={width.value}
          options={segmented(MESSAGE_WIDTH_OPTIONS)} onChange={value => set('readerMaxWidth', value)} />
        <AppearanceToggle name="showAvatars" />
        <AppearanceToggle name="enablePreviewPane" />
      </SettingsCard>
    </SettingsGroup>
  );
}

export const ADVANCED_APPEARANCE_ROWS = ['interfaceStyle', 'accentHex'];

export function AdvancedAppearanceSection() {
  const { appearance, set } = useAppearance();
  const style = optionFor(INTERFACE_STYLE_OPTIONS, appearance.interfaceStyle, 'classic');
  const [hex, setHex] = useState(appearance.accentColorHex);
  useEffect(() => setHex(appearance.accentColorHex), [appearance.accentColorHex]);

  return (
    <SettingsGroup title="More appearance">
      <SettingsCard>
        <SettingSegmentedRow rowKey="interfaceStyle" title="Style" description={style.summary} value={style.value}
          options={segmented(INTERFACE_STYLE_OPTIONS)} onChange={value => set('interfaceStyle', value)} />
        <SettingRow rowKey="accentHex" title="Accent color code" description="A hex code such as #14887A" labelForControl
          control={({ controlId, descriptionId }) => (
            <TextInput id={controlId} aria-describedby={descriptionId} width="sm" className="st-mono" spellCheck={false}
              value={hex} aria-invalid={!isHexColor(hex) || undefined}
              onChange={value => { setHex(value); if (isHexColor(value)) set('accentColorHex', value); }}
              onBlur={() => setHex(appearance.accentColorHex)} />
          )} />
      </SettingsCard>
    </SettingsGroup>
  );
}
