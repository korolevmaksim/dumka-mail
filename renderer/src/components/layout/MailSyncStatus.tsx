import { AlertTriangle, CirclePause, CloudOff, CloudSync, LoaderCircle, Search } from 'lucide-react';
import { isIncompleteBackfillProgress } from '../../../../shared/syncStatusAffordance';
import { describeActivity } from '../../lib/mailActivity';
import { useAppStore } from '../../stores/AppStore';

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
    <div role="status" className="harbor-status">
      {navigation && <span title={navigation}>
        <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
        <span className="sr-only">{navigation}</span>
      </span>}
      {status && (
        <button type="button" className="harbor-sync" data-warning={status.warning || undefined}
          data-pending-sync={waiting || undefined} aria-haspopup="dialog" onClick={onOpen}
          title={status.detail} aria-label={`${status.label}. ${status.detail}. Open activity`}>
          <status.icon size={16} aria-hidden="true" />
          <span>{status.label}</span>
        </button>
      )}
    </div>
  );
}

export function MailSyncDetails() {
  const store = useAppStore();
  const { status } = useMailSyncStatus(Boolean(store.searchQuery.trim()));
  if (!status) return null;
  return (
    <section className="harbor-sync-details">
      <status.icon size={18} aria-hidden="true" />
      <div>
        <strong>{status.label}</strong>
        <p>{status.detail}</p>
        {store.syncHealth === 'paused' && (
          <button type="button" onClick={() => void store.triggerBackfillManual()}>Resume indexing</button>
        )}
      </div>
    </section>
  );
}
