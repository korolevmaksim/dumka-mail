import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { FileDown, FolderOpen } from 'lucide-react';
import { formatDateTime } from '../../../../../shared/dateFormat';
import { Button } from '../../ui';
import { ConfirmDialog } from '../ConfirmDialog';
import { ProgressBar, Select, StatusText } from '../SettingsControls';
import { countLabel, formatCount, presetOptions } from '../settingsValues';
import { SettingRow, SettingSelectRow, SettingToggleRow, SettingsAnchor, SettingsCard, SettingsGroup } from './SettingsPageParts';
import { emitToast } from '../../../lib/toastBus';
import type { MailboxExportProgress, MailboxExportScope } from '../../../../../shared/mboxExport';

const RETENTION_OPTIONS = [2, 3, 5, 10, 20];

const SCOPE_OPTIONS: Array<{ value: MailboxExportScope; label: string }> = [
  { value: 'all', label: 'All mail on this Mac' },
  { value: 'inbox', label: 'Inbox only' },
  { value: 'sent', label: 'Sent only' },
];

export function BackupSection() {
  const store = useAppStore();
  const data = store.settings.data;

  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [exportAccountId, setExportAccountId] = useState(store.accounts[0]?.email || '');
  const [exportScope, setExportScope] = useState<MailboxExportScope>('all');
  const [exportProgress, setExportProgress] = useState<MailboxExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<{ filePath: string; exportedMessages: number } | null>(null);

  const exportRunning = exportProgress?.state === 'running';
  const exportPercent = useMemo(() => {
    if (!exportProgress || exportProgress.totalThreads <= 0) return 0;
    return Math.min(100, Math.round((exportProgress.processedThreads / exportProgress.totalThreads) * 100));
  }, [exportProgress]);

  useEffect(() => {
    const unsubscribe = window.electronAPI.onMailboxExportProgress(progress => {
      setExportProgress(progress);
      if (progress.state === 'failed') {
        emitToast({ type: 'error', message: progress.message || 'The export failed.' });
      }
    });
    return unsubscribe;
  }, []);

  // Accounts load asynchronously; default the selector once they arrive.
  useEffect(() => {
    if (!exportAccountId && store.accounts.length > 0) {
      setExportAccountId(store.accounts[0].email);
    }
  }, [exportAccountId, store.accounts]);

  const runBackup = async () => {
    setBackupBusy(true);
    try {
      const result = await window.electronAPI.createBackup();
      if (result.ok) {
        await store.updateSettings(s => { s.data.lastBackupAt = result.createdAt; });
        emitToast({ type: 'success', message: 'Backup saved.', actionLabel: 'Show', onAction: () => window.electronAPI.revealInFolder(result.filePath) });
      } else if (!result.cancelled) {
        emitToast({ type: 'error', message: result.message || 'The backup failed.' });
      }
    } catch (error) {
      emitToast({ type: 'error', message: error instanceof Error ? error.message : 'The backup failed.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const runExport = async () => {
    if (!exportAccountId) return;
    setExportResult(null);
    setExportProgress(null);
    try {
      const result = await window.electronAPI.exportMailboxMbox(exportAccountId, exportScope);
      if (result.ok) {
        setExportResult({ filePath: result.filePath, exportedMessages: result.exportedMessages });
      } else if (!result.cancelled) {
        emitToast({ type: 'error', message: result.message || 'The export failed.' });
      }
    } catch (error) {
      emitToast({ type: 'error', message: error instanceof Error ? error.message : 'The export failed.' });
    } finally {
      setExportProgress(null);
    }
  };

  const cancelExport = () => {
    void window.electronAPI.cancelMailboxExport(exportAccountId);
  };

  const lastBackup = data.lastBackupAt ? formatDateTime(data.lastBackupAt) : '';

  const restore = () => {
    setRestoreBusy(true);
    window.electronAPI.stageRestoreFromBackup()
      .then(result => {
        // On success the app relaunches; only failures and cancels come back here.
        if (!result.ok && !result.cancelled) {
          emitToast({ type: 'error', message: result.message || 'The backup could not be restored.' });
        }
      })
      .catch(error => {
        emitToast({ type: 'error', message: error instanceof Error ? error.message : 'The backup could not be restored.' });
      })
      .finally(() => setRestoreBusy(false));
  };

  return (
    <SettingsAnchor anchor="data">
      {confirmRestore && (
        <ConfirmDialog title="Restore from a backup?" confirmLabel="Choose backup and restart" onClose={() => setConfirmRestore(false)} onConfirm={restore}>
          Everything Dumka Mail keeps on this Mac is replaced with the backup, and the app restarts. A copy of your current data is kept.
        </ConfirmDialog>
      )}
      <SettingsGroup title="Backup">
        <SettingsCard>
          <SettingToggleRow rowKey="autoBackupEnabled" title="Daily automatic backup"
            description={data.autoBackupEnabled ? 'Kept in the app’s folder on this Mac, checked at launch and once a day' : 'Backups are made only when you ask'}
            checked={data.autoBackupEnabled}
            onChange={value => { void store.updateSettings(s => { s.data.autoBackupEnabled = value; }); }} />
          {data.autoBackupEnabled && (
            <SettingSelectRow rowKey="autoBackupRetention" title="Backups to keep" description="Older ones are removed automatically"
              value={data.autoBackupRetention} options={presetOptions(RETENTION_OPTIONS, data.autoBackupRetention, String)}
              onChange={value => { void store.updateSettings(s => { s.data.autoBackupRetention = value; }); }} />
          )}
          <SettingRow rowKey="backupNow" title="Back up now"
            description={`${lastBackup ? `Last backup ${lastBackup}.` : 'No backup yet.'} Saves your accounts, mail and settings to a place you choose`}
            control={() => <Button size="sm" disabled={backupBusy} onClick={() => void runBackup()}>{backupBusy ? 'Backing up…' : 'Back up…'}</Button>} />
          <SettingRow rowKey="restore" title="Restore from backup" description="The app restarts. A copy of your current data is kept"
            control={() => <Button size="sm" disabled={restoreBusy} onClick={() => setConfirmRestore(true)}>{restoreBusy ? 'Preparing…' : 'Restore…'}</Button>} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Export">
        <SettingsCard>
          <SettingRow rowKey="export" title="Export mail" description="Saves an .mbox file with message text and headers. Attachments are not included">
            <div className="st-line">
              <Select aria-label="Account to export" className="st-grow" value={exportAccountId} disabled={exportRunning} onChange={setExportAccountId}
                options={store.accounts.length === 0 ? [{ value: '', label: 'No accounts' }] : store.accounts.map(account => ({ value: account.email, label: account.email }))} />
              <Select aria-label="Mail to export" value={exportScope} options={SCOPE_OPTIONS} disabled={exportRunning} onChange={setExportScope} />
              <Button icon={FileDown} disabled={exportRunning || !exportAccountId} onClick={() => void runExport()}>
                {exportRunning ? 'Exporting…' : 'Export…'}
              </Button>
            </div>
            {exportRunning && exportProgress && (
              <div className="st-form">
                <ProgressBar percent={exportPercent} label="Export progress" />
                <div className="st-line" data-between>
                  <span className="st-desc">
                    {countLabel(exportProgress.processedMessages, 'message')} · {formatCount(exportProgress.processedThreads)} of {countLabel(exportProgress.totalThreads, 'conversation')}
                  </span>
                  <Button size="sm" variant="danger" onClick={cancelExport}>Cancel</Button>
                </div>
              </div>
            )}
            {exportResult && (
              <div className="st-line" data-between>
                <div className="st-row-text">
                  <StatusText tone="success">Exported {countLabel(exportResult.exportedMessages, 'message')}</StatusText>
                  <span className="st-desc st-path" title={exportResult.filePath}>{exportResult.filePath}</span>
                </div>
                <Button size="sm" icon={FolderOpen} onClick={() => window.electronAPI.revealInFolder(exportResult.filePath)}>Show in folder</Button>
              </div>
            )}
          </SettingRow>
        </SettingsCard>
      </SettingsGroup>
    </SettingsAnchor>
  );
}
