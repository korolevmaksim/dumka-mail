import { summarySettings, summarySettingsFingerprint } from '../../../../shared/summarySettings';
import { getAIProviderConfig, isConfigurableAIProvider } from '../../../../shared/aiProviders';
import { providerIsSetUp } from '../../../../shared/addModel';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { useEffect, useId, useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { shouldSummarizeThread } from '../../../../shared/agentPrompts';
import type { MailThread } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { useAgentPrep } from '../../stores/useAgentPrep';

interface ThreadSummaryProps {
  thread: MailThread;
}

/**
 * Agent summary above a long thread (SPEC §3, §5): 2–4 bullets, streamed in,
 * behind one line so the newest message stays first.
 * Requested on mount for threads with more than 5 messages when a model is
 * configured; renders nothing on error, when refused, or without a model.
 */
export function ThreadSummary({ thread }: ThreadSummaryProps) {
  const store = useAppStore();
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const { openedThread, openedThreadMessages, openedThreadMessagesStatus } = store;
  const { modelStatus, getThreadSummary, requestThreadSummary } = useAgentPrep();

  // The open thread's loaded messages tell the length without a round trip
  // (wait until they are loaded); for any other thread the main process
  // checks the length itself.
  const isOpenThread = openedThread?.id === thread.id && openedThread.accountId === thread.accountId;
  const longEnough = !isOpenThread || (openedThreadMessagesStatus === 'ready'
    && shouldSummarizeThread(openedThreadMessages.filter(message => message.threadId === thread.id).length));
  const config = summarySettings(store.settings.ai);
  const mainProvider = store.aiProviderDesc?.preference;
  const provider = config.provider || (mainProvider && isConfigurableAIProvider(mainProvider) ? mainProvider : null);
  const model = config.model || (config.provider && provider
    ? store.customEnv[getAIProviderConfig(provider).modelEnv] || '' : store.settings.ai.globalDefaultModel?.trim() || store.aiProviderDesc?.model || '');
  const independentModel = Boolean(config.provider || config.model);
  const cacheKey = `${summarySettingsFingerprint(store.settings.ai)}\u0000${provider || ''}\u0000${model}`;
  const eligible = Boolean(provider && providerIsSetUp(store.customEnv, provider) && model.trim())
    && (independentModel || modelStatus !== 'none') && longEnough
    && resolveAccountSetting(store.settings, thread.accountId, 'modelMayReadMail').value;
  const lastMessageId = thread.signals?.lastMessageId || '';

  useEffect(() => {
    if (eligible) requestThreadSummary(thread, { cacheKey, independentModel });
    // Re-request when the thread, effective model or summary preferences change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible, thread.accountId, thread.id, lastMessageId, cacheKey, independentModel, requestThreadSummary]);

  if (!eligible) return null;
  const summary = getThreadSummary(thread, { cacheKey, independentModel });
  if (summary.status === 'idle' || summary.status === 'error') return null;
  if (summary.status === 'loading' && summary.bullets.length === 0) {
    return (
      <p className="reader-quiet reader-summary print-hidden" role="status" aria-live="polite">
        <Sparkles aria-hidden="true" />
        Summarising…
      </p>
    );
  }

  return (
    <section aria-label="Thread summary" aria-busy={summary.status === 'loading'} className="reader-summary print-hidden">
      <button
        type="button"
        className="reader-quiet"
        aria-expanded={open}
        aria-controls={open ? bodyId : undefined}
        onClick={() => setOpen(value => !value)}
        data-thread-summary-label
      >
        <Sparkles aria-hidden="true" />
        Summary by the model
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div id={bodyId} className="reader-explained">
          <ul>
            {summary.bullets.map((bullet, index) => <li key={index}>{bullet}</li>)}
          </ul>
          {/* Said in words: a summary is the model's reading, not a fact. */}
          <p className="reader-note">Check the messages before you act on it.</p>
        </div>
      )}
    </section>
  );
}
