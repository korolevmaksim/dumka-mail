import { useEffect, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { Button } from '../../ui';
import { createTranslator, type AppLanguage } from '../../../../../shared/i18n';
import { LOGIN_ITEM_DESCRIPTION, type LoginItemState } from '../../../../../shared/loginItem';
import { SettingRow, SettingSelectRow, SettingToggleRow, SettingsCard, SettingsDisclosure, SettingsGroup } from './SettingsPageParts';
import { GeneralToggleRow } from './GeneralToggleRow';
import { ADVANCED_APPEARANCE_ROWS, AdvancedAppearanceSection, AppearanceSection } from './AppearanceSettingsTab';
import { ADVANCED_SHORTCUT_ROWS, AdvancedShortcutsSection, ShortcutsSection } from './ShortcutsSection';

const LANGUAGE_OPTIONS: Array<{ value: AppLanguage; label: string }> = [
  { value: 'system', label: 'Same as this Mac' },
  { value: 'en', label: 'English' },
  { value: 'pseudo', label: 'Test language' },
];

function LoginItemRow() {
  const store = useAppStore();
  const t = createTranslator(store.settings.general.language);
  const [loginItem, setLoginItem] = useState<LoginItemState | null>(null);
  useEffect(() => {
    let cancelled = false;
    window.electronAPI.getLoginItemState()
      .then(state => { if (!cancelled) setLoginItem(state); })
      .catch(error => console.error('Failed to read the login item:', error));
    return () => { cancelled = true; };
  }, []);
  const state = !loginItem ? 'loading' : !loginItem.supported ? 'unsupported'
    : loginItem.needsApproval ? 'needs-approval' : loginItem.enabled ? 'on' : 'off';
  // The switch shows what the system says, not a stored preference.
  return (
    <SettingToggleRow rowKey="launchAtLogin" title={t('settings.general.launchAtLogin.title')}
      description={loginItem?.note ?? LOGIN_ITEM_DESCRIPTION}
      attrs={{ 'data-setting': 'launchAtLogin', 'data-login-item-state': state }}
      checked={Boolean(loginItem?.enabled || loginItem?.needsApproval)}
      disabled={!loginItem?.supported}
      onChange={enabled => {
        window.electronAPI.setLaunchAtLogin(enabled).then(setLoginItem).catch(error => {
          console.error('Failed to change the login item:', error);
          emitToast({ type: 'error', message: 'Could not change whether Dumka Mail opens at login.' });
        });
      }} />
  );
}

export function DownloadFolderRow() {
  const store = useAppStore();
  const t = createTranslator(store.settings.general.language);
  const [systemPath, setSystemPath] = useState('');
  useEffect(() => {
    let cancelled = false;
    window.electronAPI.getSystemDownloadsPath()
      .then(path => { if (!cancelled) setSystemPath(path); })
      .catch(() => { if (!cancelled) setSystemPath(''); });
    return () => { cancelled = true; };
  }, []);
  const configured = store.settings.general.attachmentDownloadFolder?.trim() || '';
  const shown = configured || systemPath || t('settings.general.attachmentDownloadFolder.systemDownloads');
  const save = (path: string) => { void store.updateSettings(settings => { settings.general.attachmentDownloadFolder = path; }); };

  return (
    <SettingRow rowKey="attachmentDownloadFolder" title={t('settings.general.attachmentDownloadFolder.title')}
      description={<span title={shown}>{t('settings.general.attachmentDownloadFolder.description')}: {shown}</span>}
      control={() => (
        <>
          {configured && <Button size="sm" variant="ghost" onClick={() => save('')}>{t('settings.general.attachmentDownloadFolder.reset')}</Button>}
          <Button size="sm" onClick={() => {
            window.electronAPI.chooseAttachmentDownloadFolder()
              .then(selected => { if (selected) save(selected); })
              .catch(error => {
                console.error('Failed to choose a download folder:', error);
                emitToast({ type: 'error', message: 'Could not choose that folder.' });
              });
          }}>{t('settings.general.attachmentDownloadFolder.choose')}</Button>
        </>
      )} />
  );
}

export function GeneralPage() {
  const store = useAppStore();
  const general = store.settings.general;
  const t = createTranslator(general.language);
  // English is the only real language; the choice is offered only to leave the test language.
  const [offerLanguage] = useState(general.language === 'pseudo');
  const paletteAtLaunch = general.startupBehavior === 'commandPalette';

  return (
    <>
      <AppearanceSection />
      <SettingsGroup title="Behavior" anchor="behavior">
        <SettingsCard>
          <LoginItemRow />
          <SettingToggleRow rowKey="showUnreadBadge" attrs={{ 'data-setting': 'showUnreadBadge' }}
            title={t('settings.general.showUnreadBadge.title')}
            description={t('settings.general.showUnreadBadge.description')}
            checked={general.showUnreadBadge !== false}
            onChange={value => { void store.updateSettings(settings => { settings.general.showUnreadBadge = value; }); }} />
          <GeneralToggleRow name="confirmBeforeQuitting" off="Dumka Mail quits right away" />
          <GeneralToggleRow name="openLinksInBackground" off="Links bring your browser to the front" />
          {offerLanguage && (
            <SettingSelectRow rowKey="language" title={t('settings.general.language.title')}
              description={t('settings.general.language.description')} value={general.language} options={LANGUAGE_OPTIONS}
              onChange={value => { void store.updateSettings(settings => { settings.general.language = value; }); }} />
          )}
        </SettingsCard>
      </SettingsGroup>
      <ShortcutsSection />
      <SettingsDisclosure anchor="general-advanced" summary="Style, more shortcuts, launch"
        holds={[...ADVANCED_APPEARANCE_ROWS, ...ADVANCED_SHORTCUT_ROWS, 'startupBehavior']}>
        <AdvancedAppearanceSection />
        <AdvancedShortcutsSection />
        <SettingsGroup title="Launch">
          <SettingsCard>
            <SettingToggleRow rowKey="startupBehavior" title={t('settings.general.startup.title')}
              description={paletteAtLaunch ? 'The command palette opens over the inbox' : 'Dumka Mail opens on the inbox'}
              checked={paletteAtLaunch}
              onChange={value => { void store.updateSettings(settings => { settings.general.startupBehavior = value ? 'commandPalette' : 'inbox'; }); }} />
          </SettingsCard>
        </SettingsGroup>
      </SettingsDisclosure>
    </>
  );
}
