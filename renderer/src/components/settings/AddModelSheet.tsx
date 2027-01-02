import { useId, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { Button, Dialog } from '../ui';
import { emitToast } from '../../lib/toastBus';
import { useProviderModels } from '../../hooks/useProviderModels';
import { ModelPicker } from './ModelPicker';
import { Select, TextInput } from './SettingsControls';
import { Field } from './tabs/SettingsPageParts';
import './settings.css';
import { getAIProviderConfig, isConfigurableAIProvider, type ConfigurableAIProvider } from '../../../../shared/aiProviders';
import { isAIProviderUnavailable } from '../../../../shared/aiErrors';
import { resolveAIProviderPreference } from '../../../../shared/aiProviderPreference';
import {
  ADD_MODEL_PROVIDERS,
  CHOOSE_MODEL_MESSAGE,
  addModelConfigEntries,
  addModelProviderLabel,
  describeModelConnectionError,
  hasModelChoice,
  hasStoredKey,
  keyForConnectionTest,
  providerNeedsBaseUrl,
  validateAddModelInput,
} from '../../../../shared/addModel';

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success'; modelCount: number }
  | { status: 'error'; message: string };

interface AddModelFormProps {
  /** Called after the provider was saved. */
  onSaved?: () => void;
  /** Focus the provider select on mount (used by the sheet). */
  initialFocusRef?: RefObject<HTMLSelectElement | null>;
  /** Renders a Cancel button next to Save. */
  onCancel?: () => void;
}

/** The provider in use (also when the preference is `Automatic`), else the first in the list. */
function initialProvider(preference: string, activeProvider?: string | null): ConfigurableAIProvider {
  if (isConfigurableAIProvider(preference)) return preference;
  return activeProvider && isConfigurableAIProvider(activeProvider) ? activeProvider : 'openAI';
}

/**
 * Provider, API key, model (from the provider's own list), `Test connection`, `Save`.
 * Keys go through the existing `saveAIConfig` path (OS keychain when enabled);
 * the typed key is kept only in this component's state and never logged.
 */
export function AddModelForm({ onSaved, initialFocusRef, onCancel }: AddModelFormProps) {
  const store = useAppStore();
  const preference = resolveAIProviderPreference(store.settings.ai.provider, store.customEnv.PMC_AI_PROVIDER);
  const activeProvider = store.aiProviderDesc && !isAIProviderUnavailable(store.aiProviderDesc) ? store.aiProviderDesc.preference : null;
  const [provider, setProvider] = useState<ConfigurableAIProvider>(() => initialProvider(preference, activeProvider));
  const [apiKey, setApiKey] = useState('');
  /** The model already saved for a provider; otherwise empty until the user chooses one (nothing is built in). */
  const startingModel = (target: ConfigurableAIProvider) => (store.customEnv[getAIProviderConfig(target).modelEnv] || '').trim();
  const [model, setModel] = useState(() => startingModel(provider));
  const [baseUrl, setBaseUrl] = useState('');
  const [test, setTest] = useState<TestState>({ status: 'idle' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const ids = { provider: useId(), key: useId(), keyHelp: useId(), model: useId(), modelHelp: useId(), baseUrl: useId(), status: useId() };

  const config = getAIProviderConfig(provider);
  const keyStored = hasStoredKey(store.customEnv, provider);
  const needsBaseUrl = providerNeedsBaseUrl(provider);
  const storedBaseUrl = store.customEnv[config.baseUrlEnv] || '';
  const providerModels = useProviderModels(provider);
  const input = useMemo(() => ({
    provider,
    apiKey,
    model,
    baseUrl: baseUrl || (needsBaseUrl ? storedBaseUrl : ''),
  }), [apiKey, baseUrl, model, needsBaseUrl, provider, storedBaseUrl]);

  const changeProvider = (value: string) => {
    if (!isConfigurableAIProvider(value)) return;
    setProvider(value);
    setApiKey('');
    setModel(startingModel(value));
    setBaseUrl('');
    setTest({ status: 'idle' });
    setFormError(null);
  };

  /** Checks the key and loads the provider's model list. Resolves true when the provider answered. */
  const testConnection = async (): Promise<boolean> => {
    const problem = validateAddModelInput(input, keyStored);
    setFormError(problem);
    if (problem) return false;
    setTest({ status: 'testing' });
    try {
      const models = await store.verifyConnectionAndFetchModels(provider, keyForConnectionTest(input, keyStored), input.baseUrl.trim() || undefined);
      setTest({ status: 'success', modelCount: models.length });
      return true;
    } catch (err) {
      // Log the shape only; provider errors can echo request details.
      console.error(`Add a model: connection test failed for ${provider}.`, err instanceof Error ? err.name : typeof err);
      setTest({ status: 'error', message: describeModelConnectionError(err, provider) });
      return false;
    }
  };

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const problem = validateAddModelInput(input, keyStored);
    setFormError(problem);
    if (problem) return;
    if (!hasModelChoice(input, store.customEnv)) {
      // No model yet: load the provider's list so there is something to choose from.
      const connected = providerModels.models.length > 0 || await testConnection();
      if (connected) setFormError(CHOOSE_MODEL_MESSAGE);
      return;
    }
    setSaving(true);
    const modelChanges = Boolean(input.model.trim()) && input.model.trim() !== (store.customEnv[config.modelEnv] || '').trim();
    try {
      await store.saveAIConfig(addModelConfigEntries(input));
      await store.updateSettings(settings => {
        // A model or provider that changes here must take effect: the app-wide
        // override (Advanced → Model override) would otherwise silently
        // win over it, or be sent to a provider it does not belong to.
        if (modelChanges || settings.ai.provider !== provider) settings.ai.globalDefaultModel = '';
        settings.ai.provider = provider;
      });
      store.setAiProvider(provider);
      setApiKey('');
      emitToast({ type: 'success', message: `${config.displayName} is set up.` });
      onSaved?.();
    } catch (err) {
      console.error(`Add a model: saving ${provider} failed.`, err instanceof Error ? err.name : typeof err);
      setFormError('Could not save the AI settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const statusLine = formError
    ? { tone: 'error' as const, text: formError }
    : test.status === 'error'
      ? { tone: 'error' as const, text: test.message }
      : test.status === 'success'
        ? { tone: 'success' as const, text: test.modelCount === 1 ? 'Connected. 1 model available.' : `Connected. ${test.modelCount} models available.` }
        : test.status === 'testing'
          ? { tone: 'info' as const, text: 'Testing connection…' }
          : null;

  return (
    <form data-add-model-form onSubmit={event => void save(event)} className="st-form" noValidate>
      <Field label="Provider" htmlFor={ids.provider}>
        <Select full id={ids.provider} ref={initialFocusRef} value={provider} onChange={changeProvider}
          options={ADD_MODEL_PROVIDERS.map(option => ({ value: option, label: addModelProviderLabel(option) }))} />
      </Field>
      {needsBaseUrl && (
        <Field label="Server address" htmlFor={ids.baseUrl}>
          <TextInput id={ids.baseUrl} type="url" value={baseUrl} autoComplete="off" spellCheck={false}
            placeholder={storedBaseUrl || 'http://localhost:11434/v1'}
            onChange={value => { setBaseUrl(value); setTest({ status: 'idle' }); }} />
        </Field>
      )}
      <Field label={`API key${config.requiresApiKeyForModels ? '' : ' (optional)'}`} htmlFor={ids.key} hintId={ids.keyHelp}
        hint={store.settings.privacy.useKeychainForSecrets
          ? 'Stored in the keychain on this Mac.'
          : 'Stored in the app’s own files on this Mac. Keychain storage is off in Privacy & data.'}>
        <TextInput id={ids.key} type="password" value={apiKey} aria-describedby={ids.keyHelp} autoComplete="off" spellCheck={false}
          placeholder={keyStored ? 'A key is stored. Type a new one to replace it' : 'Paste your key'}
          onChange={value => { setApiKey(value); setTest({ status: 'idle' }); setFormError(null); }} />
      </Field>
      <Field label="Model" htmlFor={ids.model} hintId={ids.modelHelp} hint="Used for summaries, reply drafts and Ask Dumka.">
        <ModelPicker id={ids.model} provider={provider} value={model}
          onChange={next => { setModel(next); setFormError(null); }}
          catalog={providerModels.models} status={providerModels.status}
          onRefresh={providerModels.canLoad ? providerModels.refresh : undefined} describedBy={ids.modelHelp} />
      </Field>
      <div id={ids.status} role="status" aria-live="polite" className="st-live">
        {statusLine && (
          <span data-add-model-status={statusLine.tone} className="st-status" data-tone={statusLine.tone}>
            {statusLine.tone === 'error' && <AlertCircle aria-hidden="true" />}
            {statusLine.tone === 'success' && <Check aria-hidden="true" />}
            <span>{statusLine.text}</span>
          </span>
        )}
      </div>
      <div className="st-line" data-end>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        <Button onClick={() => void testConnection()} disabled={test.status === 'testing' || saving}>
          {test.status === 'testing' ? 'Loading…' : 'Test and load models'}
        </Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  );
}

/**
 * Modal "Add a model" sheet any screen can open:
 * `{open && <AddModelSheet onClose={() => setOpen(false)} />}`.
 * `Esc` closes, focus stays inside and returns to the opener.
 */
export function AddModelSheet({ onClose, title = 'Add a model' }: { onClose: () => void; title?: string }) {
  const providerRef = useRef<HTMLSelectElement>(null);
  return (
    <Dialog title={title} onClose={onClose} initialFocus={providerRef} className="st-scope" width={480}>
      <div data-add-model-sheet>
        <AddModelForm initialFocusRef={providerRef} onSaved={onClose} onCancel={onClose} />
      </div>
    </Dialog>
  );
}
