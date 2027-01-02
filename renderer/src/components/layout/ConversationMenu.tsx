import { useMemo, useState } from 'react';
import { BellOff, CalendarPlus, CircleCheck, Clock, FolderInput, Forward, Mail, MailOpen, MailX, OctagonAlert, Reply, Tag, Trash2, WandSparkles } from 'lucide-react';
import { buildLabelTree, flattenLabelTree, labelDefinitionsForAccount } from '../../../../shared/labels';
import { threadHasLabel } from '../../../../shared/mailboxView';
import type { ActionKind, MailMessage, MailThread } from '../../../../shared/types';
import { actionKeyHints, hintLabel } from '../../lib/actionKeyHints';
import { messagesOfThread } from '../../lib/askDumka';
import { activeReplyDock } from '../../lib/replyDockBridge';
import { actOnThread, rowActionKey, runRowAction } from '../../lib/rowActions';
import { ROW_ACTION_LABELS, canSnooze, primaryRowAction, type RowAction } from '../../lib/threadRowModel';
import { emitToast } from '../../lib/toastBus';
import { waitingInfo } from '../../lib/waiting';
import { useAppStore } from '../../stores/AppStore';
import { FloatingHost } from '../mailbox/FloatingHost';
import { ROW_ACTION_ICONS } from '../mailbox/mailboxIcons';
import { ThreadLabelMoveMenu } from '../ThreadLabelMoveMenu';
import { MenuItem, MenuSeparator, Popover } from '../ui';

interface Props {
  target: { x: number; y: number; thread: MailThread };
  move: (thread: MailThread) => void;
  close: () => void;
}

export function ConversationMenu({ target, move, close }: Props) {
  const store = useAppStore();
  const [labelling, setLabelling] = useState(false);
  const { thread } = target;
  const anchor = useMemo(() => ({ x: target.x, y: target.y }), [target]);
  const hints = useMemo(() => actionKeyHints(store.settings.shortcuts), [store.settings.shortcuts]);
  const labelNodes = useMemo(() => (labelling ? flattenLabelTree(buildLabelTree(
    labelDefinitionsForAccount(store.labelDefinitions, thread.accountId).filter(label => label.type !== 'system'))) : []),
  [labelling, store.labelDefinitions, thread.accountId]);

  const view = store.searchQuery.trim() ? 'allMail' : store.mailboxView;
  const isOpen = store.openedThread?.id === thread.id && store.openedThread.accountId === thread.accountId;
  const run = (action: () => void) => () => { close(); action(); };
  const act = (kind: ActionKind) => run(() => { void actOnThread(store, kind, thread); });
  const waiting = view === 'waiting' ? waitingInfo(thread, store.followUpRadar) : null;
  const primary = primaryRowAction(thread, view);
  const rowAction = (action: RowAction) => run(() => runRowAction(store, action, thread, waiting));

  const withLastMessage = (then: (message: MailMessage) => void) => run(() => {
    void (async () => {
      try {
        store.setWorkspaceView('mail');
        if (!isOpen) await store.openThread(thread);
        const known = isOpen ? messagesOfThread(thread, store.openedThreadMessages) : [];
        const messages = known.length > 0 ? known : messagesOfThread(thread, await window.electronAPI.listMessagesForThread(thread.accountId, thread.id));
        const last = messages[messages.length - 1];
        if (last) then(last);
        else emitToast({ type: 'info', message: 'This conversation is not available on this computer yet.' });
      } catch (error) {
        console.error('Could not load the conversation:', error);
        emitToast({ type: 'error', message: 'Could not open the conversation.' });
      }
    })();
  });

  if (labelling) {
    const label = (kind: 'moveToLabel' | 'applyLabel' | 'removeLabel') => (labelId: string) => {
      close();
      if (kind === 'removeLabel') void store.executeMailAction(kind, thread.id, null, undefined, JSON.stringify({ labelId, accountId: thread.accountId }));
      else void store.moveThreadToLabel(labelId, thread.id, kind === 'moveToLabel');
    };
    return (
      <FloatingHost anchor={anchor} onClose={close}>
        <ThreadLabelMoveMenu nodes={labelNodes} currentLabelIds={thread.labelIds} onClose={close}
          onSyncLabels={() => void store.syncLabels(thread.accountId)}
          onMove={label('moveToLabel')} onApply={label('applyLabel')} onRemove={label('removeLabel')} />
      </FloatingHost>
    );
  }

  const inTrash = threadHasLabel(thread, 'TRASH');
  const inSpam = threadHasLabel(thread, 'SPAM');
  return (
    <Popover anchor={anchor} onClose={close} label="Conversation actions" width={260} menu>
      {!isOpen && <MenuItem icon={MailOpen} onSelect={run(() => { store.setWorkspaceView('mail'); void store.openThread(thread); })}>Open</MenuItem>}
      <MenuItem icon={Reply} shortcut={hintLabel(hints.reply)}
        onSelect={withLastMessage(message => { if (!(isOpen && activeReplyDock()?.reply())) store.startReply(message); })}>Reply</MenuItem>
      <MenuItem icon={Forward} shortcut={hintLabel(hints.forward)} onSelect={withLastMessage(message => store.startForward(message))}>Forward</MenuItem>
      <MenuSeparator />
      {waiting && <MenuItem icon={CircleCheck} onSelect={rowAction('stopWaiting')}>Stop waiting</MenuItem>}
      <MenuItem icon={ROW_ACTION_ICONS[primary]} shortcut={rowActionKey(primary, hints)} onSelect={rowAction(primary)}>{ROW_ACTION_LABELS[primary]}</MenuItem>
      {canSnooze(thread) && <MenuItem icon={Clock} shortcut={hintLabel(hints.later)} onSelect={rowAction('snooze')}>Snooze…</MenuItem>}
      <MenuItem icon={Tag} onSelect={() => setLabelling(true)}>Label…</MenuItem>
      <MenuItem icon={thread.isUnread ? MailOpen : Mail} shortcut={hintLabel(hints.toggleRead)} onSelect={act(thread.isUnread ? 'markRead' : 'markUnread')}>
        {thread.isUnread ? 'Mark as read' : 'Mark as unread'}
      </MenuItem>
      {store.decisionOfThread(thread) && <MenuItem icon={FolderInput} shortcut={hintLabel(hints.moveToSection)} onSelect={run(() => move(thread))}>Move to group…</MenuItem>}
      <MenuItem icon={CalendarPlus} onSelect={run(() => store.startCalendarEventFromThread(thread))}>Create event…</MenuItem>
      <MenuSeparator />
      {view !== 'muted' && <MenuItem icon={BellOff} shortcut={hintLabel(hints.mute)} onSelect={run(() => void store.muteThread(thread.id))}>Mute</MenuItem>}
      {store.senderRuleMenuState(thread) === 'available' && (
        <MenuItem icon={WandSparkles} onSelect={run(() => store.requestSenderRule(thread))}>Always archive this sender…</MenuItem>
      )}
      {thread.signals?.hasListUnsubscribe && !inSpam && (
        <MenuItem icon={MailX} onSelect={run(() => void store.reviewUnsubscribeThread(thread))}>Unsubscribe…</MenuItem>
      )}
      {!inSpam && <MenuItem icon={OctagonAlert} shortcut={hintLabel(hints.spam)} onSelect={act('reportSpam')}>Report spam</MenuItem>}
      {!inTrash && <MenuItem icon={Trash2} tone="danger" shortcut={hintLabel(hints.trash)} onSelect={act('moveToTrash')}>Move to Trash</MenuItem>}
    </Popover>
  );
}
