// Runs what a row or its context menu offers for one conversation.
import { withKey } from '../../../shared/appKeymap';
import type { ActionKind, MailActionExecutionResult, MailThread } from '../../../shared/types';
import { hintLabel, type ActionKeyHints } from './actionKeyHints';
import { requestShell } from './shellState';
import { ROW_ACTION_KIND, ROW_ACTION_LABELS, type RowAction } from './threadRowModel';
import { emitToast } from './toastBus';
import { stopWaiting, type WaitingInfo } from './waiting';

type Execute = (kind: ActionKind, threadId?: string | null, draftId?: string | null, custom?: undefined, payloadJson?: string | null) => Promise<MailActionExecutionResult>;

export interface RowActionStore {
  executeMailAction: Execute;
  unmuteThread: (threadId?: string | null) => Promise<MailActionExecutionResult>;
  clearThreadReminder: (thread: MailThread) => Promise<void>;
  dismissFollowUpRadarItem: Parameters<typeof stopWaiting>[0]['dismissFollowUpRadarItem'];
}

/** Names the account, so an id two accounts share cannot hit the other one. */
export function actOnThread(store: Pick<RowActionStore, 'executeMailAction'>, kind: ActionKind, thread: MailThread): Promise<MailActionExecutionResult> {
  return store.executeMailAction(kind, thread.id, null, undefined, JSON.stringify({ accountId: thread.accountId }));
}

export function runRowAction(store: RowActionStore, action: RowAction, thread: MailThread, waiting?: WaitingInfo | null): void {
  switch (action) {
    case 'snooze':
      requestShell({ type: 'snooze', threads: [thread] });
      return;
    case 'unmute':
      void store.unmuteThread(thread.id);
      return;
    case 'unsnooze':
      store.clearThreadReminder(thread).catch(error => {
        console.error('Could not end the snooze:', error);
        emitToast({ type: 'error', message: 'Could not move it to the inbox.' });
      });
      return;
    case 'stopWaiting':
      if (waiting) void stopWaiting(store, thread, waiting);
      return;
    case 'archive': case 'toInbox': case 'restore': case 'notSpam': case 'trash': {
      const kind = ROW_ACTION_KIND[action];
      if (kind) void actOnThread(store, kind, thread);
      return;
    }
    default: { const never: never = action; return never; }
  }
}

export function rowActionKey(action: RowAction, hints: ActionKeyHints): string | undefined {
  if (action === 'archive') return hintLabel(hints.archive);
  if (action === 'snooze') return hintLabel(hints.later);
  if (action === 'trash') return hintLabel(hints.trash);
  return undefined;
}

export function rowActionTitle(action: RowAction, hints: ActionKeyHints): string {
  return withKey(ROW_ACTION_LABELS[action], rowActionKey(action, hints));
}
