import { useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { formatDateTime, formatTime } from '../../../../shared/dateFormat';
import { buildAutomationCandidatesFromAgentPlan, buildMailRuleMonitoring, simulateMailRules } from '../../../../shared/mailRuleSimulator';
import type { AutomationRuleCandidate, MailAutomationRule, MailRuleMode } from '../../../../shared/types';
import { Metrics } from '../settings/SettingsControls';
import { countLabel, formatCount } from '../settings/settingsValues';
import { SettingRow, SettingsCard, SettingsEmpty, SettingsGroup } from '../settings/tabs/SettingsPageParts';
import { Banner, Button, Tag, type Tone } from '../ui';
import { MODE_LABELS, actionText, monitoringText, ruleSendsMail, ruleTitle, warningText, withNewRule } from './mailRuleCopy';

const MODE_TONES: Record<MailRuleMode, Tone> = { active: 'success', shadow: 'info', disabled: 'neutral' };

function uniqueId(rule: MailAutomationRule, existing: MailAutomationRule[]): string {
  const ids = new Set(existing.map(item => item.id));
  let candidate = rule.id;
  for (let suffix = 2; ids.has(candidate); suffix += 1) candidate = `${rule.id}-${suffix}`;
  return candidate;
}

export function RuleSimulatorPanel() {
  const store = useAppStore();
  const mailRules = store.settings.mailRules;
  const [added, setAdded] = useState<string | null>(null);
  const simulation = useMemo(() => simulateMailRules({
    settings: mailRules, threads: store.threads, actionLogs: store.actionLog, labelDefinitions: store.labelDefinitions,
  }), [store.actionLog, store.labelDefinitions, mailRules, store.threads]);
  const candidates = useMemo(() => buildAutomationCandidatesFromAgentPlan({
    plan: store.agentPlan, threads: store.threads, actionLogs: store.actionLog,
  }).filter(candidate => !ruleSendsMail(candidate.rule)), [store.actionLog, store.agentPlan, store.threads]);
  const monitoring = useMemo(() => new Map(buildMailRuleMonitoring(mailRules, store.actionLog).map(item => [item.ruleId, item])), [store.actionLog, mailRules]);

  const addCandidate = async (candidate: AutomationRuleCandidate) => {
    await store.updateSettings(settings => {
      settings.mailRules = withNewRule(settings.mailRules, {
        ...candidate.rule, id: uniqueId(candidate.rule, settings.mailRules.rules), isEnabled: false, mode: 'shadow',
      });
    });
    setAdded(candidate.id);
  };

  return (
    <div className="st-stack" data-rule-simulator>
      {simulation.ruleCount > 0 && (
        <SettingsGroup note={`Checked against ${countLabel(store.threads.length, 'loaded conversation')} at ${formatTime(simulation.generatedAt)}. The preview changes nothing.`}>
          <Metrics label="Preview summary" items={[
            { label: 'Matching conversations', value: formatCount(simulation.matchedThreadCount) },
            { label: 'Actions', value: formatCount(simulation.effectCount) },
            { label: 'Already done', value: formatCount(simulation.alreadyAppliedCount) },
            ...(simulation.previewOnlyCount > 0 ? [{ label: 'Would send mail', value: formatCount(simulation.previewOnlyCount), warn: true }] : []),
          ]} />
          {simulation.warnings.map(warning => <Banner key={warning} tone="warning" icon={AlertTriangle}>{warningText(warning)}</Banner>)}
          <SettingsCard label="Preview by rule">
            {simulation.simulations.map(result => {
              const rule = mailRules.rules.find(item => item.id === result.ruleId);
              const seen = monitoring.get(result.ruleId);
              const mode = seen?.mode ?? 'disabled';
              const history = monitoringText(seen);
              return (
                <SettingRow key={result.ruleId} rowKey={`preview-${result.ruleId}`} title={rule ? ruleTitle(rule) : result.ruleTitle}
                  badge={<Tag tone={MODE_TONES[mode]}>{MODE_LABELS[mode]}</Tag>}
                  description={(
                    <>
                      {[
                        countLabel(result.matchedThreadCount, 'match', 'matches'),
                        result.alreadyAppliedCount ? `${result.alreadyAppliedCount} already done` : '',
                        result.skippedCount ? `${result.skippedCount} skipped` : '',
                      ].filter(Boolean).join(' · ')}
                      <br />
                      {history || 'Not run yet'}{seen?.lastObservedAt ? ` · last ${formatDateTime(seen.lastObservedAt)}` : ''}
                    </>
                  )}>
                  {result.samples.length > 0 && (
                    <ul className="ui-inset st-samples">
                      {result.samples.slice(0, 3).map(sample => (
                        <li key={`${sample.accountId}:${sample.threadId}`}>
                          <span className="st-path st-fill">{sample.sender} · {sample.subject || '(no subject)'}</span>
                          <span className="st-desc">{sample.effects.map(effect => actionText(effect.action, sample.accountId.toLowerCase(), store.labelDefinitions)).join(', ')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </SettingRow>
              );
            })}
          </SettingsCard>
        </SettingsGroup>
      )}
      {candidates.length > 0 && (
        <SettingsGroup title="Suggested rules" note="Based on mail you archived from earlier suggestions.">
          <SettingsCard>
            {candidates.slice(0, 4).map(candidate => {
              const isAdded = added === candidate.id || mailRules.rules.some(rule => rule.id === candidate.rule.id);
              return (
                <SettingRow key={candidate.id} rowKey={`candidate-${candidate.id}`} title={candidate.title}
                  description={`You archived ${countLabel(candidate.sourceActionCount, 'conversation')} from this domain`}
                  control={() => (
                    <Button size="sm" icon={Plus} disabled={isAdded} title="Adds the rule in test mode" onClick={() => void addCandidate(candidate)}>
                      {isAdded ? 'Added' : 'Add in test mode'}
                    </Button>
                  )} />
              );
            })}
          </SettingsCard>
        </SettingsGroup>
      )}
      {simulation.ruleCount === 0 && candidates.length === 0 && <SettingsCard><SettingsEmpty>Add a mail rule to preview what it would do.</SettingsEmpty></SettingsCard>}
    </div>
  );
}
