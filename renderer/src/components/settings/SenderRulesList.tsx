import { useEffect, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import { deleteSenderRule, getSenderRules, getSenderSections, resolveAccountSetting, setSenderRuleEnabled, setSenderRules } from '../../../../shared/accountSettings';
import { groupLabelForDecision } from '../../../../shared/inboxGroups';
import { senderRuleStatus } from '../../../../shared/senderRules';
import type { SenderRule, SenderRuleStats, SenderSection } from '../../../../shared/types';
import { Avatar, Tag } from '../ui';
import { SENDER_RULE_STATUS_LABELS, senderGroupCopy, senderRuleDetail, sinceLabel } from './accountCopy';
import { DeleteButton, Toggle } from './SettingsControls';
import { SettingRow } from './tabs/SettingsPageParts';

function useRuleStats(accountId: string, wanted: boolean): SenderRuleStats[] {
  const [stats, setStats] = useState<SenderRuleStats[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const load = () => {
      window.electronAPI.listSenderRuleStats(accountId)
        .then(rows => { if (!cancelled) setStats(rows); })
        .catch(error => console.error('Failed to read sender rule counters:', error));
    };
    load();
    const unsubscribe = window.electronAPI.onSenderRulesChanged?.(event => {
      if (event.accountId === accountId) load();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [accountId, wanted]);
  return stats;
}

/** The archive rules of one account. Returns rows meant for a card. */
export function SenderRuleRows({ accountId, showAccount = false }: { accountId: string; showAccount?: boolean }) {
  const store = useAppStore();
  const rules = getSenderRules(store.settings, accountId);
  const autonomy = resolveAccountSetting(store.settings, accountId, 'agentAutonomy').value;
  const stats = useRuleStats(accountId, rules.length > 0);

  const toggle = (rule: SenderRule, enabled: boolean) => {
    void store.updateSettings(settings => {
      settings.accountOverrides = setSenderRuleEnabled(settings, accountId, rule.id, enabled).accountOverrides;
    });
  };
  const remove = (rule: SenderRule) => {
    void store.updateSettings(settings => {
      settings.accountOverrides = deleteSenderRule(settings, accountId, rule.id).accountOverrides;
    });
    emitToast({
      type: 'info',
      message: `Rule for ${rule.senderName || rule.senderEmail} deleted.`,
      actionLabel: 'Undo',
      onAction: () => {
        void store.updateSettings(settings => {
          const current = getSenderRules(settings, accountId);
          // A newer choice for the same sender wins over the undo.
          const taken = current.some(item => item.senderEmail === rule.senderEmail)
            || getSenderSections(settings, accountId).some(item => item.senderEmail === rule.senderEmail);
          if (!taken) settings.accountOverrides = setSenderRules(settings, accountId, [...current, rule]).accountOverrides;
        });
      },
    });
  };

  return (
    <>
      {rules.map(rule => {
        const name = rule.senderName || rule.senderEmail;
        const status = senderRuleStatus(rule, autonomy);
        const confirmations = Math.max(rule.confirmations, stats.find(row => row.senderEmail === rule.senderEmail)?.confirmations ?? 0);
        return (
          <SettingRow key={rule.id} rowKey={`sender-rule-${rule.id}`} title={name}
            attrs={{ 'data-sender-rule': rule.id, 'data-sender-rule-status': status }}
            leading={<Avatar name={name} seed={rule.senderEmail} automated />}
            badge={status === 'active' ? undefined : <Tag tone={status === 'off' ? 'neutral' : 'warning'}>{SENDER_RULE_STATUS_LABELS[status]}</Tag>}
            description={(
              <>
                {senderRuleDetail(rule, confirmations)}
                {(rule.senderName || showAccount) && <><br />{[rule.senderName ? rule.senderEmail : '', showAccount ? `in ${accountId}` : ''].filter(Boolean).join(' ')}</>}
              </>
            )}
            control={() => (
              <>
                <Toggle checked={rule.enabled} onChange={value => toggle(rule, value)} ariaLabel={`Archive mail from ${name} on arrival`} />
                <DeleteButton label={`Delete rule for ${name}`} onClick={() => remove(rule)} />
              </>
            )} />
        );
      })}
    </>
  );
}

/** Senders of one account whose mail always goes to a chosen group. */
export function SenderGroupRows({ accountId, showAccount = false }: { accountId: string; showAccount?: boolean }) {
  const store = useAppStore();
  const remove = (section: SenderSection) => {
    void store.removeSenderSection(accountId, section.id);
    emitToast({ type: 'info', message: `${section.senderName || section.senderEmail} is sorted the usual way again.` });
  };
  return (
    <>
      {getSenderSections(store.settings, accountId).map(section => {
        const name = section.senderName || section.senderEmail;
        return (
          <SettingRow key={section.id} rowKey={`sender-group-${section.id}`} title={name}
            attrs={{ 'data-sender-section': section.id, 'data-sender-section-target': section.section }}
            leading={<Avatar name={name} seed={section.senderEmail} automated={section.section !== 'people'} />}
            badge={<Tag>{groupLabelForDecision(section.section)}</Tag>}
            description={(
              <>
                {senderGroupCopy(section.section)} · {sinceLabel(section.createdAt)}
                {(section.senderName || showAccount) && <><br />{[section.senderName ? section.senderEmail : '', showAccount ? `in ${accountId}` : ''].filter(Boolean).join(' ')}</>}
              </>
            )}
            control={() => <DeleteButton label={`Stop sorting mail from ${name} by sender`} onClick={() => remove(section)} />} />
        );
      })}
    </>
  );
}
