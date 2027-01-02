import { useEffect, useId, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { useProviderModels } from '../../hooks/useProviderModels';
import { ADD_MODEL_PROVIDERS, addModelProviderLabel, providerIsSetUp } from '../../../../shared/addModel';
import { getAIProviderConfig, isConfigurableAIProvider, type ConfigurableAIProvider } from '../../../../shared/aiProviders';
import { SUMMARY_INSTRUCTIONS_MAX, SUMMARY_LANGUAGES, summarySettings, type SummaryLanguage, type SummarySettings } from '../../../../shared/summarySettings';
import { Button } from '../ui';
import { ModelPicker } from './ModelPicker';
import { TextArea } from './SettingsControls';
import { Field, SettingRow, SettingSelectRow, SettingsBlock, SettingsCard, SettingsGroup } from './tabs/SettingsPageParts';

const LANGUAGES = (Object.keys(SUMMARY_LANGUAGES) as SummaryLanguage[]).map(value => ({ value, label: SUMMARY_LANGUAGES[value] }));

function useSummarySettings() {
  const store = useAppStore();
  const config = summarySettings(store.settings.ai);
  const update = (updater: (value: SummarySettings) => void) => {
    void store.updateSettings(settings => {
      const next = summarySettings(settings.ai);
      updater(next);
      settings.ai.summary = next;
    });
  };
  return { store, config, update };
}

export function SummarySection() {
  const { config, update } = useSummarySettings();
  const [instructions, setInstructions] = useState(config.instructions);
  useEffect(() => setInstructions(config.instructions), [config.instructions]);
  const changed = instructions.trim() !== config.instructions;
  return (
    <SettingsGroup title="Summaries" anchor="summaries" data-summary-settings>
      <SettingsCard>
        <SettingSelectRow rowKey="summaryLanguage" title="Summary language" value={config.language} options={LANGUAGES}
          onChange={value => update(next => { next.language = value; })} />
        <SettingRow rowKey="summaryInstructions" title="Summary instructions"
          description="Your role, useful background, or what to focus on. Changes apply the next time you open a long conversation">
          <TextArea aria-label="Summary instructions" maxLength={SUMMARY_INSTRUCTIONS_MAX} value={instructions} onChange={setInstructions}
            placeholder="I lead operations. Focus on deadlines and decisions I need to make" />
          {(changed || instructions.length > 0) && (
            <div className="st-line" data-between>
              <span className="st-desc">{instructions.length} of {SUMMARY_INSTRUCTIONS_MAX} characters</span>
              <Button size="sm" variant={changed ? 'primary' : 'secondary'} disabled={!changed}
                onClick={() => update(next => { next.instructions = instructions.trim(); })}>Save instructions</Button>
            </div>
          )}
        </SettingRow>
      </SettingsCard>
    </SettingsGroup>
  );
}

export function SummaryModelRows() {
  const { store, config, update } = useSummarySettings();
  const modelId = useId();
  const primary = store.aiProviderDesc?.preference;
  const provider = config.provider || (primary && isConfigurableAIProvider(primary) ? primary : null);
  const { models, status, canLoad, refresh } = useProviderModels(provider);
  const providers = ADD_MODEL_PROVIDERS.filter(value => value === config.provider || providerIsSetUp(store.customEnv, value));
  const inherited = provider
    ? (config.provider ? store.customEnv[getAIProviderConfig(provider).modelEnv] : store.settings.ai.globalDefaultModel?.trim() || store.aiProviderDesc?.model)
    : '';
  const options: Array<{ value: ConfigurableAIProvider | ''; label: string }> = [
    { value: '', label: 'Same as main provider' },
    ...providers.map(value => ({ value, label: addModelProviderLabel(value) })),
  ];
  return (
    <>
      <SettingSelectRow rowKey="summaryProvider" title="Provider for summaries" description={`${!config.provider && store.aiProviderDesc?.displayName ? `Now ${store.aiProviderDesc.displayName}. ` : ''}Does not affect chat, sorting or drafts`}
        value={config.provider} options={options} onChange={value => update(next => { next.provider = value; next.model = ''; })} />
      {provider ? (
        <SettingsBlock data-setting-row="summaryModel">
          <Field label="Model for summaries" htmlFor={modelId} hint={canLoad ? undefined : 'Add this provider’s key before asking for summaries.'}>
            <ModelPicker id={modelId} provider={provider} value={config.model} onChange={value => update(next => { next.model = value; })}
              catalog={models} status={status} onRefresh={canLoad ? refresh : undefined}
              defaultLabel={inherited ? `Same as ${config.provider ? 'the provider’s model' : 'main model'} (${inherited})` : undefined} />
          </Field>
        </SettingsBlock>
      ) : <SettingRow rowKey="summaryModel" title="Model for summaries" description="Add an AI provider first" />}
    </>
  );
}
