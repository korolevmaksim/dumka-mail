import { useMemo, useState, useEffect } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { ArchiveRestore, Bell, Inbox, CheckCircle, X, Mail, MailOpen, Trash2, OctagonAlert, Tags } from 'lucide-react';
import { ThreadLabelMoveMenu } from '../ThreadLabelMoveMenu';
import { emitToast } from '../../lib/toastBus';
import { buildLabelTree, flattenLabelTree, labelDefinitionsForAccount, labelPresenceInThreads } from '../../../../shared/labels';
import { reverseMailActionKind } from '../../../../shared/mailActions';
import { aggregateMailActionResults } from '../../../../shared/mailActionFeedback';
import { presentMailActionFeedback, undoPayloadJson } from '../../lib/presentMailAction';

export function BatchActions() {
  const store = useAppStore();
  const [batchLabelMenuOpen, setBatchLabelMenuOpen] = useState(false);
  const selectedThreads = useMemo(
    () => store.threads.filter(thread => store.selectedThreadIds.has(thread.id)),
    [store.selectedThreadIds, store.threads],
  );
  const selectedThreadsAccountId = useMemo(() => {
    const accountIds = Array.from(new Set(selectedThreads.map(thread => thread.accountId)));
    return accountIds.length === 1 ? accountIds[0] : null;
  }, [selectedThreads]);
  const selectedUserLabelNodes = useMemo(
    () => flattenLabelTree(buildLabelTree(
      labelDefinitionsForAccount(store.labelDefinitions, selectedThreadsAccountId).filter(label => label.type !== 'system')
    )),
    [selectedThreadsAccountId, store.labelDefinitions],
  );
  const selectedLabelPresenceById = useMemo(() => {
    const presenceById: Record<string, 'some' | 'all'> = {};
    for (const node of selectedUserLabelNodes) {
      if (!node.label) continue;
      const presence = labelPresenceInThreads(node.label.id, selectedThreads);
      if (presence !== 'none') presenceById[node.label.id] = presence;
    }
    return presenceById;
  }, [selectedThreads, selectedUserLabelNodes]);
  useEffect(() => {
    if (!batchLabelMenuOpen) return;
    const close = () => setBatchLabelMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [batchLabelMenuOpen]);

  useEffect(() => {
    if (store.selectedThreadIds.size === 0) setBatchLabelMenuOpen(false);
  }, [store.selectedThreadIds.size]);

  const runSelectedLabelAction = (kind: 'moveToLabel' | 'applyLabel' | 'removeLabel', labelId: string) => {
    const threadIds = Array.from(store.selectedThreadIds);
    if (threadIds.length === 0) return;
    setBatchLabelMenuOpen(false);
    store.clearThreadSelection();
    const batchId = crypto.randomUUID();
    void (async () => {
      const results = await Promise.all(threadIds.map(threadId =>
        store.executeMailAction(kind, threadId, null, undefined, JSON.stringify({ labelId, silent: true, batchId }))
      ));
      const aggregated = aggregateMailActionResults(results);
      const reverseKind = reverseMailActionKind(kind);
      presentMailActionFeedback({
        result: aggregated,
        kind,
        count: results.length,
        succeeded: aggregated.succeeded,
        failed: aggregated.failed,
      }, {
        onUndo: reverseKind
          ? () => {
              const redoBatchId = crypto.randomUUID();
              void Promise.all(threadIds.map(threadId =>
                store.executeMailAction(
                  reverseKind,
                  threadId,
                  null,
                  undefined,
                  undoPayloadJson(JSON.stringify({ labelId }), {
                    silent: threadIds.length > 1,
                    batchId: redoBatchId,
                  }),
                )
              )).then(undoResults => {
                const undoAggregated = aggregateMailActionResults(undoResults);
                presentMailActionFeedback({
                  result: undoAggregated,
                  kind: reverseKind,
                  count: undoResults.length,
                  succeeded: undoAggregated.succeeded,
                  failed: undoAggregated.failed,
                }, {
                  onUndo: () => runSelectedLabelAction(kind, labelId),
                  onRetry: () => runSelectedLabelAction(kind, labelId),
                });
              }).catch(error => {
                console.error('Failed to undo label action:', error);
                emitToast({ type: 'error', message: 'Could not undo.' });
              });
            }
          : undefined,
        onRetry: () => runSelectedLabelAction(kind, labelId),
      });
    })();
  };

  const unmuteSelectedThreads = () => {
    const threadIds = Array.from(store.selectedThreadIds);
    if (threadIds.length === 0) return;
    store.clearThreadSelection();
    const batchId = crypto.randomUUID();
    void (async () => {
      const results = await Promise.all(threadIds.map(threadId =>
        store.unmuteThread(threadId, { silent: true, batchId })
      ));
      const aggregated = aggregateMailActionResults(results);
      presentMailActionFeedback({
        result: aggregated,
        kind: 'unmuteThread',
        count: results.length,
        succeeded: aggregated.succeeded,
        failed: aggregated.failed,
      }, {
        onUndo: () => {
          const redoBatchId = crypto.randomUUID();
          void Promise.all(threadIds.map(threadId =>
            store.muteThread(threadId, { silent: threadIds.length > 1, batchId: redoBatchId })
          )).then(muteResults => {
            const muteAggregated = aggregateMailActionResults(muteResults);
            presentMailActionFeedback({
              result: muteAggregated,
              kind: 'muteThread',
              count: muteResults.length,
              succeeded: muteAggregated.succeeded,
              failed: muteAggregated.failed,
            });
          }).catch(error => {
            console.error('Failed to remute threads:', error);
            emitToast({ type: 'error', message: 'Could not undo.' });
          });
        },
        onRetry: () => unmuteSelectedThreads(),
      });
    })().catch(error => {
      console.error('Failed to unmute selected threads:', error);
      emitToast({ type: 'error', message: 'Could not unmute the selected threads.' });
    });
  };

  return (
    <div className="dm-overlay absolute bottom-4 left-4 right-4 z-10 bg-[var(--panel-bg)]/90 backdrop-blur-md border border-[var(--strong-border)] shadow-xl rounded-xl px-3 py-2.5 flex items-center justify-between animate-fade-in gap-3">
      <span className="text-[calc(11px*var(--font-scale))] font-semibold text-[var(--text-primary)]">
        {store.selectedThreadIds.size} selected
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => store.executeBatchMailAction('markRead', Array.from(store.selectedThreadIds))}
          title="Mark as Read"
          className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
        >
          <MailOpen className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => store.executeBatchMailAction('markUnread', Array.from(store.selectedThreadIds))}
          title="Mark as Unread"
          className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
        >
          <Mail className="w-3.5 h-3.5" />
        </button>
        {store.mailboxView === 'inbox' && (
          <button
            type="button"
            onClick={() => store.executeBatchMailAction('markDone', Array.from(store.selectedThreadIds))}
            title="Archive / Done"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <CheckCircle className="w-3.5 h-3.5" />
          </button>
        )}
        <div className="relative">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              if (!selectedThreadsAccountId) {
                emitToast({ type: 'warning', message: 'Select threads from one account to apply Gmail labels.' });
                return;
              }
              setBatchLabelMenuOpen(value => !value);
            }}
            title="Label selected threads"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <Tags className="w-3.5 h-3.5" />
          </button>
          {batchLabelMenuOpen && (
            <ThreadLabelMoveMenu
              nodes={selectedUserLabelNodes}
              onSyncLabels={() => {
                if (selectedThreadsAccountId) void store.syncLabels(selectedThreadsAccountId);
              }}
              onMove={(labelId) => runSelectedLabelAction('moveToLabel', labelId)}
              onApply={(labelId) => runSelectedLabelAction('applyLabel', labelId)}
              onRemove={(labelId) => runSelectedLabelAction('removeLabel', labelId)}
              onClose={() => setBatchLabelMenuOpen(false)}
              labelPresenceById={selectedLabelPresenceById}
              className="absolute bottom-8 right-0"
            />
          )}
        </div>
        {store.mailboxView === 'spam' ? (
          <button
            type="button"
            onClick={() => store.executeBatchMailAction('restoreFromSpam', Array.from(store.selectedThreadIds))}
            title="Not Spam"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--success-solid)] cursor-pointer transition-colors"
          >
            <Inbox className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => store.executeBatchMailAction('reportSpam', Array.from(store.selectedThreadIds))}
            title="Move to Spam"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--warning-solid)] cursor-pointer transition-colors"
          >
            <OctagonAlert className="w-3.5 h-3.5" />
          </button>
        )}
        {store.mailboxView === 'trash' ? (
          <button
            type="button"
            onClick={() => store.executeBatchMailAction('restoreFromTrash', Array.from(store.selectedThreadIds))}
            title="Restore from Trash"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--success-solid)] cursor-pointer transition-colors"
          >
            <ArchiveRestore className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => store.executeBatchMailAction('moveToTrash', Array.from(store.selectedThreadIds))}
            title="Move to Trash"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--danger-solid)] cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
        {store.mailboxView === 'muted' && (
          <button
            type="button"
            onClick={unmuteSelectedThreads}
            title="Unmute selected"
            className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--success-solid)] cursor-pointer transition-colors"
          >
            <Bell className="w-3.5 h-3.5" />
          </button>
        )}
        <div className="w-px h-3.5 bg-[var(--border)] mx-1" />
        <button
          type="button"
          onClick={() => store.clearThreadSelection()}
          title="Cancel Selection (Esc)"
          className="p-1.5 hover:bg-[var(--border)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
