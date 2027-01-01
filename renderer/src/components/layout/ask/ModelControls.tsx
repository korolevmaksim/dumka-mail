import { useEffect, useRef, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { AIProviderPreference } from '../../../../../shared/types';
import { ConfigurableAIProvider, getAIProviderConfig, isConfigurableAIProvider, resolveConfiguredProviderModel } from '../../../../../shared/aiProviders';
import { isAIProviderPreference } from '../../../../../shared/aiProviderPreference';
import { useAppStore } from '../../../stores/AppStore';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { SearchableSelect } from '../../common/SearchableSelect';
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
      { value: 'xhigh', label: 'XHigh' },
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

/** Provider, model and thinking level of Ask Dumka, one line until it is opened. */
export function ModelControls() {
  const store = useAppStore();
  const [aiControlsOpen, setAiControlsOpen] = useState(false);
  const aiControlsRef = useRef<HTMLDivElement>(null);
  // A layer inside the panel: Esc closes it first.
  useEscapeLayer(aiControlsOpen, () => setAiControlsOpen(false));

  useEffect(() => {
    if (!aiControlsOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!aiControlsRef.current?.contains(event.target as Node)) {
        setAiControlsOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [aiControlsOpen]);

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

  return (
    <div ref={aiControlsRef} className="ask-model">
      <button
        type="button"
        onClick={() => setAiControlsOpen(open => !open)}
        title="Model controls"
        aria-label={`Model controls: ${controlsSummary || 'AI disabled'}`}
        aria-expanded={aiControlsOpen}
        aria-haspopup="dialog"
      >
        <SlidersHorizontal aria-hidden="true" />
        <span>{controlsSummary || 'AI disabled'}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {aiControlsOpen && (
          <div role="dialog" aria-label="Model controls" className="dm-overlay ask-model-menu">
            <div className="flex flex-col gap-2 text-[calc(12px*var(--font-scale))]">
              <label className="flex items-center justify-between gap-3">
                <span className="shrink-0 text-[var(--text-secondary)]">Provider</span>
                <select
                  value={store.aiProvider}
                  onChange={(e) => void updateProvider(e.target.value)}
                  className="min-w-0 flex-1 bg-[var(--panel-bg)] border border-[var(--control-border)] rounded px-1.5 py-1 text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                >
                  <option value="automatic">Automatic</option>
                  <option value="openAI">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="gemini">Gemini</option>
                  <option value="openRouter">OpenRouter</option>
                  <option value="deepSeek">DeepSeek</option>
                  <option value="openAICompatible">Local Compatible</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
              {modelProvider && (
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-[var(--text-secondary)]">Model</span>
                  {loadingModels ? (
                    <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] animate-pulse">Loading…</span>
                  ) : (
                    <SearchableSelect
                      value={configuredModel || store.aiModel}
                      options={modelList}
                      onChange={(model) => void updateModel(model)}
                      placeholder="Search models"
                      emptyLabel="No models found"
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
              )}
              {thinkingControl && (
                <label className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-[var(--text-secondary)]">Thinking</span>
                  <select
                    value={thinkingValue}
                    onChange={(e) => void updateThinkingLevel(e.target.value)}
                    className="min-w-0 flex-1 bg-[var(--panel-bg)] border border-[var(--control-border)] rounded px-1.5 py-1 text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    {thinkingControl.options.map(option => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
      )}
    </div>
  );
}
