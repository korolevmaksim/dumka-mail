import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';
import { useAppStore } from '../stores/AppStore';
import { Banner, Button } from './ui';
import './common/status.css';

export function MailboxSyncBanner() {
  const store = useAppStore();
  if (store.syncHealth !== 'failed') return null;
  const reason = (store.syncStatusText || 'Gmail could not be reached.').trim();

  return (
    <section className="app-banner" role="alert" aria-live="assertive">
      <Banner tone="danger" icon={AlertTriangle} actions={
        <Button size="sm" icon={store.isSyncing ? LoaderCircle : RefreshCw} className={store.isSyncing ? 'app-spin' : undefined}
          onClick={() => void store.triggerSyncManual()} disabled={store.isSyncing}>
          {store.isSyncing ? 'Trying again…' : 'Try again'}
        </Button>
      }>
        <strong>Mail sync failed.</strong>{' '}
        <span className="app-banner-text">
          {/[.!?…]$/.test(reason) ? reason : `${reason}.`} Downloaded mail is still available.
        </span>
      </Banner>
    </section>
  );
}
