import { useEffect, useState } from 'react';
import { Check, ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { filterSearchableOptions } from '../../../../../shared/searchableOptions';
import type { AIProviderPreference } from '../../../../../shared/types';
import { ConfigurableAIProvider, getAIProviderConfig, isConfigurableAIProvider, resolveConfiguredProviderModel } from '../../../../../shared/aiProviders';
import { isAIProviderPreference } from '../../../../../shared/aiProviderPreference';
import { useAppStore } from '../../../stores/AppStore';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { Button, Popover, usePopover } from '../../ui';
import {
  resolveAssistantModelProvider,
  resolveAssistantModelSummary,
  shouldFetchAssistantModelCatalog,
} from '../../../lib/aiAssistantModelControls';

const THINKING_CONTROLS: Partial<Record<ConfigurableAIProvider, {
  envKey: string;
  linkedEnv?: { key: string; enabledValue: string; disabledValue: string };
  options: { value: string; label: string }[];
}>> = {
  openAI: {
    envKey: 'OPENAI_REASONING_EFFORT',
    options: [
      { value: 'disabled', label: 'Off' },
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
    ],
  },
  anthropic: {
    envKey: 'ANTHROPIC_THINKING_EFFORT',
    options: [
      { value: 'disabled', label: 'Off' },
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'max', label: 'Max' },
    ],
  },
  gemini: {
    envKey: 'GEMINI_THINKING_LEVEL',
    options: [
      { value: 'disabled', label: 'Off' },
      { value: 'LOW', label: 'Low' },
      { value: 'MEDIUM', label: 'Medium' },
      { value: 'HIGH', label: 'High' },
    ],
  },
  openRouter: {
    envKey: 'OPENROUTER_REASONING_EFFORT',
    options: [
      { value: 'disabled', label: 'Off' },
      { value: 'minimal', label: 'Minimal' },
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'xhigh', label: 'Extra high' },
      { value: 'max', label: 'Max' },
    ],
  },
  deepSeek: {
    envKey: 'DEEPSEEK_REASONING_EFFORT',
    linkedEnv: { key: 'DEEPSEEK_THINKING', enabledValue: 'enabled', disabledValue: 'disabled' },
    options: [
      { value: 'disabled', label: 'Off' },
      { value: 'high', label: 'High' },
      { value: 'max', label: 'Max' },
    ],
  },
};

/** The provider's model list, unfolded inside the popover so nothing is clipped. */
function ModelPicker({ value, options, onChange }: { value: string; options: string[]; onChange: (model: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  useEscapeLayer(open, () => setOpen(false));
  const all = !value || options.includes(value) ? options : [value, ...options];
  const shown = filterSearchableOptions(all, query);
  const pick = (model: string) => { onChange(model); setOpen(false); };
  return (
    <div className="ask-model-picker">
      <button type="button" className="ui-input ask-model-value" aria-expanded={open} aria-label={`Model: ${value || 'none chosen'}`}
        onClick={() => { setQuery(''); setOpen(!open); }}>
        <span>{value || 'Choose a model'}</span><ChevronDown aria-hidden="true" />
      </button>
      {open && <>
        <label className="ui-search">
          <Search aria-hidden="true" />
          <input autoFocus value={query} placeholder="Search models" aria-label="Search models" onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && shown[0]) { event.preventDefault(); pick(shown[0]); } }} />
        </label>
        <div role="listbox" aria-label="Models" className="ask-model-list">
          {shown.length === 0 && <p className="ui-meta">No models found</p>}
          {shown.map(model => (
            <button key={model} type="button" role="option" aria-selected={model === value} className="ui-menu-item" onClick={() => pick(model)}>
              <span className="min-w-0 flex-1 truncate">{model}</span>{model === value && <Check aria-hidden="true" />}
            </button>
          ))}
        </div>
      </>}
    </div>
  );
}

/** Provider, model and thinking level of Ask Dumka, one line until it is opened. */
export function ModelControls() {
  const store = useAppStore();
  const popover = usePopover();
  const aiControlsOpen = popover.open;

  const [modelList, setModelList] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const effectiveProvider = store.aiProvider === 'automatic' ? store.aiProviderDesc?.preference : store.aiProvider;
  const modelProvider = resolveAssistantModelProvider(store.aiProvider, store.aiProviderDesc);
  const modelProviderConfig = modelProvider ? getAIProviderConfig(modelProvider) : null;
  const cachedModels = modelProvider ? store.modelsCache[modelProvider] : undefined;
  const modelCatalogApiKey = modelProviderConfig ? store.customEnv[modelProviderConfig.apiKeyEnv] || '' : '';
  const modelCatalogBaseUrl = modelProviderConfig ? store.customEnv[modelProviderConfig.baseUrlEnv] || '' : '';
  const thinkingControl = modelProvider ? THINKING_CONTROLS[modelProvider] : null;
  const configuredModel = modelProvider
    ? resolveConfiguredProviderModel(modelProvider, store.customEnv)
    : '';
  const thinkingValue = thinkingControl ? store.customEnv[thinkingControl.envKey] || 'disabled' : '';
  const thinkingLabel = thinkingControl
    ? thinkingControl.options.find(option => option.value === thinkingValue)?.label || thinkingValue
    : '';
  const providerLabel = effectiveProvider && isConfigurableAIProvider(effectiveProvider)
    ? getAIProviderConfig(effectiveProvider).displayName
    : store.aiProvider === 'automatic'
      ? 'Automatic'
      : store.aiProvider === 'disabled'
        ? 'Disabled'
        : 'Compatible';
  const modelSummary = resolveAssistantModelSummary(modelProvider, configuredModel, store.aiProviderDesc);
  const controlsSummary = [
    providerLabel,
    modelSummary,
    thinkingControl ? `${thinkingLabel} thinking` : null,
  ].filter(Boolean).join(' · ');

  const updateThinkingLevel = async (value: string) => {
    if (!thinkingControl) return;
    const config: Record<string, string> = { [thinkingControl.envKey]: value };
    if (thinkingControl.linkedEnv) {
      config[thinkingControl.linkedEnv.key] = value === 'disabled'
        ? thinkingControl.linkedEnv.disabledValue
        : thinkingControl.linkedEnv.enabledValue;
    }
    await store.saveAIConfig(config);
  };

  const updateProvider = async (providerValue: string) => {
    if (!isAIProviderPreference(providerValue)) return;

    const provider = providerValue as AIProviderPreference;
    store.setAiProvider(provider);
    await store.updateSettings(settings => {
      settings.ai.provider = provider;
    });
    await store.saveAIConfig({ PMC_AI_PROVIDER: provider });
    if (isConfigurableAIProvider(provider)) {
      store.setAiModel(resolveConfiguredProviderModel(provider, store.customEnv));
    }
  };

  const updateModel = async (model: string) => {
    store.setAiModel(model);
    if (!modelProvider) return;
    const providerConfig = getAIProviderConfig(modelProvider);
    await store.saveAIConfig({ [providerConfig.modelEnv]: model });
  };

  useEffect(() => {
    if (!modelProvider || !configuredModel) return;
    if (store.aiModel !== configuredModel) {
      store.setAiModel(configuredModel);
    }
  }, [modelProvider, configuredModel, store.aiModel]);

  useEffect(() => {
    let active = true;
    if (!modelProvider) {
      setModelList([]);
      setLoadingModels(false);
      return;
    }

    if (cachedModels && cachedModels.length > 0) {
      setModelList(cachedModels);
      setLoadingModels(false);
      return;
    }

    if (!shouldFetchAssistantModelCatalog({ controlsOpen: aiControlsOpen, modelProvider, cachedModels })) {
      setLoadingModels(false);
      return;
    }

    setLoadingModels(true);
    store.fetchModelsForProvider(modelProvider).then(fetched => {
      if (!active) return;
      setLoadingModels(false);
      if (fetched && fetched.length > 0) {
        setModelList(fetched);
      } else {
        setModelList(configuredModel ? [configuredModel] : []);
      }
    }).catch(err => {
      if (!active) return;
      console.error(`Failed to load models for ${modelProvider}:`, err);
      setLoadingModels(false);
      setModelList(configuredModel ? [configuredModel] : []);
    });

    return () => { active = false; };
  }, [aiControlsOpen, modelProvider, cachedModels, modelCatalogApiKey, modelCatalogBaseUrl, configuredModel]);

  return <>
    <Button variant="ghost" size="sm" icon={SlidersHorizontal} className="ask-model" aria-haspopup="dialog"
      title={`Model controls: ${controlsSummary || 'AI disabled'}`}
      aria-label={`Model controls: ${controlsSummary || 'AI disabled'}`} {...popover.triggerProps}>
      <span className="truncate">{controlsSummary || 'AI disabled'}</span>
    </Button>
    {popover.anchor && (
      <Popover anchor={popover.anchor} onClose={popover.close} label="Model controls" align="end" width={300} className="ask-model-menu">
        <label className="ask-model-field">
          <span className="ui-label">Provider</span>
          <select data-autofocus className="ui-input" value={store.aiProvider} onChange={e => void updateProvider(e.target.value)}>
            <option value="automatic">Automatic</option>
            <option value="openAI">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="gemini">Gemini</option>
            <option value="openRouter">OpenRouter</option>
            <option value="deepSeek">DeepSeek</option>
            <option value="openAICompatible">Local compatible</option>
            <option value="disabled">Disabled</option>
          </select>
        </label>
        {modelProvider && (
          <div className="ask-model-field">
            <span className="ui-label">Model</span>
            {loadingModels
              ? <span className="ui-meta animate-pulse">Loading…</span>
              : <ModelPicker value={configuredModel || store.aiModel} options={modelList} onChange={model => void updateModel(model)} />}
          </div>
        )}
        {thinkingControl && (
          <label className="ask-model-field">
            <span className="ui-label">Thinking</span>
            <select className="ui-input" value={thinkingValue} onChange={e => void updateThinkingLevel(e.target.value)}>
              {thinkingControl.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        )}
      </Popover>
    )}
  </>;
}
