import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { hasStoredKey, providerIsSetUp } from '../../../../../shared/addModel';
import { isAIModelMissing, isAIProviderUnavailable } from '../../../../../shared/aiErrors';
import { resolveAIProviderPreference } from '../../../../../shared/aiProviderPreference';
import { getAIProviderConfig, isConfigurableAIProvider } from '../../../../../shared/aiProviders';
import type { AISettings } from '../../../../../shared/types';
import { Banner, Button, Tag } from '../../ui';
import { accountKey, connectedAccounts } from '../accountActions';
import { AccountAccessRow } from '../AccountOverrides';
import { AddModelForm, AddModelSheet } from '../AddModelSheet';
import { AGENT_RULE_ROWS, AgentRulesPanel } from '../AgentRulesPanel';
import { AIPromptShortcutsPanel } from '../AIPromptShortcutsPanel';
import { BackgroundModelRows, BackgroundWorkRows } from '../BackgroundWorkSection';
import { EmbeddingSettingsPanel } from '../EmbeddingSettingsPanel';
import { MCPAndSearchSettingsPanel } from '../MCPAndSearchSettingsPanel';
import { TextArea } from '../SettingsControls';
import { SortingEngineSettings } from '../SortingEngineSettings';
import { SummaryModelRows, SummarySection } from '../SummarySettingsSection';
import { ADVANCED_PROVIDER_ROWS, AdvancedProviderSettings } from './AISettingsTab';
import { SettingRow, SettingSelectRow, SettingToggleRow, SettingsBlock, SettingsCard, SettingsDisclosure, SettingsEmpty, SettingsGroup } from './SettingsPageParts';

const TONES: Array<{ value: AISettings['replyTone']; label: string }> = [
  { value: 'direct', label: 'Direct' }, { value: 'concise', label: 'Concise' }, { value: 'warm', label: 'Warm' }, { value: 'formal', label: 'Formal' },
];

function ProviderSection() {
  const store = useAppStore();
  const [editing, setEditing] = useState(false);
  // The inline form stays until it was saved, so a half-finished setup is not swapped away.
  const [setup, setSetup] = useState(false);
  const descriptor = store.aiProviderDesc;
  const preference = resolveAIProviderPreference(store.settings.ai.provider, store.customEnv.PMC_AI_PROVIDER);
  const active = descriptor && isConfigurableAIProvider(descriptor.preference) ? descriptor.preference : null;
  const provider = active ?? (isConfigurableAIProvider(preference) ? preference : null);
  const connected = Boolean(descriptor) && !isAIProviderUnavailable(descriptor) && active !== null;
  const model = store.settings.ai.globalDefaultModel?.trim()
    || (provider ? (store.customEnv[getAIProviderConfig(provider).modelEnv] || '').trim() : '')
    || descriptor?.model || '';
  const ready = connected || (preference !== 'disabled' && provider !== null && providerIsSetUp(store.customEnv, provider) && Boolean(model));

  if (setup || (!ready && preference !== 'disabled')) {
    return (
      <SettingsGroup title="Provider" anchor="provider">
        <SettingsCard>
          <SettingsBlock>
            <Banner tone="ai" icon={Sparkles}>
              {isAIModelMissing(descriptor)
                ? `A key for ${descriptor?.displayName} is saved, but no model is chosen. Choose one below.`
                : 'Connect an AI provider with your own key to get summaries, reply drafts and Ask Dumka. Without one, mail is sorted by rules on this Mac.'}
            </Banner>
            <div onChangeCapture={() => setSetup(true)}>
              <AddModelForm onSaved={() => setSetup(false)} />
            </div>
          </SettingsBlock>
        </SettingsCard>
      </SettingsGroup>
    );
  }

  const keyNote = provider && hasStoredKey(store.customEnv, provider)
    ? (store.settings.privacy.useKeychainForSecrets ? 'Key stored in the keychain' : 'Key stored on this Mac')
    : 'Connected';
  return (
    <SettingsGroup title="Provider" anchor="provider">
      {editing && <AddModelSheet title={ready ? 'Change provider or model' : 'Add a model'} onClose={() => setEditing(false)} />}
      <SettingsCard>
        {ready && provider ? (
          <>
            <SettingRow rowKey="aiProvider" title={getAIProviderConfig(provider).displayName} description={keyNote}
              badge={<Tag tone="success" icon={Check}>Connected</Tag>}
              control={() => <Button size="sm" onClick={() => setEditing(true)}>Change</Button>} />
            <SettingRow rowKey="aiModel" title="Model" description="Used for summaries, reply drafts and Ask Dumka"
              control={() => <span className="st-value">{model}</span>} />
          </>
        ) : (
          <SettingRow rowKey="aiProvider" title="AI is off" description="Choose a provider to turn it back on"
            control={() => <Button size="sm" variant="primary" onClick={() => setEditing(true)}>Set up</Button>} />
        )}
      </SettingsCard>
    </SettingsGroup>
  );
}

export function AIPage() {
  const store = useAppStore();
  const ai = store.settings.ai;
  const accounts = connectedAccounts(store.accounts);
  const set = <K extends keyof AISettings>(key: K, value: AISettings[K]) => {
    void store.updateSettings(settings => { settings.ai[key] = value; });
  };
  const style = ai.replyStyleFromSent !== false;

  return (
    <>
      <ProviderSection />

      <SettingsGroup title="Access" anchor="ai-access">
        <SettingsCard>
          {accounts.length === 0 && <SettingsEmpty>Connect a Gmail account to choose what AI can read.</SettingsEmpty>}
          {accounts.map(account => <AccountAccessRow key={account.id} accountId={accountKey(account)} title={account.email} rowKey={`access-${accountKey(account)}`} />)}
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="What AI does" anchor="ai-work">
        <SettingsCard>
          <BackgroundWorkRows />
          <SettingToggleRow rowKey="replyStyleFromSent" attrs={{ 'data-setting': 'replyStyleFromSent' }} title="Match my writing style" checked={style}
            description={style
              ? 'Drafts include up to three short excerpts of your own sent mail, to the same person when possible'
              : 'Drafts use only the conversation, the tone and your notes'}
            onChange={value => set('replyStyleFromSent', value)} />
          <SettingSelectRow rowKey="replyTone" title="Reply tone" value={ai.replyTone} options={TONES} onChange={value => set('replyTone', value)} />
          <SettingToggleRow rowKey="smartCompose" title="Suggestions while typing"
            description={store.settings.compose.smartCompose ? 'AI suggests how to finish a sentence. Press Tab to accept' : 'No suggestions while you type'}
            checked={store.settings.compose.smartCompose}
            onChange={value => { void store.updateSettings(settings => { settings.compose.smartCompose = value; }); }} />
          <SettingToggleRow rowKey="translationEnabled" title="Offer translation" description="Adds “Translate to English” to the command palette"
            checked={ai.translationEnabled} onChange={value => set('translationEnabled', value)} />
          <SettingToggleRow rowKey="savePromptHistory" title="Keep chat history"
            description={ai.savePromptHistory ? 'Conversations with Ask Dumka are saved on this Mac' : 'Conversations with Ask Dumka are not saved'}
            checked={ai.savePromptHistory} onChange={value => set('savePromptHistory', value)} />
          <SettingRow rowKey="personalizationNotes" title="About you" description="Context and preferences AI uses in drafts and answers">
            <TextArea aria-label="About you" rows={2} placeholder="I run operations at Northwind. Keep replies short" value={ai.personalizationNotes}
              onChange={value => set('personalizationNotes', value)} />
          </SettingRow>
        </SettingsCard>
      </SettingsGroup>

      <SummarySection />
      <EmbeddingSettingsPanel />
      <MCPAndSearchSettingsPanel />
      <AIPromptShortcutsPanel />

      <SettingsDisclosure anchor="ai-advanced" summary="Models for each task, all providers, access default"
        holds={[...ADVANCED_PROVIDER_ROWS, ...AGENT_RULE_ROWS, 'backgroundModel', 'backgroundProvider', 'sortingEngine', 'decisionsMinConfidence', 'summaryProvider', 'summaryModel', 'allowMailBodyContext']}>
        <SettingsGroup title="Background work">
          <SettingsCard>
            <SortingEngineSettings />
            <BackgroundModelRows />
          </SettingsCard>
        </SettingsGroup>
        <SettingsGroup title="Summaries">
          <SettingsCard><SummaryModelRows /></SettingsCard>
        </SettingsGroup>
        <SettingsGroup title="Access default">
          <SettingsCard>
            <SettingToggleRow rowKey="allowMailBodyContext" title="Allow AI access by default"
              description="Applies to every account without its own setting, including ones you add later"
              checked={ai.allowMailBodyContext} onChange={value => set('allowMailBodyContext', value)} />
          </SettingsCard>
        </SettingsGroup>
        <AdvancedProviderSettings />
        <AgentRulesPanel />
      </SettingsDisclosure>
    </>
  );
}
