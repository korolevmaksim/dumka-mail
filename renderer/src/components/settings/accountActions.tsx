import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import { normalizeAccountId, purgeAccountSettings } from '../../../../shared/accountSettings';
import type { Account, GoogleIntegrationStatus } from '../../../../shared/types';
import { SettingsAccountAvatar } from '../AccountAvatar';
import { Tag } from '../ui';
import { ConfirmDialog } from './ConfirmDialog';

export function connectedAccounts(accounts: readonly Account[]): Account[] {
  return accounts.filter(account => account.id !== 'unified');
}

export function accountKey(account: Account): string {
  return normalizeAccountId(account.email || account.id);
}

export function AccountMark({ account }: { account: Account }) {
  return <span className="st-account-mark" aria-hidden="true"><SettingsAccountAvatar acc={account} /></span>;
}

export function useAccountConnection(account: Account) {
  const store = useAppStore();
  const id = accountKey(account);
  return {
    needsReconnect: store.googleAuthIssues.some(issue => normalizeAccountId(issue.accountId) === id),
    reconnecting: store.reauthorizingAccountId !== null && normalizeAccountId(store.reauthorizingAccountId) === id,
    busy: store.reauthorizingAccountId !== null,
    reconnect: () => { void store.reauthorizeAccount(account.email); },
  };
}

export function ConnectionTag({ needsReconnect }: { needsReconnect: boolean }) {
  return (
    <span data-account-status={needsReconnect ? 'reconnect' : 'connected'}>
      {needsReconnect ? <Tag tone="warning">Reconnect needed</Tag> : <Tag tone="success" icon={Check}>Connected</Tag>}
    </span>
  );
}

/**
 * Asks before an account is disconnected. When its mail is removed on
 * disconnect (Privacy & data), the account's own settings go with it.
 */
export function useDisconnectAccount(): { ask: (account: Account) => void; dialog: ReactNode } {
  const { disconnectAccount, updateSettings, settings } = useAppStore();
  const [pending, setPending] = useState<Account | null>(null);
  const disconnect = useCallback(async (account: Account) => {
    try {
      await disconnectAccount(account.id);
      await updateSettings(next => {
        if (!next.privacy.clearCacheOnDisconnect) return;
        next.accountOverrides = purgeAccountSettings(next, account.email).accountOverrides;
      });
    } catch (error) {
      console.error('Failed to disconnect account:', error);
      emitToast({ type: 'error', message: `Could not disconnect ${account.email}. Please try again.` });
    }
  }, [disconnectAccount, updateSettings]);

  const dialog = pending && (
    <ConfirmDialog title="Disconnect this account?" confirmLabel="Disconnect" onClose={() => setPending(null)} onConfirm={() => void disconnect(pending)}>
      {pending.email} will stop syncing. {settings.privacy.clearCacheOnDisconnect
        ? 'Its mail and settings are removed from this Mac.'
        : 'Mail already downloaded stays on this Mac.'} Nothing is deleted from Gmail.
    </ConfirmDialog>
  );
  return { ask: setPending, dialog };
}

type Integration = 'calendar' | 'contacts';

/** Google Calendar and Contacts access of one account. */
export function useGoogleAccess(email: string) {
  const store = useAppStore();
  const id = normalizeAccountId(email);
  const [status, setStatus] = useState<Pick<GoogleIntegrationStatus, 'calendarEnabled' | 'contactsEnabled'> | null>(null);
  const [busy, setBusy] = useState<Integration | null>(null);

  const read = useCallback(async () => {
    const next = await window.electronAPI.getGoogleIntegrationStatus(id);
    return { calendarEnabled: Boolean(next?.calendarEnabled), contactsEnabled: Boolean(next?.contactsEnabled) };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setStatus(null);
    read().then(next => { if (!cancelled) setStatus(next); }).catch(error => {
      console.error('Failed to read Google access:', error);
      if (!cancelled) setStatus({ calendarEnabled: false, contactsEnabled: false });
    });
    return () => { cancelled = true; };
  }, [read]);

  const connect = async (integration: Integration) => {
    setBusy(integration);
    try {
      await store.authorizeGoogleIntegration(integration, email);
      setStatus(await read());
    } catch (error) {
      console.error(`${integration} authorization failed:`, error);
      emitToast({ type: 'error', message: `Could not connect ${integration === 'calendar' ? 'the calendar' : 'contacts'} for ${email}.` });
    } finally {
      setBusy(null);
    }
  };
  return { status, busy, connect };
}
