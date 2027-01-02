import { LoggingSection, LogsRow } from '../LoggingSettingsTab';
import { AboutSection, OfflineRow, SpeedSection } from './AboutTab';
import { BackupSection } from './DataBackupTab';
import { DownloadFolderRow } from './GeneralSettingsTabs';
import { BodySearchToggle, PrivacyToggle } from './NotificationPrivacyTabs';
import { SettingsCard, SettingsDisclosure, SettingsGroup } from './SettingsPageParts';

export function PrivacyDataPage() {
  return (
    <>
      <SettingsGroup title="Privacy">
        <SettingsCard>
          <PrivacyToggle name="loadRemoteImages" />
          <PrivacyToggle name="clearCacheOnDisconnect" />
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title="On this Mac">
        <SettingsCard>
          <BodySearchToggle />
          <DownloadFolderRow />
          <OfflineRow />
        </SettingsCard>
      </SettingsGroup>
      <BackupSection />
      <AboutSection><LogsRow /></AboutSection>
      <SettingsDisclosure anchor="data-advanced" summary="Logs, key storage, speed"
        holds={['logging', 'redactLogs', 'logRetention', 'logMaxEntries', 'useKeychainForSecrets', 'speed']}>
        <LoggingSection />
        <SettingsGroup title="Key storage">
          <SettingsCard><PrivacyToggle name="useKeychainForSecrets" /></SettingsCard>
        </SettingsGroup>
        <SpeedSection />
      </SettingsDisclosure>
    </>
  );
}
