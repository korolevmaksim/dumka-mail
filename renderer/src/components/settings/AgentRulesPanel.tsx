// The older drafting pass (`generateDraftForThread` in main/agentic.ts). It
// still runs beside the main one and writes to the same drafts.
import { useAppStore } from '../../stores/AppStore';
import type { AgentRulesSettings } from '../../../../shared/types';
import { NumberInput } from './SettingsControls';
import { SettingRow, SettingSelectRow, SettingToggleRow, SettingsCard, SettingsGroup } from './tabs/SettingsPageParts';

const TRIGGERS: Array<{ value: AgentRulesSettings['proactiveDraftTrigger']; label: string }> = [
  { value: 'directOrActionRequest', label: 'Sent to me or asking for something' },
  { value: 'directOnly', label: 'Only mail sent directly to me' },
];

export const AGENT_RULE_ROWS = ['suggestDrafts', 'proactiveDraftTrigger', 'blockBulkAndAutomated', 'maxDraftSourceWords'];

export function AgentRulesPanel() {
  const store = useAppStore();
  const rules = store.settings.ai.agentRules;
  const on = store.settings.ai.suggestDrafts;
  const update = (patch: Partial<AgentRulesSettings>) => {
    void store.updateSettings(settings => { settings.ai.agentRules = { ...settings.ai.agentRules, ...patch }; });
  };
  return (
    <SettingsGroup title="Extra drafts in advance" note="An older way of preparing drafts. It runs only while drafts in advance are on.">
      <SettingsCard>
        <SettingToggleRow rowKey="suggestDrafts" title="Also draft for recent mail"
          description="Prepares drafts for recent inbox mail that matches the rules below, even outside the conversations sorted as needing a reply"
          checked={on} onChange={value => { void store.updateSettings(settings => { settings.ai.suggestDrafts = value; }); }} />
        <SettingSelectRow rowKey="proactiveDraftTrigger" title="Which mail" disabled={!on} value={rules.proactiveDraftTrigger} options={TRIGGERS}
          onChange={value => update({ proactiveDraftTrigger: value })} />
        <SettingToggleRow rowKey="blockBulkAndAutomated" title="Skip newsletters and automated mail" disabled={!on}
          checked={rules.blockBulkAndAutomated} onChange={value => update({ blockBulkAndAutomated: value })} />
        <SettingRow rowKey="maxDraftSourceWords" title="Longest message" description="Longer messages are skipped" labelForControl disabled={!on}
          control={({ controlId, descriptionId }) => (
            <NumberInput id={controlId} aria-describedby={descriptionId} min={200} max={20000} step={100} unit="words" disabled={!on}
              value={rules.maxDraftSourceWords} onChange={value => update({ maxDraftSourceWords: value })} />
          )} />
      </SettingsCard>
    </SettingsGroup>
  );
}
