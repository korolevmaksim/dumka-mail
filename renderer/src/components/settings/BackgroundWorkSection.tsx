// Background AI work. Off by default: nothing is sent to AI unless the user
// asks. While it is on, the provider and model doing the unattended work are
// named, so a cheaper (or local) model can sort mail while chat keeps its own.
import { useEffect, useId, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { useProviderModels } from '../../hooks/useProviderModels';
import { backgroundProvider, defaultBackgroundProvider, effectiveBackgroundModel, seedBackgroundProvider } from '../../lib/backgroundModel';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { ADD_MODEL_PROVIDERS, addModelProviderLabel, providerIsSetUp } from '../../../../shared/addModel';
import { DECISION_BATCH_SIZE, DRAFT_BATCH_SIZE } from '../../../../shared/agentPrompts';
import { getAIProviderConfig, isConfigurableAIProvider } from '../../../../shared/aiProviders';
import { sortingConfig } from '../../../../shared/sortingConfig';
import { OverridesNote } from './AccountOverrides';
import { ModelPicker } from './ModelPicker';
import { useSettingsNavigation } from './settingsContext';
import { Field, SettingRow, SettingSelectRow, SettingToggleRow } from './tabs/SettingsPageParts';

/** Mirrors `INBOX_SCAN_LIMIT` in main/agentPrepCore.ts (the main process cannot be imported here). */
const NEWEST_THREADS_PER_ACCOUNT = 100;

export function useBackgroundWork() {
  const store = useAppStore();
  const ai = store.settings.ai;
  const fallback = defaultBackgroundProvider(store.aiProviderDesc, store.customEnv);
  const provider = backgroundProvider(store.settings, store.aiProviderDesc, store.customEnv);
  const on = ai.backgroundSorting === true;
  // An account can turn sorting on while the app default is off: the model it uses is shown then too.
  const accountsOn = store.accounts.filter(account => resolveAccountSetting(store.settings, account.email, 'backgroundSorting').value);
  const inUse = on || accountsOn.length > 0;
  const engine = sortingConfig(ai);
  const decisions = engine.engine === 'openAIDecisions';
  const model = effectiveBackgroundModel(store.settings, provider, store.customEnv);
  const ready = provider ? providerIsSetUp(store.customEnv, provider) : false;
  const needsTextModel = inUse && Boolean(provider) && (!decisions || ai.proactiveDraftsEnabled);
  return {
    store, ai, fallback, provider, on, accountsOn, inUse, engine, decisions, model, ready, needsTextModel,
    textModelMissing: needsTextModel && (!model || !ready),
    decisionsModelMissing: inUse && decisions && !engine.model,
  };
}

export function BackgroundModelRows() {
  const { store, ai, provider, decisions, model, ready } = useBackgroundWork();
  const { models, status, canLoad, refresh } = useProviderModels(provider);
  const modelId = useId();
  const helpId = useId();
  if (!provider) return <SettingRow rowKey="backgroundModel" title="Model for background work" description="Add an AI provider first" />;

  const setUp = ADD_MODEL_PROVIDERS.filter(candidate => providerIsSetUp(store.customEnv, candidate));
  const options = setUp.includes(provider) ? setUp : [provider, ...setUp];
  const name = getAIProviderConfig(provider).displayName;
  // '' means "the model saved for this provider" (the one chat uses when it is the main provider).
  const saved = (store.customEnv[getAIProviderConfig(provider).modelEnv] || '').trim();

  return (
    <>
      {options.length > 1 && (
        <SettingSelectRow rowKey="backgroundProvider" title="Provider for background work" value={provider}
          options={options.map(option => ({ value: option, label: addModelProviderLabel(option) }))}
          onChange={value => {
            if (!isConfigurableAIProvider(value)) return;
            void store.updateSettings(settings => {
              settings.ai.automationProvider = value;
              // A model id belongs to one provider: the choice starts over.
              settings.ai.automationModel = '';
            });
          }} />
      )}
      <div className="st-block" data-background-model data-setting-row="backgroundModel">
        <Field label={`Model for ${decisions ? 'drafts prepared in advance' : 'background work'}${options.length > 1 ? '' : ` (${name})`}`}
          htmlFor={modelId} hintId={helpId}
          hint={!ready ? `${name} is not set up yet. Add its key or choose another provider.`
            : model ? 'Sorting is a simple task, so a fast, low-cost model is enough.'
              : 'No model is chosen, so nothing runs in the background yet.'}>
          <ModelPicker id={modelId} provider={provider} value={ai.automationModel} catalog={models} status={status}
            onRefresh={canLoad ? refresh : undefined} describedBy={helpId}
            defaultLabel={saved ? `Same as ${name}’s model (${saved})` : undefined}
            onChange={next => {
              void store.updateSettings(settings => {
                if (!settings.ai.automationProvider) settings.ai.automationProvider = provider;
                settings.ai.automationModel = next;
              });
            }} />
        </Field>
      </div>
    </>
  );
}

/** Rows for the "What AI does" card. */
export function BackgroundWorkRows() {
  const work = useBackgroundWork();
  // The picker appears here when a model is missing and stays while it is being chosen.
  const [inlineModel, setInlineModel] = useState(work.textModelMissing);
  useEffect(() => { if (work.textModelMissing) setInlineModel(true); }, [work.textModelMissing]);
  const { openPage } = useSettingsNavigation();
  const { store, ai, provider, on, accountsOn, inUse } = work;
  const scope = `the ${NEWEST_THREADS_PER_ACCOUNT} newest inbox conversations of each account, ${DECISION_BATCH_SIZE} per request, each once`;
  const sorter = work.decisions
    ? (work.engine.model ? `OpenAI Decisions (${work.engine.model})` : '')
    : provider && work.model ? `${work.model} from ${getAIProviderConfig(provider).displayName}` : '';
  const using = sorter
    ? <> Uses {sorter}. <button type="button" className="st-link-inline" onClick={() => openPage('ai', work.decisions ? 'sortingEngine' : 'backgroundModel')}>Change</button></>
    : work.decisionsModelMissing
      ? <> No model is chosen. <button type="button" className="st-link-inline" onClick={() => openPage('ai', 'sortingEngine')}>Choose one</button></>
      : null;

  const setSorting = (next: boolean) => {
    void store.updateSettings(settings => {
      settings.ai.backgroundSorting = next;
      // Turning it on always leaves an explicit provider.
      if (next) seedBackgroundProvider(settings, work.fallback);
    });
  };

  return (
    <>
      <SettingToggleRow rowKey="backgroundSorting" attrs={{ 'data-settings-section': 'background-work' }} title="Sort new mail automatically"
        checked={on} onChange={setSorting} disabled={!provider && !on}
        description={!provider && !on ? 'Add an AI provider first' : on
          ? <>After each sync, AI reads {scope}.{using}<OverridesNote setting="backgroundSorting" /></>
          : accountsOn.length > 0
            ? <>On only for {accountsOn.length === 1 ? accountsOn[0].email : `${accountsOn.length} accounts`}: {scope}.{using}</>
            : 'Mail is sorted by rules on this Mac, and AI runs only when you ask'} />
      {(inlineModel || work.textModelMissing) && work.needsTextModel && <BackgroundModelRows />}
      <SettingToggleRow rowKey="proactiveDraftsEnabled" title="Prepare drafts in advance"
        checked={ai.proactiveDraftsEnabled === true} disabled={!inUse}
        description={!inUse ? 'Turn on automatic sorting to use this'
          : ai.proactiveDraftsEnabled
            ? `Up to ${DRAFT_BATCH_SIZE} drafts at a time for mail that needs a reply${work.decisions && work.model ? `, using ${work.model}` : ''}. Nothing is sent without you`
            : 'AI writes a draft only when you ask'}
        onChange={value => { void store.updateSettings(settings => { settings.ai.proactiveDraftsEnabled = value; }); }} />
    </>
  );
}
