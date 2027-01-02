import { useEffect, useState, type ReactNode } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { Button } from '../../ui';
import { SettingRow, SettingsCard, SettingsGroup } from './SettingsPageParts';
import { appUpdateStatusText, canCheckForAppUpdates, formatMeasuredMs, offlineCoverageText } from './settingsCopy';
import type { AutoUpdateStatus } from '../../../../../shared/autoUpdate';

export function AboutSection({ children }: { children?: ReactNode }) {
  const [updateStatus, setUpdateStatus] = useState<AutoUpdateStatus | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    window.electronAPI.getAutoUpdateStatus()
      .then(status => {
        if (mounted) setUpdateStatus(status);
      })
      .catch(err => {
        console.error('Failed to load auto-update status:', err);
      });
    const unsubscribe = window.electronAPI.onAutoUpdateStatus(status => {
      if (mounted) setUpdateStatus(status);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const checkForUpdates = async () => {
    setUpdateBusy(true);
    try {
      setUpdateStatus(await window.electronAPI.checkForAppUpdates());
    } catch (err) {
      console.error('Failed to check for app updates:', err);
    } finally {
      setUpdateBusy(false);
    }
  };

  const installUpdate = async () => {
    setUpdateBusy(true);
    try {
      setUpdateStatus(await window.electronAPI.installDownloadedAppUpdate());
    } catch (err) {
      console.error('Failed to install downloaded update:', err);
      setUpdateBusy(false);
    }
  };

  const checking = updateStatus?.state === 'checking' || updateBusy;
  return (
    <SettingsGroup title="About" anchor="about">
      <SettingsCard>
        <SettingRow rowKey="appUpdates" title="Dumka Mail"
          description={`${updateStatus?.version ? `Version ${updateStatus.version} · ` : ''}${appUpdateStatusText(updateStatus)}`}
          control={({ descriptionId }) => (
            <>
              {updateStatus?.state === 'downloaded' && (
                <Button size="sm" variant="primary" disabled={updateBusy} aria-describedby={descriptionId} onClick={() => void installUpdate()}>Restart to update</Button>
              )}
              <Button size="sm" disabled={updateBusy || !canCheckForAppUpdates(updateStatus)} aria-describedby={descriptionId} onClick={() => void checkForUpdates()}>
                {checking ? 'Checking…' : 'Check for updates'}
              </Button>
            </>
          )} />
        {children}
      </SettingsCard>
    </SettingsGroup>
  );
}

export function OfflineRow() {
  const store = useAppStore();
  const [repairing, setRepairing] = useState(false);
  const repairOffline = async () => {
    setRepairing(true);
    try {
      await store.triggerVisibleBodyRepair();
    } finally {
      setRepairing(false);
    }
  };
  return (
    <SettingRow rowKey="offlineCoverage" title="Messages ready offline" description={offlineCoverageText(store.speedProof.detailCacheCoverage)}
      control={({ descriptionId }) => (
        <Button size="sm" disabled={repairing} aria-describedby={descriptionId} onClick={() => void repairOffline()}>
          {repairing ? 'Downloading…' : 'Download messages on screen'}
        </Button>
      )} />
  );
}

export function SpeedSection() {
  const speed = useAppStore().speedProof;
  const rows: Array<{ key: string; title: string; description: string; ms: number | undefined }> = [
    { key: 'cacheReadyMs', title: 'Opening your mailbox', description: 'The last time mail was loaded from this Mac', ms: speed.cacheReadyMs },
    { key: 'syncReadyMs', title: 'Getting new mail', description: 'The last check of Gmail for new mail', ms: speed.syncReadyMs },
    { key: 'searchMs', title: 'Searching', description: 'The last search on this Mac', ms: speed.searchMs },
    { key: 'aiMs', title: 'AI answer', description: 'The last answer from AI', ms: speed.aiMs },
  ];
  return (
    <SettingsGroup title="Speed on this Mac" anchor="speed">
      <SettingsCard>
        {rows.map(row => (
          <SettingRow key={row.key} rowKey={row.key} title={row.title} description={row.description}
            control={() => <span className="st-value">{formatMeasuredMs(row.ms)}</span>} />
        ))}
      </SettingsCard>
    </SettingsGroup>
  );
}
