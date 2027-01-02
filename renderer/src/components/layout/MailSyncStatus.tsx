import { useState } from 'react';
import { AlertTriangle, CircleCheck, CirclePause, CloudOff, CloudSync, LoaderCircle, RefreshCw, Search } from 'lucide-react';
import { relativeTime } from '../../../../shared/dateFormat';
import { ALL_MAIL_INDEXED_TEXT } from '../../../../shared/mailboxSyncProgress';
import { isIncompleteBackfillProgress } from '../../../../shared/syncStatusAffordance';
import { describeActivity } from '../../lib/mailActivity';
import { useAppStore } from '../../stores/AppStore';
import { Button } from '../ui';

type SyncState = Pick<ReturnType<typeof useAppStore>,
  'syncHealth' | 'syncStatusText' | 'backfillProgress' | 'olderMailIndexing' | 'fetchingInbox'>;

export function describeMailSync(state: SyncState, searching: boolean, waiting: number) {
  const { syncHealth, syncStatusText, backfillProgress, olderMailIndexing, fetchingInbox } = state;
  const paused = syncHealth === 'paused';
  const indexing = isIncompleteBackfillProgress(backfillProgress);
  const partial = searching && olderMailIndexing;
  const pending = waiting === 1 ? '1 change waiting for Gmail' : `${waiting} changes waiting for Gmail`;
  const detail = [
    waiting ? `${pending}. Saved locally until Gmail is reachable.` : '',
    syncStatusText !== 'Ready' ? syncStatusText : '',
    indexing && backfillProgress !== syncStatusText ? backfillProgress : '',
    partial ? 'Older messages may be missing from these results.' : '',
  ].filter(Boolean).join(' · ');
  if (!detail) return null;

  if (syncHealth === 'reconnect') return { label: 'Reconnect', icon: AlertTriangle, warning: true, detail };
  if (syncHealth === 'failed') return { label: 'Sync failed', icon: AlertTriangle, warning: true, detail };
  if (waiting) return { label: `${waiting} pending`, icon: CloudOff, warning: true, detail };
  if (paused) return { label: 'Indexing paused', icon: CirclePause, warning: true, detail };
  if (partial) return { label: 'Partial results', icon: Search, warning: false, detail };
  if (fetchingInbox) return { label: 'Fetching inbox', icon: CloudSync, warning: false, detail };
  return { label: indexing ? 'Indexing mail' : 'Syncing mail', icon: CloudSync, warning: false, detail };
}

function useMailSyncStatus(searching: boolean) {
  const store = useAppStore();
  const now = Date.now();
  const waiting = store.actionLog.filter(entry =>
    entry.status === 'pending_sync' && describeActivity(entry, now).waiting).length;
  return { waiting, status: store.accounts.length ? describeMailSync(store, searching, waiting) : null };
}

export function MailSyncIndicator({ searching, onOpen, navigation }: {
  searching: boolean;
  onOpen: () => void;
  navigation: string;
}) {
  const { status, waiting } = useMailSyncStatus(searching);
  return (
    <div role="status" className="shell-status">
      {navigation && <span title={navigation}>
        <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
        <span className="sr-only">{navigation}</span>
      </span>}
      {status && (
        <button type="button" className="shell-sync" data-warning={status.warning || undefined}
          data-pending-sync={waiting || undefined} onClick={onOpen}
          title={status.detail} aria-label={`${status.label}. ${status.detail}. Open activity`}>
          <status.icon size={16} aria-hidden="true" />
          <span>{status.label}</span>
        </button>
      )}
    </div>
  );
}

/** The sync texts of the store in the app's words. */
export function plainSyncText(detail: string): string {
  return detail
    .replace(/Gmail Reconciliation\.\.\./g, 'Checking Gmail for changes…')
    .replace(/Degraded sync/g, 'Gmail could not be reached. Mail stored on this Mac is still available.')
    .replace(/(\d) thread(s?)\b/g, '$1 conversation$2');
}

export function MailSyncDetails() {
  const store = useAppStore();
  const { status } = useMailSyncStatus(Boolean(store.searchQuery.trim()));
  const [resuming, setResuming] = useState(false);
  if (!store.accounts.length) return null;

  const paused = store.syncHealth === 'paused';
  const failed = store.syncHealth === 'failed';
  const issue = store.syncHealth === 'reconnect' ? store.googleAuthIssues[0] : undefined;
  const working = store.isSyncing || store.syncHealth === 'syncing' || store.syncHealth === 'indexing';
  const indexing = isIncompleteBackfillProgress(store.backfillProgress);
  const checked = store.lastSuccessfulSync ? `Checked ${relativeTime(store.lastSuccessfulSync.completedAt)}` : '';
  const Icon = status?.icon ?? CircleCheck;
  const detail = status ? plainSyncText(status.detail)
    : [checked, store.backfillProgress === ALL_MAIL_INDEXED_TEXT ? 'All mail is indexed for search' : ''].filter(Boolean).join(' · ')
      || 'New mail arrives automatically.';

  const resume = async () => {
    setResuming(true);
    try { await store.triggerBackfillManual(); } finally { setResuming(false); }
  };

  return (
    <section className="act-sync ui-inset" data-tone={status?.warning ? 'warning' : status ? 'busy' : 'ok'} aria-label="Sync status">
      <Icon aria-hidden="true" />
      <div className="act-sync-text" role="status">
        <b>{status?.label ?? 'Up to date'}</b>
        <p>{detail}</p>
        {/* Gmail does not say how much older mail is left, so the bar shows activity only. */}
        {indexing && !paused && working && <div className="act-progress" role="progressbar" aria-label="Indexing older mail"><i /></div>}
      </div>
      <div className="act-sync-actions">
        {issue && (
          <Button size="sm" variant="primary" disabled={store.reauthorizingAccountId === issue.accountId}
            onClick={() => void store.reauthorizeAccount(issue.accountId)}>Reconnect</Button>
        )}
        {paused && <Button size="sm" disabled={resuming} onClick={() => void resume()}>{resuming ? 'Resuming…' : 'Resume indexing'}</Button>}
        <Button size="sm" icon={RefreshCw} className={store.isSyncing ? 'act-busy' : undefined} disabled={store.isSyncing}
          onClick={() => void store.triggerSyncManual()}>
          {store.isSyncing ? 'Checking…' : failed ? 'Try again' : 'Check now'}
        </Button>
      </div>
    </section>
  );
}
