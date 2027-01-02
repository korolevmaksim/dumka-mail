import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { Button, IconButton } from '../ui';
import { ConfirmDialog } from './ConfirmDialog';
import { LinkButton, Metrics, ProgressBar, Select, StatusText, TextInput } from './SettingsControls';
import { useRevealable } from './settingsContext';
import { countLabel, errorMessage, formatCount } from './settingsValues';
import { Field, SettingRow, SettingSelectRow, SettingToggleRow, SettingsBlock, SettingsCard, SettingsGroup } from './tabs/SettingsPageParts';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import {
  AI_SECRET_STORED_PLACEHOLDER,
  type AIEmbeddingProvider,
  type AIEmbeddingSettings,
  type EmbeddingIndexJobState,
  type EmbeddingIndexReindexOptions,
  type EmbeddingIndexStatus,
} from '../../../../shared/types';
import {
  EMBEDDING_PROVIDER_ORDER,
  getEmbeddingProviderConfig,
  normalizeEmbeddingSettings,
} from '../../../../shared/embeddingProviders';
import { normalizeAccountKey, pruneAccountKeyVariants, resolveAccountEntry } from './embeddingAccountKeys';

const PROVIDER_NAMES: Partial<Record<AIEmbeddingProvider, string>> = { ollama: 'Ollama (local)', openAICompatible: 'Custom compatible' };
const JOB_LABELS: Record<EmbeddingIndexJobState, string> = { idle: 'Idle', running: 'Preparing', completed: 'Done', failed: 'Failed', cancelled: 'Stopped' };

type TestStatus =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

type IndexAction = 'refresh' | 'reindex' | 'rebuild' | 'deleteCurrent' | 'deleteOld' | 'cancel';

function isStoredSecretPlaceholder(value?: string): boolean {
  return value === AI_SECRET_STORED_PLACEHOLDER;
}

function compactModelKey(model: string): string {
  if (model.length <= 68) return model;
  return `${model.slice(0, 38)}…${model.slice(-22)}`;
}

export function EmbeddingSettingsPanel() {
  const store = useAppStore();
  const [formKeys, setFormKeys] = useState<Record<string, string>>({});
  const [setupOpen, setSetupOpen] = useRevealable(['embeddings']);
  const [confirming, setConfirming] = useState<'rebuild' | 'deleteCurrent' | 'deleteOld' | null>(null);
  const saveSecret = async (key: string, value: string) => {
    const trimmed = value.trim();
    if (!trimmed || isStoredSecretPlaceholder(trimmed)) return;
    await store.saveAIConfig({ [key]: trimmed });
    setFormKeys(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  const [testStatus, setTestStatus] = useState<TestStatus>({ status: 'idle' });
  const [indexStatus, setIndexStatus] = useState<EmbeddingIndexStatus | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [indexBusy, setIndexBusy] = useState<IndexAction | null>(null);
  const [localAccountId, setLocalAccountId] = useState<string>('');

  const targetAccountId = useMemo(() => {
    if (store.activeAccount && store.activeAccount.id !== 'unified') return store.activeAccount.email;
    return store.accounts[0]?.email || '';
  }, [store.activeAccount, store.accounts]);

  const activeAccountId = localAccountId || targetAccountId;
  const accountKey = normalizeAccountKey(activeAccountId);

  useEffect(() => {
    if (targetAccountId && !localAccountId) {
      setLocalAccountId(targetAccountId);
    }
  }, [targetAccountId]);

  const embeddingSettings = useMemo(() => {
    const accSettings = resolveAccountEntry(store.settings.ai.embeddingsByAccount, accountKey);
    return normalizeEmbeddingSettings(accSettings || store.settings.ai.embeddings);
  }, [accountKey, store.settings.ai.embeddings, store.settings.ai.embeddingsByAccount]);

  const semanticSearchEnabled = useMemo(() => {
    const accValue = resolveAccountEntry(store.settings.ai.semanticSearchEnabledByAccount, accountKey);
    if (accValue !== undefined) return accValue === true;
    return store.settings.ai.semanticSearchEnabled === true;
  }, [accountKey, store.settings.ai.semanticSearchEnabled, store.settings.ai.semanticSearchEnabledByAccount]);

  const providerConfig = getEmbeddingProviderConfig(embeddingSettings.provider);
  const keyName = providerConfig.apiKeyEnv;
  const keyValue = keyName ? formKeys[keyName] ?? store.customEnv[keyName] ?? '' : '';

  const currentModelStats = indexStatus?.models.find(model => model.isCurrent) || null;
  const isIndexRunning = indexStatus?.job?.state === 'running';
  const jobProgress = indexStatus?.job && indexStatus.job.total > 0
    ? Math.min(100, Math.round((indexStatus.job.processed / indexStatus.job.total) * 100))
    : null;
  const coverageProgress = indexStatus && indexStatus.totalMessages > 0
    ? Math.min(100, Math.round((indexStatus.indexedMessages / indexStatus.totalMessages) * 100))
    : 0;

  const updateEmbeddings = (patch: Partial<AIEmbeddingSettings>) => {
    if (!accountKey) return;
    store.updateSettings(settings => {
      if (!settings.ai.embeddingsByAccount) {
        settings.ai.embeddingsByAccount = {};
      }
      const current = resolveAccountEntry(settings.ai.embeddingsByAccount, accountKey) || settings.ai.embeddings;
      pruneAccountKeyVariants(settings.ai.embeddingsByAccount, accountKey);
      settings.ai.embeddingsByAccount[accountKey] = normalizeEmbeddingSettings({
        ...current,
        ...patch,
      });
    });
    setTestStatus({ status: 'idle' });
  };

  const updateProvider = (provider: AIEmbeddingProvider) => {
    const nextConfig = getEmbeddingProviderConfig(provider);
    updateEmbeddings({
      provider,
      // A model id belongs to one provider: it is entered again for the new one.
      model: '',
      baseURL: nextConfig.defaultBaseUrl,
      dimensions: null,
    });
  };

  const ensureProviderReady = async (): Promise<boolean> => {
    if (keyName && providerConfig.requiresApiKey && !keyValue) {
      emitToast({ type: 'warning', message: `Enter a ${providerConfig.displayName} API key first.` });
      return false;
    }

    if (keyName && keyValue && !isStoredSecretPlaceholder(keyValue)) {
      await saveSecret(keyName, keyValue);
    }

    return true;
  };

  const refreshIndexStatus = useCallback(async () => {
    if (!activeAccountId) {
      setIndexStatus(null);
      return;
    }

    setIndexError(null);
    try {
      setIndexStatus(await window.electronAPI.getEmbeddingIndexStatus(activeAccountId));
    } catch (err) {
      setIndexError(errorMessage(err));
    }
  }, [activeAccountId]);

  useEffect(() => {
    void refreshIndexStatus();
  }, [
    refreshIndexStatus,
    embeddingSettings.provider,
    embeddingSettings.model,
    embeddingSettings.baseURL,
    embeddingSettings.dimensions,
    semanticSearchEnabled,
  ]);

  useEffect(() => {
    if (!isIndexRunning) return undefined;
    const timer = window.setInterval(() => {
      void refreshIndexStatus();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isIndexRunning, refreshIndexStatus]);

  const runIndexAction = async (action: IndexAction, options?: EmbeddingIndexReindexOptions) => {
    if (!activeAccountId) {
      emitToast({ type: 'warning', message: 'Connect a mail account first.' });
      return;
    }

    setIndexBusy(action);
    setIndexError(null);
    try {
      if (action === 'refresh') {
        await refreshIndexStatus();
        return;
      }

      if (action === 'cancel') {
        setIndexStatus(await window.electronAPI.cancelEmbeddingReindex(activeAccountId));
        return;
      }

      if (action === 'deleteCurrent') {
        const currentModel = indexStatus?.currentModel;
        if (!currentModel) return;
        const result = await window.electronAPI.deleteEmbeddingIndex(activeAccountId, currentModel);
        setIndexStatus(result.status);
        emitToast({ type: 'success', message: `Deleted related search data for ${countLabel(result.deleted, 'message')}.` });
        return;
      }

      if (action === 'deleteOld') {
        const result = await window.electronAPI.deleteOtherEmbeddingIndexes(activeAccountId);
        setIndexStatus(result.status);
        emitToast({ type: 'success', message: `Deleted older related search data for ${countLabel(result.deleted, 'message')}.` });
        return;
      }

      if (!(await ensureProviderReady())) return;
      setIndexStatus(await window.electronAPI.startEmbeddingReindex(activeAccountId, options));
    } catch (err) {
      const message = errorMessage(err);
      setIndexError(message);
      emitToast({ type: 'error', message });
    } finally {
      setIndexBusy(null);
    }
  };

  const handleTest = async () => {
    if (!(await ensureProviderReady())) return;

    setTestStatus({ status: 'testing' });
    try {
      const result = await window.electronAPI.testEmbeddingConfig(embeddingSettings);
      setTestStatus({
        status: 'success',
        message: `Connected (${result.provider}, ${result.dimensions} dimensions)`,
      });
    } catch (err) {
      setTestStatus({ status: 'error', message: errorMessage(err) });
    }
  };

  const semanticSearchDisabled = !semanticSearchEnabled;
  const controlsDisabled = !activeAccountId || Boolean(indexBusy) || isIndexRunning || semanticSearchDisabled;
  const currentIndexRows = currentModelStats?.count || 0;
  const hasIndex = currentIndexRows > 0 || (indexStatus?.otherIndexedMessages || 0) > 0;
  const showSetup = semanticSearchEnabled || setupOpen || hasIndex;
  const spin = (action: IndexAction) => (indexBusy === action ? 'st-spin' : undefined);
  const job = indexStatus?.job;

  return (
    <SettingsGroup title="Related search" anchor="embeddings">
      {confirming && (
        <ConfirmDialog title={confirming === 'rebuild' ? 'Rebuild related search?' : 'Delete related search data?'}
          confirmLabel={confirming === 'rebuild' ? 'Rebuild' : 'Delete'} danger={confirming !== 'rebuild'} onClose={() => setConfirming(null)}
          onConfirm={() => void runIndexAction(confirming, confirming === 'rebuild' ? { clearCurrent: true } : undefined)}>
          {confirming === 'rebuild'
            ? 'All messages of this account are sent to the provider again. This can take a while and may cost money.'
            : 'Your mail is not affected. Related results come back only after the data is built again.'}
        </ConfirmDialog>
      )}
      <SettingsCard>
        {store.accounts.length > 1 && (
          <SettingSelectRow rowKey="embeddingsAccount" title="Account" value={activeAccountId} onChange={setLocalAccountId}
            options={store.accounts.map(account => ({ value: account.email, label: account.email }))} />
        )}
        <SettingToggleRow rowKey="semanticSearch" title="Related search results" checked={semanticSearchEnabled} disabled={!accountKey}
          description={semanticSearchEnabled
            ? 'Finds mail by meaning as well as exact words. Message text is sent to the provider below'
            : 'Search matches exact words only'}
          before={!semanticSearchEnabled && !hasIndex && accountKey
            ? <LinkButton aria-expanded={setupOpen} onClick={() => setSetupOpen(!setupOpen)}>{setupOpen ? 'Hide setup' : 'Set up'}</LinkButton>
            : undefined}
          onChange={value => {
            if (!accountKey) return;
            void store.updateSettings(settings => {
              if (!settings.ai.semanticSearchEnabledByAccount) settings.ai.semanticSearchEnabledByAccount = {};
              pruneAccountKeyVariants(settings.ai.semanticSearchEnabledByAccount, accountKey);
              settings.ai.semanticSearchEnabledByAccount[accountKey] = value;
            });
          }} />
        {showSetup && (
          <>
            <SettingsBlock>
              <div className="st-grid">
                <Field label="Provider">
                  <Select full value={embeddingSettings.provider} onChange={updateProvider}
                    options={EMBEDDING_PROVIDER_ORDER.map(provider => ({ value: provider, label: PROVIDER_NAMES[provider] ?? getEmbeddingProviderConfig(provider).optionLabel }))} />
                </Field>
                <Field label="Embedding model">
                  <TextInput autoComplete="off" spellCheck={false} placeholder={`As ${providerConfig.displayName} names it`} value={embeddingSettings.model}
                    onChange={model => updateEmbeddings({ model, dimensions: null })} />
                </Field>
                {keyName && (
                  <Field label={providerConfig.requiresApiKey ? 'API key' : 'API key (optional)'}>
                    <TextInput type="password" autoComplete="off" placeholder="Paste your key" value={keyValue}
                      onFocus={event => { if (isStoredSecretPlaceholder(keyValue)) event.currentTarget.select(); }}
                      onBlur={event => void saveSecret(keyName, event.currentTarget.value)}
                      onChange={next => setFormKeys(prev => ({ ...prev, [keyName]: next }))} />
                  </Field>
                )}
                <Field label="Server address">
                  <TextInput spellCheck={false} placeholder="https://" value={embeddingSettings.baseURL} onChange={baseURL => updateEmbeddings({ baseURL })} />
                </Field>
                {providerConfig.supportsDimensions && (
                  <Field label="Dimensions (optional)">
                    <TextInput type="number" min={1} step={1} placeholder="Model default" value={embeddingSettings.dimensions ? String(embeddingSettings.dimensions) : ''}
                      onChange={next => updateEmbeddings({ dimensions: next ? Number(next) : null })} />
                  </Field>
                )}
              </div>
              {!embeddingSettings.model && <span className="st-desc">Enter an embedding model. Nothing is prepared until one is set.</span>}
              <div className="st-line">
                <Button size="sm" disabled={testStatus.status === 'testing'} onClick={() => void handleTest()}>{testStatus.status === 'testing' ? 'Testing…' : 'Test connection'}</Button>
                {testStatus.status === 'success' && <StatusText tone="success">{testStatus.message}</StatusText>}
                {testStatus.status === 'error' && <StatusText tone="error">{testStatus.message}</StatusText>}
              </div>
            </SettingsBlock>
            <SettingRow rowKey="embeddingIndex" title="Prepared messages"
              description={<span title={indexStatus?.currentModel || ''}>{activeAccountId || 'No account selected'}</span>}
              control={() => <IconButton icon={RefreshCw} label="Refresh status" className={spin('refresh')} disabled={!activeAccountId || Boolean(indexBusy)} onClick={() => void runIndexAction('refresh')} />}>
              <ProgressBar label="Prepared messages" done={!isIndexRunning} percent={isIndexRunning && jobProgress !== null ? jobProgress : coverageProgress} />
              <Metrics label="Related search data" items={[
                { label: 'Ready', value: formatCount(indexStatus?.indexedMessages || 0) },
                { label: 'Waiting', value: formatCount(indexStatus?.pendingMessages || 0) },
                { label: 'Total', value: formatCount(indexStatus?.totalMessages || 0) },
                { label: 'From older models', value: formatCount(indexStatus?.otherIndexedMessages || 0) },
              ]} />
              {job && job.state !== 'completed' && job.state !== 'idle' && (
                <span className="st-desc">
                  {JOB_LABELS[job.state]}: {formatCount(job.processed)} of {formatCount(job.total)}
                  {job.failed > 0 ? ` · ${formatCount(job.failed)} failed` : ''}{job.error ? ` · ${job.error}` : ''}
                </span>
              )}
              {semanticSearchDisabled && <span className="st-desc">Turn on related search to prepare messages.</span>}
              {indexError && <StatusText tone="error">{indexError}</StatusText>}
              <div className="st-line">
                {isIndexRunning ? (
                  <Button size="sm" variant="danger" icon={XCircle} disabled={indexBusy === 'cancel'} onClick={() => void runIndexAction('cancel')}>Stop</Button>
                ) : (
                  <>
                    <Button size="sm" icon={RefreshCw} className={spin('reindex')} disabled={controlsDisabled} onClick={() => void runIndexAction('reindex')}>Prepare missing</Button>
                    <Button size="sm" icon={RotateCcw} className={spin('rebuild')} disabled={controlsDisabled} onClick={() => setConfirming('rebuild')}>Rebuild</Button>
                    <Button size="sm" variant="danger" icon={Trash2} disabled={!activeAccountId || Boolean(indexBusy) || currentIndexRows === 0} onClick={() => setConfirming('deleteCurrent')}>Delete current</Button>
                    <Button size="sm" variant="danger" icon={Trash2} disabled={!activeAccountId || Boolean(indexBusy) || (indexStatus?.otherIndexedMessages || 0) === 0} onClick={() => setConfirming('deleteOld')}>Delete older</Button>
                  </>
                )}
              </div>
              {indexStatus?.models.length ? (
                <div className="st-field">
                  {indexStatus.models.slice(0, 4).map(model => (
                    <div key={model.model} className="st-line st-desc" data-between data-nowrap>
                      <span className="st-path" title={model.model}>{model.isCurrent ? 'Current' : 'Older'}: {compactModelKey(model.model)}</span>
                      <span className="st-value">{formatCount(model.count)}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </SettingRow>
          </>
        )}
      </SettingsCard>
    </SettingsGroup>
  );
}
