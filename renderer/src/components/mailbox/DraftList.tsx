import type { AccountTag } from '../../../../shared/accountTags';
import type { Draft } from '../../../../shared/types';
import type { ListItemMetrics } from '../../lib/inboxListItems';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { DraftRow } from './DraftRow';

export function DraftList({ metrics, accountTags }: { metrics: ListItemMetrics; accountTags: ReadonlyMap<string, AccountTag> }) {
  const store = useAppStore();
  /** Cancels a pending scheduled send via the transactional IPC path. */
  const cancelScheduledDraft = async (draft: Draft) => {
    if (!draft.sendAt) return;
    try {
      const rows = await window.electronAPI.listScheduledSends(draft.accountId);
      const target = rows.find(
        row => row.draftId === draft.id
          && row.sendAt === draft.sendAt
          && row.rfcMessageId === draft.rfcMessageId
          && row.updatedAt === draft.updatedAt,
      );
      if (target) {
        await store.cancelScheduledSend(target);
      } else {
        emitToast({ type: 'warning', message: 'Scheduled send is no longer available to cancel.' });
        await store.loadDrafts();
      }
    } catch (error) {
      console.error('Failed to cancel scheduled draft:', error);
      emitToast({ type: 'error', message: 'Could not cancel the scheduled send.' });
      await store.loadDrafts();
    }
  };

  const openDraftFromList = async (draft: Draft) => {
    const thread = draft.threadId
      ? store.threads.find(candidate => candidate.id === draft.threadId && candidate.accountId === draft.accountId) || null
      : null;
    store.setWorkspaceView('mail');
    if (thread) {
      await store.openThread(thread);
      store.setComposeLayout('inline');
    } else {
      await store.openThread(null);
      store.setComposeLayout('floating');
    }
    store.setActiveDraft(draft);
  };

  return <div role="presentation" className="ml-drafts">{store.draftsList.map(draft => (
    <DraftRow
      key={draft.id}
      draft={draft}
      height={metrics.row}
      showAvatars={store.settings.appearance.showAvatars}
      avatarSize={metrics.avatar}
      active={store.activeDraft?.id === draft.id}
      accountTag={accountTags.get(draft.accountId)}
      onOpen={() => void openDraftFromList(draft)}
      onDiscard={() => void store.discardDraft(draft.id)}
      onCancelSchedule={draft.sendAt ? () => void cancelScheduledDraft(draft) : undefined}
    />
  ))}</div>;
}
