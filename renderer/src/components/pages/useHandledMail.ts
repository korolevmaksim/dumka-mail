import { useCallback, useEffect, useMemo, useState } from 'react';
import { threadHasLabel } from '../../../../shared/mailboxView';
import type { MailThread, SenderRuleHandledItem } from '../../../../shared/types';
import { agendaAccounts } from '../../lib/calendarAgenda';
import { activityKey } from '../../lib/mailActivity';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';

/**
 * Mail archived by sender rules in every account of the scope. The store's
 * own list covers a single account's inbox only.
 */
export function useHandledMail(threads: ReadonlyMap<string, MailThread>) {
  const store = useAppStore();
  const idsKey = agendaAccounts(store.activeAccount, store.accounts).join('\n');
  const ids = useMemo(() => (idsKey ? idsKey.split('\n') : []), [idsKey]);
  const [items, setItems] = useState<SenderRuleHandledItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => window.electronAPI.onSenderRulesChanged?.(reload), [reload]);
  useEffect(() => {
    let active = true;
    Promise.all(ids.map(id => window.electronAPI.listSenderRuleHandled(id))).then(lists => {
      if (!active) return;
      setItems(lists.flat().sort((a, b) => Date.parse(b.handledAt) - Date.parse(a.handledAt)));
      setFailed(false);
    }, error => {
      console.error('Could not load mail archived by rules:', error);
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [ids, revision]);

  // Back in the inbox already (a new reply, a rolled-back archive): no longer handled.
  const visible = items.filter(item => {
    const thread = threads.get(activityKey(item.accountId, item.threadId));
    return !thread || !threadHasLabel(thread, 'INBOX');
  });

  const restore = (item: SenderRuleHandledItem, batchId?: string) => {
    const single = store.activeAccount?.id !== 'unified';
    const payload = { silent: true, ...(batchId ? { batchId } : {}), ...(single ? {} : { accountId: item.accountId }) };
    return store.executeMailAction('restoreInbox', item.threadId, null, undefined, JSON.stringify(payload));
  };
  const hide = (gone: SenderRuleHandledItem[]) => {
    const keys = new Set(gone.map(item => item.actionId));
    setItems(current => current.filter(item => !keys.has(item.actionId)));
  };

  const bringBack = async (item: SenderRuleHandledItem) => {
    hide([item]);
    const result = await restore(item);
    if (result.accepted) emitToast({ type: 'success', message: `Back in the inbox: ${item.subject || '(no subject)'}` });
    else reload();
  };

  const bringBackAll = async () => {
    const batch = visible;
    const batchId = crypto.randomUUID();
    hide(batch);
    let missed = 0;
    for (const item of batch) if (!(await restore(item, batchId)).accepted) missed += 1;
    if (missed) {
      emitToast({ type: 'error', message: `Could not bring back ${missed} of ${batch.length}.` });
      reload();
    } else {
      emitToast({ type: 'success', message: `${batch.length} conversations are back in the inbox.` });
    }
  };

  const markReviewed = async () => {
    hide(visible);
    try {
      // The main process announces the change, which also clears the store's own list.
      await Promise.all(ids.map(id => window.electronAPI.markSenderRuleHandledReviewed(id)));
    } catch (error) {
      console.error('Could not mark handled mail as reviewed:', error);
      emitToast({ type: 'error', message: 'Could not clear this list.' });
      reload();
    }
  };

  return { items: visible, failed, reload, bringBack, bringBackAll, markReviewed };
}
