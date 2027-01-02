import { useEffect, useState } from 'react';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { contactsAccount } from '../panel/usePeople';

/** Whether Google Contacts is connected for the account whose contacts are loaded. */
export function useContactsSync() {
  const store = useAppStore();
  const accountId = contactsAccount(store);
  const shared = store.googleIntegrationStatus;
  const known = shared && shared.accountId.toLowerCase() === accountId.toLowerCase() ? shared.contactsEnabled : null;
  const [read, setRead] = useState<{ accountId: string; enabled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // The shared status may describe another account after a calendar sync.
  useEffect(() => {
    if (!accountId || known !== null) return;
    let active = true;
    window.electronAPI.getGoogleIntegrationStatus(accountId).then(
      status => { if (active) setRead({ accountId, enabled: status.contactsEnabled }); },
      error => { console.error('Could not read the contacts status:', error); if (active) setRead({ accountId, enabled: false }); },
    );
    return () => { active = false; };
  }, [accountId, known]);

  const enabled = known ?? (read?.accountId === accountId ? read.enabled : null);

  const run = async (work: () => Promise<void>, done: string, failed: string) => {
    if (busy || !accountId) return;
    setBusy(true);
    try {
      await work();
      setRead({ accountId, enabled: true });
      emitToast({ type: 'success', message: done });
    } catch (error) {
      console.error(failed, error);
      emitToast({ type: 'error', message: failed });
    } finally {
      setBusy(false);
    }
  };

  return {
    accountId, enabled, busy,
    connect: () => run(() => store.authorizeGoogleIntegration('contacts', accountId), 'Google Contacts connected.', 'Could not connect Google Contacts.'),
    sync: () => run(() => store.syncContacts(accountId), 'Contacts synced.', 'Could not sync contacts.'),
  };
}
