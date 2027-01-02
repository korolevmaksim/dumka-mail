import { useState } from 'react';
import { X } from 'lucide-react';
import type { AgentPlanActionKind, AgentPlanActionPreview, AgentPlanItem } from '../../../../../shared/types';
import { emitToast } from '../../../lib/toastBus';
import { useAppStore } from '../../../stores/AppStore';
import { revealThread } from '../../panel/panelNavigation';
import { Button, IconButton } from '../../ui';

const ACTION_LABELS: Record<AgentPlanActionKind, string> = {
  openThread: 'Open',
  markRead: 'Mark read',
  archive: 'Archive',
  draftReply: 'Open draft',
  setReminder: 'Snooze',
  applyLabel: 'Apply label',
  unsubscribe: 'Review',
};

const BLOCKED: Record<AgentPlanActionPreview['eligibility'], string | null> = {
  ready: null,
  focusOnly: null,
  requiresReconnect: 'Reconnect Gmail first',
  threadMissing: 'No longer stored on this Mac',
  labelMissing: 'The label is missing',
};

/** Suggested actions waiting for approval. Each one runs only when the person approves it. */
export function AskPlan() {
  const store = useAppStore();
  const [busy, setBusy] = useState<string | null>(null);
  const items = store.agentPlan?.items ?? [];
  if (items.length === 0) return null;

  const approve = async (item: AgentPlanItem) => {
    const thread = store.threads.find(entry => entry.accountId === item.accountId && entry.id === item.threadId);
    setBusy(item.id);
    try {
      // Unsubscribing goes through its own confirmation in the conversation.
      if (thread && (item.action === 'openThread' || item.action === 'unsubscribe')) {
        await revealThread(store, thread, item.citation.messageId);
        if (item.action === 'openThread') store.rejectAgentPlanItem(item.id);
        return;
      }
      if (thread && item.action === 'draftReply') await revealThread(store, thread);
      await store.applyAgentPlanItem(item);
    } catch (error) {
      console.error('Could not apply a suggested action:', error);
      emitToast({ type: 'error', message: 'Could not apply this suggestion.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="ask-plan" aria-label="Suggested actions">
      <h4 className="ui-label">Suggested actions</h4>
      {items.map(item => {
        const blocked = BLOCKED[store.agentPlanActionPreview(item).eligibility];
        return (
          <div key={item.id} className="ask-plan-item ui-inset">
            <b>{item.title}</b>
            <span className="ui-meta">{[item.subject, item.sender].filter(Boolean).join(' · ')}</span>
            {item.reason && <p>{item.reason}</p>}
            <div className="ask-plan-actions">
              <Button size="sm" disabled={Boolean(blocked) || busy !== null} title={blocked ?? undefined} onClick={() => void approve(item)}>
                {ACTION_LABELS[item.action]}
              </Button>
              {blocked && <span className="ui-meta flex-1">{blocked}</span>}
              <IconButton size="sm" icon={X} label="Dismiss suggestion" className="ml-auto" onClick={() => store.rejectAgentPlanItem(item.id)} />
            </div>
          </div>
        );
      })}
    </section>
  );
}
