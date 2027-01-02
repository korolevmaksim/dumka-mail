// Advanced AI settings: which provider is used, typed model overrides, and
// the keys and addresses of every provider.
import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { useProviderModels } from '../../../hooks/useProviderModels';
import { addModelProviderLabel, describeModelConnectionError, providerIsSetUp } from '../../../../../shared/addModel';
import { resolveAIProviderPreference } from '../../../../../shared/aiProviderPreference';
import { CONFIGURABLE_AI_PROVIDERS, getAIProviderConfig, type ConfigurableAIProvider } from '../../../../../shared/aiProviders';
import type { AIProviderPreference } from '../../../../../shared/types';
import { OPENROUTER_EXTRAS, PROVIDER_PREFERENCES, credentialKeys, isStoredSecret, providerStatus, reasoningFields, storedCredential } from '../aiCredentials';
import { ModelPicker } from '../ModelPicker';
import { Select, StatusText, TextInput } from '../SettingsControls';
import { Button, IconButton, Tag } from '../../ui';
import { Field, SettingRow, SettingSelectRow, SettingsBlock, SettingsCard, SettingsGroup } from './SettingsPageParts';

export const ADVANCED_PROVIDER_ROWS = ['providerPreference', 'globalDefaultModel', 'automationModel', 'providers'];

type Check = { status: 'idle' | 'checking' | 'ok' } | { status: 'error'; message: string };

function ProviderEditor({ provider }: { provider: ConfigurableAIProvider }) {
  const store = useAppStore();
  const config = getAIProviderConfig(provider);
  const keys = credentialKeys(provider);
  const stored = (key: string) => storedCredential(store.customEnv, key);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [check, setCheck] = useState<Check>({ status: 'idle' });
  const [saving, setSaving] = useState(false);
  const { models, status, canLoad, refresh } = useProviderModels(provider);
  const modelId = useId();
  const [typedModel, setTypedModel] = useState<string | null>(null);
  const value = (key: string) => edits[key] ?? stored(key);
  const edit = (key: string, next: string) => { setEdits(current => ({ ...current, [key]: next })); setCheck({ status: 'idle' }); };
  const dirty = keys.some(key => value(key) !== stored(key));
  const entries = () => Object.fromEntries(keys.map(key => [key, value(key).trim() || (key === 'OPENROUTER_APP_TITLE' ? 'Dumka Mail' : '')]));

  const save = async (next: Record<string, string>) => {
    try {
      await store.saveAIConfig(next);
      return true;
    } catch (error) {
      // The shape only: errors can echo request details.
      console.error(`Saving ${provider} settings failed.`, error instanceof Error ? error.name : typeof error);
      emitToast({ type: 'error', message: `Could not save the ${config.displayName} settings.` });
      return false;
    }
  };
  const saveCredentials = async () => {
    setSaving(true);
    if (await save(entries())) {
      setEdits({});
      emitToast({ type: 'success', message: `${config.displayName} settings saved.` });
    }
    setSaving(false);
  };
  const verify = async () => {
    const key = value(config.apiKeyEnv).trim();
    const url = value(config.baseUrlEnv).trim();
    if (config.requiresApiKeyForModels && !key) return setCheck({ status: 'error', message: 'Enter an API key first.' });
    if (config.requiresBaseUrlForModels && !url) return setCheck({ status: 'error', message: 'Enter the server address first.' });
    setCheck({ status: 'checking' });
    try {
      // Loads the provider's list. The model stays the user's choice.
      await store.verifyConnectionAndFetchModels(provider, key, url);
      if (await save(entries())) setEdits({});
      setCheck({ status: 'ok' });
    } catch (error) {
      console.error(`Connection test failed for ${provider}.`, error instanceof Error ? error.name : typeof error);
      setCheck({ status: 'error', message: describeModelConnectionError(error, provider) });
    }
  };
  const savedModel = store.customEnv[config.modelEnv] || '';
  const commitModel = () => {
    if (typedModel === null) return;
    void save({ [config.modelEnv]: typedModel }).then(() => setTypedModel(null));
  };

  return (
    <SettingsBlock inset data-provider-editor={provider}>
      <div className="st-grid">
        <Field label="API key">
          <TextInput type="password" autoComplete="off" placeholder={config.requiresApiKeyForModels ? 'Paste your key' : 'Optional'} value={value(config.apiKeyEnv)}
            onFocus={event => { if (isStoredSecret(event.currentTarget.value)) event.currentTarget.select(); }}
            onChange={next => edit(config.apiKeyEnv, next)} />
        </Field>
        <Field label={config.requiresBaseUrlForModels ? 'Server address' : 'Custom server address (optional)'}>
          <TextInput type="url" spellCheck={false} placeholder={config.defaultBaseUrl || 'https://'} value={value(config.baseUrlEnv)} onChange={next => edit(config.baseUrlEnv, next)} />
        </Field>
        {provider === 'openRouter' && OPENROUTER_EXTRAS.map(extra => (
          <Field key={extra.key} label={extra.label}>
            <TextInput spellCheck={false} value={value(extra.key)} onChange={next => edit(extra.key, next)} />
          </Field>
        ))}
      </div>
      <div className="st-line" data-end>
        <span className="st-fill">
          {check.status === 'ok' && <StatusText tone="success">Connected and saved</StatusText>}
          {check.status === 'error' && <StatusText tone="error">{check.message}</StatusText>}
        </span>
        <Button size="sm" disabled={check.status === 'checking' || saving} onClick={() => void verify()}>{check.status === 'checking' ? 'Testing…' : 'Test and save'}</Button>
        <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={() => void saveCredentials()}>Save</Button>
      </div>
      <div onBlur={commitModel} onKeyDown={event => { if (event.key === 'Enter') commitModel(); }}>
        <Field label="Model for this provider" htmlFor={modelId}>
          <ModelPicker id={modelId} provider={provider} value={typedModel ?? savedModel} catalog={models} status={status}
            onRefresh={canLoad ? refresh : undefined}
            onChange={next => {
              if (models.includes(next) && typedModel === null) void save({ [config.modelEnv]: next });
              else setTypedModel(next);
            }} />
        </Field>
      </div>
      <div className="st-grid">
        {reasoningFields(provider, store.customEnv).map(field => (
          <Field key={field.key} label={field.label}>
            <Select full value={store.customEnv[field.key] || 'disabled'} options={field.options} onChange={next => void save({ [field.key]: next })} />
          </Field>
        ))}
      </div>
    </SettingsBlock>
  );
}

export function AdvancedProviderSettings() {
  const store = useAppStore();
  const ai = store.settings.ai;
  const preference = resolveAIProviderPreference(ai.provider, store.customEnv.PMC_AI_PROVIDER);
  const [open, setOpen] = useState<ConfigurableAIProvider | null>(null);

  const choose = async (provider: AIProviderPreference) => {
    store.setAiProvider(provider);
    await store.updateSettings(settings => { settings.ai.provider = provider; });
    await store.saveAIConfig({ PMC_AI_PROVIDER: provider });
  };

  return (
    <>
      <SettingsGroup title="Provider choice">
        <SettingsCard>
          <SettingSelectRow rowKey="providerPreference" title="Main provider" value={preference} options={PROVIDER_PREFERENCES}
            description={preference === 'automatic' ? 'Uses the first provider that has a key'
              : preference === 'disabled' ? 'Ask Dumka and drafts on request are off. Work with its own provider, such as background sorting or related search, can still run'
                : 'Used for chat, summaries and drafts'}
            onChange={provider => { choose(provider).catch(() => emitToast({ type: 'error', message: 'Could not change the provider.' })); }} />
          <SettingRow rowKey="globalDefaultModel" title="Model override" labelForControl
            description="Replaces the provider’s model for chat and drafts. Leave empty to use the provider’s model"
            control={({ controlId, descriptionId }) => (
              <TextInput id={controlId} aria-describedby={descriptionId} width="md" spellCheck={false} placeholder="None" value={ai.globalDefaultModel}
                onChange={value => { void store.updateSettings(settings => { settings.ai.globalDefaultModel = value; }); }} />
            )} />
          <SettingRow rowKey="automationModel" title="Background model override" labelForControl
            description="Also used for suggestions while typing. Leave empty to use the default"
            control={({ controlId, descriptionId }) => (
              <TextInput id={controlId} aria-describedby={descriptionId} width="md" spellCheck={false} placeholder="None" value={ai.automationModel}
                onChange={value => { void store.updateSettings(settings => { settings.ai.automationModel = value; }); }} />
            )} />
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title="All providers" anchor="providers">
        <SettingsCard>
          {CONFIGURABLE_AI_PROVIDERS.map(provider => {
            const name = addModelProviderLabel(provider);
            const expanded = open === provider;
            return (
              <div key={provider}>
                <SettingRow rowKey={`provider-${provider}`} title={name} description={providerStatus(store.customEnv, provider)}
                  badge={providerIsSetUp(store.customEnv, provider) ? <Tag tone="success">Set up</Tag> : undefined}
                  control={() => <IconButton icon={expanded ? ChevronUp : ChevronDown} label={`${expanded ? 'Hide' : 'Edit'} ${name} settings`}
                    aria-expanded={expanded} onClick={() => setOpen(expanded ? null : provider)} />} />
                {expanded && <ProviderEditor provider={provider} />}
              </div>
            );
          })}
        </SettingsCard>
      </SettingsGroup>
    </>
  );
}
