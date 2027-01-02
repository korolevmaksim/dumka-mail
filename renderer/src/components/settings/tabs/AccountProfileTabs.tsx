import { ChevronRight, Plus, Users } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import type { Account, ProfileSettings } from '../../../../../shared/types';
import { goToPage } from '../../shell/navigation';
import { Button } from '../../ui';
import { AccountMark, ConnectionTag, accountKey, connectedAccounts, useAccountConnection } from '../accountActions';
import { AccountAccessRow, AccountNotificationsRow } from '../AccountOverrides';
import { TextInput } from '../SettingsControls';
import { useSettingsNavigation } from '../settingsContext';
import { SettingRow, SettingsCard, SettingsGroup } from './SettingsPageParts';

function AccountCard({ account }: { account: Account }) {
  const { openAccount } = useSettingsNavigation();
  const connection = useAccountConnection(account);
  const id = accountKey(account);
  return (
    <SettingsCard label={account.email} data-settings-account={id}>
      <SettingRow rowKey={`account-${id}`} title={account.email} leading={<AccountMark account={account} />}
        badge={<ConnectionTag needsReconnect={connection.needsReconnect} />}
        description={account.displayName && account.displayName !== account.email ? account.displayName : 'Gmail'}
        control={() => (
          <>
            {connection.needsReconnect && (
              <Button size="sm" variant="primary" disabled={connection.busy} onClick={connection.reconnect}>
                {connection.reconnecting ? 'Reconnecting…' : 'Reconnect'}
              </Button>
            )}
            <Button size="sm" aria-label={`Manage ${account.email}`} onClick={() => openAccount(id)}>
              Manage<ChevronRight aria-hidden="true" />
            </Button>
          </>
        )} />
      <AccountNotificationsRow accountId={id} />
      <AccountAccessRow accountId={id} />
    </SettingsCard>
  );
}

const PROFILE_FIELDS: Array<{ key: Exclude<keyof ProfileSettings, 'timezone'>; title: string; description: string; placeholder: string }> = [
  { key: 'fullName', title: 'Full name', description: 'Fills {full_name} and {first_name} in signatures and snippets', placeholder: 'Alex Morgan' },
  { key: 'role', title: 'Role', description: 'Fills {role}', placeholder: 'Head of operations' },
  { key: 'company', title: 'Company', description: 'Fills {company}', placeholder: 'Northwind' },
];

export function AccountsPage() {
  const store = useAppStore();
  const accounts = connectedAccounts(store.accounts);
  return (
    <>
      <SettingsGroup title="Gmail accounts" anchor="accounts">
        <div className="st-stack st-stack-tight">
          {accounts.map(account => <AccountCard key={account.id} account={account} />)}
          <SettingsCard>
            <SettingRow rowKey="addAccount" title={accounts.length ? 'Add another Gmail account' : 'Connect a Gmail account'}
              description="Google sign-in opens in your browser"
              control={() => (
                <Button icon={Plus} data-settings-add-account onClick={() => void store.onboardAccount('')}>Add account</Button>
              )} />
          </SettingsCard>
        </div>
      </SettingsGroup>

      <SettingsGroup title="Contacts" anchor="contacts">
        <SettingsCard>
          <SettingRow rowKey="contacts" title="People and contact groups" leading={<Users aria-hidden="true" />}
            description={accounts.length ? 'Your contacts live on the People page' : 'Connect an account to see your contacts'}
            control={() => (
              <Button size="sm" disabled={accounts.length === 0} onClick={() => { store.setSettingsOpen(false); goToPage(store, 'people'); }}>
                Open People
              </Button>
            )} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Profile" anchor="profile" note="Used in your signatures and snippets.">
        <SettingsCard>
          {PROFILE_FIELDS.map(field => (
            <SettingRow key={field.key} rowKey={field.key} title={field.title} description={field.description} labelForControl
              control={({ controlId, descriptionId }) => (
                <TextInput id={controlId} aria-describedby={descriptionId} width="md" placeholder={field.placeholder}
                  value={store.settings.profile[field.key]}
                  onChange={value => { void store.updateSettings(settings => { settings.profile[field.key] = value; }); }} />
              )} />
          ))}
        </SettingsCard>
      </SettingsGroup>
    </>
  );
}
