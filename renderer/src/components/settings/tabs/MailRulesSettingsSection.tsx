import { useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { mailRuleMode } from '../../../../../shared/mailRules';
import { buildAutomationCandidatesFromAgentPlan, buildMailRuleMonitoring } from '../../../../../shared/mailRuleSimulator';
import type { MailAutomationRule, MailRuleMode } from '../../../../../shared/types';
import { MailRuleEditor } from '../../automation/MailRuleEditor';
import { RuleSimulatorPanel } from '../../automation/RuleSimulatorPanel';
import { MODE_LABELS, actionText, conditionText, monitoringText, ruleScope, ruleSendsMail, ruleTitle, scopeName } from '../../automation/mailRuleCopy';
import { Banner, Tag } from '../../ui';
import { ConfirmDialog } from '../ConfirmDialog';
import { DeleteButton, LinkButton, Select, StatusText } from '../SettingsControls';
import { countLabel } from '../settingsValues';
import { SettingRow, SettingToggleRow, SettingsCard, SettingsDisclosure, SettingsEmpty, SettingsGroup } from './SettingsPageParts';

const MODES: MailRuleMode[] = ['disabled', 'shadow', 'active'];

type Pending = { kind: 'rule'; rule: MailAutomationRule } | { kind: 'all' };

export function MailRulesSettingsSection() {
  const store = useAppStore();
  const mailRules = store.settings.mailRules;
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const monitoring = useMemo(() => new Map(buildMailRuleMonitoring(mailRules, store.actionLog).map(item => [item.ruleId, item])), [mailRules, store.actionLog]);
  const hasCandidates = useMemo(() => mailRules.rules.length === 0
    && store.actionLog.some(log => log.payloadJson?.includes('agentReviewQueue'))
    && buildAutomationCandidatesFromAgentPlan({ plan: store.agentPlan, threads: store.threads, actionLogs: store.actionLog }).length > 0,
  [mailRules.rules.length, store.actionLog, store.agentPlan, store.threads]);
  const sending = mailRules.rules.filter(ruleSendsMail);
  const sendingOn = sending.filter(rule => mailRuleMode(rule) === 'active');

  const setEnabled = (enabled: boolean) => { void store.updateSettings(settings => { settings.mailRules.enabled = enabled; }); };
  const setMode = (id: string, mode: MailRuleMode) => {
    void store.updateSettings(settings => {
      settings.mailRules.rules = settings.mailRules.rules.map(rule => (rule.id === id ? { ...rule, mode, isEnabled: mode === 'active' } : rule));
    });
  };
  const remove = (id: string) => {
    void store.updateSettings(settings => { settings.mailRules.rules = settings.mailRules.rules.filter(rule => rule.id !== id); });
  };
  const describe = (rule: MailAutomationRule) => rule.actions.map(action => actionText(action, ruleScope(rule), store.labelDefinitions)).join(', ');

  return (
    <>
      {pending && (
        <ConfirmDialog title="Let this send mail without asking?" confirmLabel="Turn on" onClose={() => setPending(null)}
          onConfirm={() => (pending.kind === 'rule' ? setMode(pending.rule.id, 'active') : setEnabled(true))}>
          {pending.kind === 'rule'
            ? `“${ruleTitle(pending.rule)}” will ${describe(pending.rule).replace(/^./, first => first.toLowerCase())} for every matching conversation, without asking you.`
            : `${countLabel(sendingOn.length, 'mail rule')} that ${sendingOn.length === 1 ? 'sends' : 'send'} mail without asking will start running again.`}
        </ConfirmDialog>
      )}
      <SettingsGroup title="Mail rules" anchor="mail-rules"
        note="Act on every matching conversation Dumka Mail syncs, including older mail and mail from people."
        actions={!adding && <LinkButton icon={<Plus aria-hidden="true" />} onClick={() => setAdding(true)}>New rule</LinkButton>}>
        {sending.length > 0 && (
          <Banner tone="warning" icon={AlertTriangle}>
            {countLabel(sending.length, 'older rule')} can forward or reply without asking. You can turn {sending.length === 1 ? 'it' : 'them'} off or delete {sending.length === 1 ? 'it' : 'them'}. New rules of this kind can no longer be created.
          </Banner>
        )}
        <SettingsCard>
          {mailRules.rules.length > 0 && (
            <SettingToggleRow rowKey="mailRulesEnabled" title="Run mail rules"
              description={mailRules.enabled ? 'Each rule below does what its setting says' : 'All mail rules are paused'}
              checked={mailRules.enabled}
              onChange={enabled => (enabled && sendingOn.length > 0 ? setPending({ kind: 'all' }) : setEnabled(enabled))} />
          )}
          {adding && <MailRuleEditor onDone={() => setAdding(false)} />}
          {mailRules.rules.length === 0 && !adding && <SettingsEmpty>No mail rules yet. A mail rule archives or labels mail that matches what you choose.</SettingsEmpty>}
          {mailRules.rules.map(rule => {
            const mode = mailRuleMode(rule);
            const sends = ruleSendsMail(rule);
            const title = ruleTitle(rule);
            const conditions = rule.conditions.map(conditionText).join(rule.matchMode === 'all' ? ' and ' : ' or ');
            const reply = rule.actions.find(action => action.type === 'autoReply')?.replyBody;
            const seen = monitoringText(monitoring.get(rule.id));
            return (
              <SettingRow key={rule.id} rowKey={`mail-rule-${rule.id}`} title={title} attrs={{ 'data-mail-rule': rule.id, 'data-mail-rule-mode': mode }}
                badge={sends ? <Tag tone="warning">Sends mail</Tag> : undefined}
                description={(
                  <>
                    {conditions !== title && <>{conditions}<br /></>}
                    {[describe(rule), scopeName(ruleScope(rule), store.accounts), seen].filter(Boolean).join(' · ')}
                    {reply && <><br />Reply: “{reply}”</>}
                  </>
                )}
                control={() => (
                  <>
                    <Select aria-label={`Mode for ${title}`} value={mode}
                      options={MODES.map(value => ({ value, label: sends && value === 'active' ? 'On (sends mail)' : MODE_LABELS[value] }))}
                      onChange={next => (sends && next === 'active' ? setPending({ kind: 'rule', rule }) : setMode(rule.id, next))} />
                    <DeleteButton label={`Delete rule ${title}`} onClick={() => remove(rule.id)} />
                  </>
                )}>
                {sends && mode === 'active' && mailRules.enabled && <StatusText tone="warning">This rule sends mail automatically.</StatusText>}
              </SettingRow>
            );
          })}
        </SettingsCard>
      </SettingsGroup>
      {(mailRules.rules.length > 0 || hasCandidates) && (
        <SettingsDisclosure anchor="rule-preview" title="Preview and history" summary="What your mail rules match">
          <RuleSimulatorPanel />
        </SettingsDisclosure>
      )}
    </>
  );
}
