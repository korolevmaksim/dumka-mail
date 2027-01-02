// The AI config entries edited in Advanced, and the reasoning choices each provider takes.
import { addModelProviderLabel, providerIsSetUp } from '../../../../shared/addModel';
import { CONFIGURABLE_AI_PROVIDERS, getAIProviderConfig, type ConfigurableAIProvider } from '../../../../shared/aiProviders';
import { AI_SECRET_STORED_PLACEHOLDER, type AIProviderPreference } from '../../../../shared/types';

export const PROVIDER_PREFERENCES: Array<{ value: AIProviderPreference; label: string }> = [
  { value: 'automatic', label: 'Automatic' },
  ...CONFIGURABLE_AI_PROVIDERS.map(value => ({ value, label: addModelProviderLabel(value) })),
  { value: 'disabled', label: 'Off' },
];

export interface ReasoningField { key: string; label: string; options: Array<{ value: string; label: string }> }

const levels = (...pairs: Array<[string, string]>) => pairs.map(([value, label]) => ({ value, label }));
const DEFAULT: [string, string] = ['disabled', 'Provider default'];
const LOW: [string, string] = ['low', 'Low'];
const MEDIUM: [string, string] = ['medium', 'Medium'];
const HIGH: [string, string] = ['high', 'High'];

export function reasoningFields(provider: ConfigurableAIProvider, env: Record<string, string>): ReasoningField[] {
  switch (provider) {
    case 'openAI': return [{ key: 'OPENAI_REASONING_EFFORT', label: 'Reasoning', options: levels(DEFAULT, LOW, MEDIUM, HIGH) }];
    case 'anthropic': return [{ key: 'ANTHROPIC_THINKING_EFFORT', label: 'Reasoning', options: levels(['disabled', 'Off'], LOW, MEDIUM, HIGH, ['max', 'Max']) }];
    case 'gemini': return [{ key: 'GEMINI_THINKING_LEVEL', label: 'Reasoning', options: levels(DEFAULT, ['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High']) }];
    case 'openRouter': return [{ key: 'OPENROUTER_REASONING_EFFORT', label: 'Reasoning', options: levels(DEFAULT, ['minimal', 'Minimal'], LOW, MEDIUM, HIGH, ['xhigh', 'Extra high'], ['max', 'Max']) }];
    case 'deepSeek': return [
      { key: 'DEEPSEEK_THINKING', label: 'Thinking mode', options: levels(['disabled', 'Off'], ['enabled', 'On']) },
      ...(env.DEEPSEEK_THINKING === 'enabled' ? [{ key: 'DEEPSEEK_REASONING_EFFORT', label: 'Reasoning', options: levels(DEFAULT, HIGH, ['max', 'Max']) }] : []),
    ];
    case 'openAICompatible': return [];
    default: { const never: never = provider; return never; }
  }
}

export const OPENROUTER_EXTRAS = [
  { key: 'OPENROUTER_REFERER', label: 'Referrer address (optional)', fallback: '' },
  { key: 'OPENROUTER_APP_TITLE', label: 'App name', fallback: 'Dumka Mail' },
];

export function credentialKeys(provider: ConfigurableAIProvider): string[] {
  const config = getAIProviderConfig(provider);
  return [config.apiKeyEnv, config.baseUrlEnv, ...(provider === 'openRouter' ? OPENROUTER_EXTRAS.map(extra => extra.key) : [])];
}

export function storedCredential(env: Record<string, string>, key: string): string {
  return env[key] || OPENROUTER_EXTRAS.find(extra => extra.key === key)?.fallback || '';
}

export function isStoredSecret(value: string | undefined): boolean {
  return value === AI_SECRET_STORED_PLACEHOLDER;
}

export function providerStatus(env: Record<string, string>, provider: ConfigurableAIProvider): string {
  if (!providerIsSetUp(env, provider)) return 'Not set up';
  return (env[getAIProviderConfig(provider).modelEnv] || '').trim() || 'No model chosen';
}
