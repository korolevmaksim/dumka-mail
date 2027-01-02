// AI summary above a long conversation: 2–4 bullets, streamed in. Requested
// when a conversation with more than 5 messages opens and AI may read it.
import { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { summarySettings, summarySettingsFingerprint } from '../../../../shared/summarySettings';
import { getAIProviderConfig, isConfigurableAIProvider } from '../../../../shared/aiProviders';
import { providerIsSetUp } from '../../../../shared/addModel';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { shouldSummarizeThread } from '../../../../shared/agentPrompts';
import type { MailMessage, MailThread } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { useAgentPrep, type ThreadSummaryState } from '../../stores/useAgentPrep';
import { IconButton } from '../ui';
import { indexSummarySources, summarySource } from './source/summarySource';

export const SUMMARY_ID = 'reader-summary';

export interface InlineSummary {
  summary: ThreadSummaryState;
  /** This conversation gets a summary here. */
  eligible: boolean;
  visible: boolean;
  hide: () => void;
  /** Brings the summary back; false when there is none to show here. */
  show: () => boolean;
}

export function useInlineSummary(thread: MailThread, messageCount: number): InlineSummary {
  const store = useAppStore();
  const [hidden, setHidden] = useState(false);
  const { modelStatus, getThreadSummary, requestThreadSummary } = useAgentPrep();

  const config = summarySettings(store.settings.ai);
  const mainProvider = store.aiProviderDesc?.preference;
  const provider = config.provider || (mainProvider && isConfigurableAIProvider(mainProvider) ? mainProvider : null);
  const model = config.model || (config.provider && provider
    ? store.customEnv[getAIProviderConfig(provider).modelEnv] || '' : store.settings.ai.globalDefaultModel?.trim() || store.aiProviderDesc?.model || '');
  const independentModel = Boolean(config.provider || config.model);
  const cacheKey = `${summarySettingsFingerprint(store.settings.ai)}\u0000${provider || ''}\u0000${model}`;
  const eligible = Boolean(provider && providerIsSetUp(store.customEnv, provider) && model.trim())
    && (independentModel || modelStatus !== 'none') && shouldSummarizeThread(messageCount)
    && resolveAccountSetting(store.settings, thread.accountId, 'modelMayReadMail').value;
  const lastMessageId = thread.signals?.lastMessageId || '';

  useEffect(() => {
    if (eligible) requestThreadSummary(thread, { cacheKey, independentModel });
    // Re-request when the thread, effective model or summary preferences change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible, thread.accountId, thread.id, lastMessageId, cacheKey, independentModel, requestThreadSummary]);

  const summary = getThreadSummary(thread, { cacheKey, independentModel });
  const available = eligible && (summary.status === 'loading' || (summary.status === 'ready' && summary.bullets.length > 0));
  return {
    summary,
    eligible,
    visible: available && !hidden,
    hide: () => setHidden(true),
    show: () => {
      if (!available) return false;
      setHidden(false);
      return true;
    },
  };
}

export function ThreadSummary({ state, messages, onSource }: {
  state: InlineSummary; messages: readonly MailMessage[]; onSource: (messageId: string) => void;
}) {
  const { summary } = state;
  const index = useMemo(() => indexSummarySources(messages), [messages]);
  const sources = useMemo(
    // A bullet still being written would jump between messages.
    () => summary.bullets.map(bullet => (summary.status === 'ready' ? summarySource(bullet, index) : null)),
    [index, summary],
  );
  const loading = summary.status === 'loading';
  return (
    <section id={SUMMARY_ID} tabIndex={-1} aria-label="Summary by AI" aria-busy={loading} className="reader-summary" data-thread-summary-label>
      <div className="reader-summary-head">
        <Sparkles aria-hidden="true" />
        <strong>Summary</strong>
        <span className="ui-meta" title="Written by AI. Check the messages before you act on it.">by AI</span>
        <IconButton icon={X} size="sm" label="Hide summary" className="ml-auto" onClick={state.hide} />
      </div>
      {loading && summary.bullets.length === 0 ? (
        <div className="reader-shimmer" role="status" aria-label="Summarizing"><i /><i /></div>
      ) : (
        <ul>
          {summary.bullets.map((bullet, position) => {
            const source = sources[position];
            return (
              <li key={position}>
                {source
                  ? <button type="button" title="Show the message this likely comes from" onClick={() => onSource(source)}>{bullet}</button>
                  : bullet}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
