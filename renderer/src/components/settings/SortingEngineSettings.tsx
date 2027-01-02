import { useId } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { useProviderModels } from '../../hooks/useProviderModels';
import { sortingConfig, type SortingEngine } from '../../../../shared/sortingConfig';
import { ModelPicker } from './ModelPicker';
import { presetOptions } from './settingsValues';
import { Field, SettingSelectRow } from './tabs/SettingsPageParts';

const ENGINES: Array<{ value: SortingEngine; label: string }> = [
  { value: 'completion', label: 'Background text model' },
  { value: 'openAIDecisions', label: 'OpenAI Decisions' },
];

export function SortingEngineSettings() {
  const store = useAppStore();
  const config = sortingConfig(store.settings.ai);
  const modelId = useId();
  const helpId = useId();
  const decisions = config.engine === 'openAIDecisions';
  const { models, status, canLoad, refresh } = useProviderModels(decisions ? 'openAI' : null);
  return (
    <>
      <SettingSelectRow rowKey="sortingEngine" attrs={{ 'data-sorting-engine-settings': true }} title="Sorting engine"
        description="What AI uses to sort mail automatically" value={config.engine} options={ENGINES}
        onChange={engine => { void store.updateSettings(settings => { settings.ai.sortingEngine = engine; }); }} />
      {decisions && (
        <>
          <div className="st-block">
            <Field label="Model for OpenAI Decisions" htmlFor={modelId} hintId={helpId}
              hint={`${canLoad
                ? 'Uses your saved OpenAI key. The list includes models for other uses, so choose one that supports Decisions. Errors appear in the logs.'
                : 'Add an OpenAI key to load its models.'} No model is chosen for you. Summaries, chat and drafts keep their own models.`}>
              <ModelPicker id={modelId} provider="openAI" value={config.model} catalog={models} status={status}
                onRefresh={canLoad ? refresh : undefined} describedBy={helpId}
                onChange={value => { void store.updateSettings(settings => { settings.ai.decisionsModel = value; }); }} />
            </Field>
          </div>
          <SettingSelectRow rowKey="decisionsMinConfidence" title="Minimum confidence"
            description="Below this, rules on this Mac decide. Confidence is an estimate from AI"
            value={config.minConfidence}
            options={presetOptions([0, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1], config.minConfidence, value => `${Math.round(value * 100)}%`)}
            onChange={value => { void store.updateSettings(settings => { settings.ai.decisionsMinConfidence = value; }); }} />
        </>
      )}
    </>
  );
}
