import { useAppStore } from '../../../stores/AppStore';
import { getSenderRules, getSenderSections } from '../../../../../shared/accountSettings';
import { accountKey, connectedAccounts } from '../accountActions';
import { AUTONOMY_TITLE, SENDER_GROUPS_EMPTY, SENDER_RULES_EMPTY, autonomyPromise, hasActiveSendingRule } from '../accountCopy';
import { AccountAutonomyRow } from '../AccountOverrides';
import { SenderGroupRows, SenderRuleRows } from '../SenderRulesList';
import { LegacyCategoriesSection } from './ClassificationSettingsTab';
import { MailRulesSettingsSection } from './MailRulesSettingsSection';
import { SettingsCard, SettingsDisclosure, SettingsEmpty, SettingsGroup } from './SettingsPageParts';

export function RulesPage() {
  const store = useAppStore();
  const ids = connectedAccounts(store.accounts).map(accountKey);
  const several = ids.length > 1;
  const hasRules = ids.some(id => getSenderRules(store.settings, id).length > 0);
  const hasGroups = ids.some(id => getSenderSections(store.settings, id).length > 0);

  return (
    <>
      {several && (
        <SettingsGroup title={AUTONOMY_TITLE} anchor="autonomy" note={`Applies to sender rules. ${autonomyPromise(hasActiveSendingRule(store.settings.mailRules))}`}>
          <SettingsCard>
            {ids.map(id => <AccountAutonomyRow plain key={id} accountId={id} title={id} rowKey={`autonomy-${id}`} brief />)}
          </SettingsCard>
        </SettingsGroup>
      )}
      <SettingsGroup title="Sender rules" anchor="sender-rules">
        <SettingsCard>
          {!several && ids.map(id => <AccountAutonomyRow plain key={id} accountId={id} title={AUTONOMY_TITLE} rowKey={`autonomy-${id}`} />)}
          {hasRules
            ? ids.map(id => <SenderRuleRows key={id} accountId={id} showAccount={several} />)
            : <SettingsEmpty>{SENDER_RULES_EMPTY}</SettingsEmpty>}
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title="Sorted by sender" anchor="sender-groups" note="Mail from these senders goes to the group you chose. Nothing is archived.">
        <SettingsCard>
          {hasGroups
            ? ids.map(id => <SenderGroupRows key={id} accountId={id} showAccount={several} />)
            : <SettingsEmpty>{SENDER_GROUPS_EMPTY}</SettingsEmpty>}
        </SettingsCard>
      </SettingsGroup>
      <MailRulesSettingsSection />
      <SettingsDisclosure anchor="legacy-categories" title="Legacy categories" summary="Older categories used by in: searches">
        <LegacyCategoriesSection />
      </SettingsDisclosure>
    </>
  );
}
