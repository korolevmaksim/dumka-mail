import { useAppStore } from '../../../stores/AppStore';
import { createTranslator } from '../../../../../shared/i18n';
import { SettingToggleRow } from './SettingsPageParts';

type GeneralToggle = 'showBottomShortcutBar' | 'showRecentFiles' | 'openLinksInBackground' | 'confirmBeforeQuitting' | 'keepDraftsAcrossLaunches';

export function GeneralToggleRow({ name, off }: { name: GeneralToggle; off?: string }) {
  const store = useAppStore();
  const t = createTranslator(store.settings.general.language);
  const stored = store.settings.general[name];
  // Recent files count as on when an older profile has no value.
  const on = name === 'showRecentFiles' ? stored !== false : Boolean(stored);
  return (
    <SettingToggleRow rowKey={name} title={t(`settings.general.${name}.title`)}
      description={!on && off ? off : t(`settings.general.${name}.description`)} checked={on}
      onChange={value => { void store.updateSettings(settings => { settings.general[name] = value; }); }} />
  );
}
