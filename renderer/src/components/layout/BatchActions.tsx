import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArchiveRestore, Bell, Check, Clock, Ellipsis, Inbox, Mail, MailOpen, Minus, OctagonAlert, Tag, Trash2, X, type LucideIcon } from 'lucide-react';
import { buildLabelTree, flattenLabelTree, labelDefinitionsForAccount, labelPresenceInThreads } from '../../../../shared/labels';
import { reverseMailActionKind } from '../../../../shared/mailActions';
import { aggregateMailActionResults } from '../../../../shared/mailActionFeedback';
import { threadHasLabel } from '../../../../shared/mailboxView';
import { selectableThreadIds } from '../../lib/inboxListItems';
import { presentMailActionFeedback, undoPayloadJson } from '../../lib/presentMailAction';
import { requestShell } from '../../lib/shellState';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { FloatingHost } from '../mailbox/FloatingHost';
import { ThreadLabelMoveMenu } from '../ThreadLabelMoveMenu';
import { Button, IconButton, MenuItem, Popover, usePopover } from '../ui';
import '../mailbox/mailbox.css';

type BatchKind = Parameters<ReturnType<typeof useAppStore>['executeBatchMailAction']>[0];
interface BarAction { label: string; icon: LucideIcon; run: () => void; tone?: 'danger' }

/** How much of the bar fits, measured in units that grow with the text. */
function useFit(fontScale: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(400);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => { if (element.clientWidth > 0) setWidth(element.clientWidth); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const room = width - 150 * Math.max(0, fontScale - 1);
  return { ref, fit: room >= 460 ? 'wide' : room >= 400 ? 'roomy' : room >= 350 ? 'mid' : 'tight' } as const;
}

/** Replaces the list header while conversations are selected. */
export function BatchActions() {
  const store = useAppStore();
  const labels = usePopover();
  const more = usePopover();
  const { ref, fit } = useFit(store.settings.appearance.fontScale || 1);
  const setBatchLabelMenuOpen = (_open: false) => labels.close();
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
      emitToast({ type: 'error', message: 'Could not unmute the selected conversations.' });
    });
  };

  const ids = Array.from(store.selectedThreadIds);
  const batch = (kind: BatchKind, only: string[] = ids) => () => { void store.executeBatchMailAction(kind, only); };
  const view = store.searchQuery.trim() ? 'allMail' : store.mailboxView;
  const count = ids.length;
  const all = selectableThreadIds(store.mailboxListItems);
  const allSelected = all.length > 0 && all.every(id => store.selectedThreadIds.has(id));
  const archivable = selectedThreads.filter(thread => threadHasLabel(thread, 'INBOX')).map(thread => thread.id);
  const anyUnread = selectedThreads.some(thread => thread.isUnread);
  const read: BarAction = { label: 'Mark as read', icon: MailOpen, run: batch('markRead') };
  const unread: BarAction = { label: 'Mark as unread', icon: Mail, run: batch('markUnread') };
  const trash: BarAction = { label: 'Move to Trash', icon: Trash2, run: batch('moveToTrash'), tone: 'danger' };
  const spam: BarAction = { label: 'Report spam', icon: OctagonAlert, run: batch('reportSpam') };
  const snooze: BarAction = { label: 'Snooze', icon: Clock, run: () => { requestShell({ type: 'snooze', threads: selectedThreads }); } };

  let primary: (BarAction & { short: string }) | null = null;
  if (view === 'trash') primary = { label: 'Restore from Trash', short: 'Restore', icon: ArchiveRestore, run: batch('restoreFromTrash') };
  else if (view === 'spam') primary = { label: 'Not spam', short: 'Not spam', icon: Inbox, run: batch('restoreFromSpam') };
  else if (view === 'muted') primary = { label: 'Unmute', short: 'Unmute', icon: Bell, run: unmuteSelectedThreads };
  else if (view === 'inbox') primary = { label: 'Archive', short: 'Archive', icon: Archive, run: batch('markDone') };
  else if (archivable.length > 0) primary = { label: `Archive ${archivable.length} in the inbox`, short: 'Archive', icon: Archive, run: batch('markDone', archivable) };

  const disposed = view === 'trash' || view === 'spam';
  const trashInline = fit === 'wide' || fit === 'roomy';
  const inline: BarAction[] = [...(trashInline && view !== 'trash' ? [trash] : []), ...(fit === 'wide' && view !== 'spam' ? [spam] : [])];
  const overflow: BarAction[] = [
    anyUnread ? unread : read,
    ...(fit === 'wide' || view === 'spam' ? [] : [spam]),
    ...(trashInline || view === 'trash' ? [] : [trash]),
  ];
  const icon = (action: BarAction) => <IconButton icon={action.icon} label={action.label} onClick={action.run} />;

  return (
    <div ref={ref} className="ml-batch" data-batch-bar data-fit={fit}>
      <div className="ml-bar" role="toolbar" aria-label="Selected conversations">
        <button type="button" role="checkbox" className="ml-check" aria-checked={allSelected ? true : 'mixed'}
          aria-label="Select all" title={allSelected ? 'Clear selection' : 'Select all'}
          onClick={() => (allSelected ? store.clearThreadSelection() : store.selectAllThreads())}>
          {allSelected ? <Check aria-hidden="true" /> : <Minus aria-hidden="true" />}
        </button>
        <span className="ml-batch-count" role="status" aria-label={`${count} selected`}>{count}{fit !== 'tight' && ' selected'}</span>
        <span className="ml-grow" />
        {primary && <Button size="sm" icon={trashInline ? primary.icon : undefined} title={primary.label} aria-label={primary.label} onClick={primary.run}>{primary.short}</Button>}
        {!disposed && view !== 'muted' && icon(snooze)}
        {icon(anyUnread ? read : unread)}
        <IconButton icon={Tag} label="Label" aria-haspopup="dialog" aria-expanded={labels.open} onClick={event => {
          if (!selectedThreadsAccountId) {
            emitToast({ type: 'warning', message: 'Select conversations from one account to label them.' });
            return;
          }
          labels.triggerProps.onClick(event);
        }} />
        {inline.map(action => <IconButton key={action.label} icon={action.icon} label={action.label} onClick={action.run} />)}
        <IconButton icon={Ellipsis} label="More actions" aria-haspopup="menu" {...more.triggerProps} />
        <IconButton icon={X} label="Clear selection" title="Clear selection (Esc)" onClick={() => store.clearThreadSelection()} />
      </div>

      {more.anchor && (
        <Popover anchor={more.anchor} onClose={more.close} label="More actions" align="end" menu>
          {overflow.map(action => (
            <MenuItem key={action.label} icon={action.icon} tone={action.tone} onSelect={() => { more.close(); action.run(); }}>{action.label}</MenuItem>
          ))}
        </Popover>
      )}
      {labels.anchor && (
        <FloatingHost anchor={labels.anchor} onClose={labels.close} align="end">
          <ThreadLabelMoveMenu
            nodes={selectedUserLabelNodes}
            onSyncLabels={() => { if (selectedThreadsAccountId) void store.syncLabels(selectedThreadsAccountId); }}
            onMove={(labelId) => runSelectedLabelAction('moveToLabel', labelId)}
            onApply={(labelId) => runSelectedLabelAction('applyLabel', labelId)}
            onRemove={(labelId) => runSelectedLabelAction('removeLabel', labelId)}
            onClose={labels.close}
            labelPresenceById={selectedLabelPresenceById}
          />
        </FloatingHost>
      )}
    </div>
  );
}
