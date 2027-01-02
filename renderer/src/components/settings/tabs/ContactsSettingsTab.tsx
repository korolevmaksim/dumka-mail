import { ContactRound, RefreshCw } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { useContactsSync } from '../../pages/useContactsSync';
import { goToPage } from '../../shell/navigation';
import { Button } from '../../ui';

/** Contacts live on the People page; Settings keeps the connection and the way there. */
export function ContactsTab() {
  const store = useAppStore();
  const sync = useContactsSync();
  const count = store.contacts.length;
  const groups = store.contactGroups.length;
  const summary = !sync.accountId ? 'Connect a Gmail account first.'
    : sync.enabled ? `${count} ${count === 1 ? 'contact' : 'contacts'} and ${groups} mailing ${groups === 1 ? 'group' : 'groups'} from ${sync.accountId}.`
      : `Google Contacts is not connected for ${sync.accountId}.`;

  return (
    <section className="flex flex-col gap-2" aria-label="Contacts">
      <h3 className="ui-label">Contacts</h3>
      <div className="ui-card">
        <div className="ui-row flex-wrap">
          <div className="min-w-[200px] flex-1">
            <div className="font-medium">People, notes and mailing groups</div>
            <p className="ui-meta">{summary}</p>
          </div>
          {sync.accountId && (sync.enabled
            ? <Button icon={RefreshCw} disabled={sync.busy} onClick={() => void sync.sync()}>{sync.busy ? 'Syncing…' : 'Sync'}</Button>
            : <Button disabled={sync.busy || sync.enabled === null} onClick={() => void sync.connect()}>{sync.busy ? 'Connecting…' : 'Connect contacts'}</Button>)}
          <Button variant="primary" icon={ContactRound} disabled={!sync.accountId} onClick={() => goToPage(store, 'people')}>Open People</Button>
        </div>
      </div>
    </section>
  );
}
