import { useEffect, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { SYSTEM_LOG_MAX_ENTRY_OPTIONS, SYSTEM_LOG_RETENTION_OPTIONS, type SystemLogStats } from '../../../../shared/systemLogs';
import { Button } from '../ui';
import { useSettingsNavigation } from './settingsContext';
import { countLabel, formatCount } from './settingsValues';
import { PrivacyToggle } from './tabs/NotificationPrivacyTabs';
import { SettingRow, SettingSelectRow, SettingsCard, SettingsGroup } from './tabs/SettingsPageParts';

export function LogsRow() {
  const { openLogs } = useSettingsNavigation();
  const [stats, setStats] = useState<SystemLogStats | null>(null);
  useEffect(() => {
    window.electronAPI.getSystemLogStats().then(setStats).catch(error => console.error('Failed to read log statistics:', error));
  }, []);
  const counts = stats && stats.total > 0
    ? `${countLabel(stats.total, 'event')} · ${countLabel(stats.error, 'error')} · ${countLabel(stats.warning, 'warning')}. `
    : '';
  return (
    <SettingRow rowKey="logs" title="Diagnostics" description={`${counts}Logs stay on this Mac`}
      control={() => <Button size="sm" onClick={openLogs}>View logs</Button>} />
  );
}

export function LoggingSection() {
  const store = useAppStore();
  const save = (key: 'retentionDays' | 'maxEntries', value: number) => {
    void store.updateSettings(settings => { settings.logging[key] = value; });
  };
  return (
    <SettingsGroup title="Logs" anchor="logging" note="Logs are kept on this Mac and never uploaded.">
      <SettingsCard>
        <PrivacyToggle name="redactLogs" />
        <SettingSelectRow rowKey="logRetention" title="Keep logs for" description="Older entries are removed automatically"
          value={store.settings.logging.retentionDays}
          options={SYSTEM_LOG_RETENTION_OPTIONS.map(days => ({ value: days as number, label: countLabel(days, 'day') }))}
          onChange={value => save('retentionDays', value)} />
        <SettingSelectRow rowKey="logMaxEntries" title="Most entries to keep" description="The oldest entries go first"
          value={store.settings.logging.maxEntries}
          options={SYSTEM_LOG_MAX_ENTRY_OPTIONS.map(limit => ({ value: limit as number, label: formatCount(limit) }))}
          onChange={value => save('maxEntries', value)} />
      </SettingsCard>
    </SettingsGroup>
  );
}
