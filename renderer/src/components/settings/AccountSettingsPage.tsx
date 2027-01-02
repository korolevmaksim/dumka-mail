import { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { getSenderRules, getSenderSections, resolveAccountSetting } from '../../../../shared/accountSettings';
import type { Account } from '../../../../shared/types';
import { Button, Tag } from '../ui';
import { AccountMark, ConnectionTag, accountKey, useAccountConnection, useDisconnectAccount, useGoogleAccess } from './accountActions';
import { senderGroupsSummary, senderRulesSummary, signatureSummary } from './accountCopy';
import { AccountAccessRow, AccountAfterSendRow, AccountAutonomyRow, AccountNotificationsRow, AccountSortingRow, overrideProps } from './AccountOverrides';
import { SenderGroupRows, SenderRuleRows } from './SenderRulesList';
import { LinkButton } from './SettingsControls';
import { useSettingsNavigation } from './settingsContext';
import { SignatureEditor, useSignature } from './SignatureEditor';
import { SettingRow, SettingsCard, SettingsGroup } from './tabs/SettingsPageParts';

function AccessRow({ rowKey, title, description, connected, busy, onConnect, statusAttr }: {
  rowKey: string; title: string; description: string; connected: boolean | null; busy: boolean; onConnect: () => void; statusAttr?: boolean;
}) {
  const status = connected === null ? 'loading' : connected ? 'connected' : 'disconnected';
  return (
    <SettingRow rowKey={rowKey} title={title} description={description}
      attrs={statusAttr ? { 'data-calendar-status': status } : undefined}
      control={({ descriptionId }) => (connected ? (
        <>
          <Tag tone="success" icon={Check}>Connected</Tag>
          <LinkButton disabled={busy} onClick={onConnect}>{busy ? 'Refreshing…' : 'Refresh access'}</LinkButton>
        </>
      ) : (
        <Button size="sm" disabled={busy || connected === null} aria-describedby={descriptionId} onClick={onConnect}>
          {busy ? 'Connecting…' : 'Connect'}
        </Button>
      ))} />
  );
}

export function AccountSettingsPage({ account }: { account: Account }) {
  const store = useAppStore();
  const { openPage } = useSettingsNavigation();
  const id = accountKey(account);
  const connection = useAccountConnection(account);
  const disconnect = useDisconnectAccount();
  const access = useGoogleAccess(account.email);
  const signature = useSignature(account.email);
  const [editing, setEditing] = useState(false);
  const editorId = useId();
  const rules = getSenderRules(store.settings, id);
  const groups = getSenderSections(store.settings, id);
  const autonomy = resolveAccountSetting(store.settings, id, 'agentAutonomy').value;
  const { defaultSignature, defaultSignatureHtml } = store.settings.compose;
  const canResetSignature = Boolean(signature.own) && Boolean(defaultSignature.trim() || defaultSignatureHtml.trim());

  return (
    <div className="st-stack" data-account-settings={id}>
      {disconnect.dialog}
      <SettingsCard>
        <SettingRow rowKey="connection" title={account.displayName || account.email}
          leading={<AccountMark account={account} />}
          badge={<ConnectionTag needsReconnect={connection.needsReconnect} />}
          description="Settings here apply to this account only. The rest follows your defaults."
          control={() => (
            <>
              <Button size="sm" variant={connection.needsReconnect ? 'primary' : 'secondary'} disabled={connection.busy} onClick={connection.reconnect}>
                {connection.reconnecting ? 'Reconnecting…' : 'Reconnect'}
              </Button>
              <Button size="sm" variant="danger" onClick={() => disconnect.ask(account)}>Disconnect</Button>
            </>
          )} />
      </SettingsCard>

      <SettingsGroup title="Mail">
        <SettingsCard>
          <SettingRow rowKey="signature" title="Signature" clamp
            description={signatureSummary(signature.own, defaultSignature, defaultSignatureHtml)}
            control={() => (
              <>
                {canResetSignature && overrideProps('account', 'Signature', signature.reset).before}
                <Button size="sm" aria-expanded={editing} aria-controls={editorId} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</Button>
              </>
            )}>
            {editing && <SignatureEditor id={editorId} email={account.email} />}
          </SettingRow>
          <AccountAfterSendRow accountId={id} />
          <AccountNotificationsRow accountId={id} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="AI" actions={<LinkButton onClick={() => openPage('ai')}>AI assistant settings</LinkButton>}>
        <SettingsCard>
          <AccountAccessRow accountId={id} />
          <AccountSortingRow accountId={id} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Rules" actions={<LinkButton onClick={() => openPage('rules')}>All rules</LinkButton>}>
        <SettingsCard>
          <AccountAutonomyRow accountId={id} />
          <SettingRow rowKey="senderRules" title="Sender rules" description={senderRulesSummary(rules, autonomy)} />
          <SenderRuleRows accountId={id} />
          <SettingRow rowKey="senderSections" title="Sorted by sender" description={senderGroupsSummary(groups.length)} />
          <SenderGroupRows accountId={id} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Google services">
        <SettingsCard>
          <AccessRow rowKey="calendar" title="Google Calendar" description="Needed to answer invitations from the inbox" statusAttr
            connected={access.status ? access.status.calendarEnabled : null} busy={access.busy === 'calendar'} onConnect={() => void access.connect('calendar')} />
          <AccessRow rowKey="contacts" title="Google Contacts" description="Brings your Google contacts into Dumka Mail"
            connected={access.status ? access.status.contactsEnabled : null} busy={access.busy === 'contacts'} onConnect={() => void access.connect('contacts')} />
        </SettingsCard>
      </SettingsGroup>
    </div>
  );
}
