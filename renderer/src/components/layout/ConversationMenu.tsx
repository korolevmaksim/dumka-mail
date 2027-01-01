import { useLayoutEffect, useRef } from 'react';
import { Archive, ArchiveRestore, Bell, BellOff, Clock, Inbox, Mail, MailOpen, OctagonAlert, Reply, Tags, Trash2 } from 'lucide-react';
import type { MailThread } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';

interface Props {
  target: { x: number; y: number; thread: MailThread };
  move: (thread: MailThread) => void;
  close: () => void;
}

export function ConversationMenu({ target, move, close }: Props) {
  const { thread } = target;
  const store = useAppStore();
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = menu.current;
    if (!node) return;
    node.style.left = Math.max(6, Math.min(target.x, window.innerWidth - node.offsetWidth - 6)) + 'px';
    node.style.top = Math.max(6, Math.min(target.y, window.innerHeight - node.offsetHeight - 6)) + 'px';
    node.querySelector('button')?.focus();
  }, [target]);
  const open = async () => {
    store.setWorkspaceView('mail');
    await store.openThread(thread);
  };
  return <div ref={menu} className="harbor-menu" role="group" aria-label="Conversation actions" onClick={close}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Tab') close();
    }}>
    <button onClick={open}><MailOpen />Open conversation</button>
    <button onClick={() => store.executeMailAction(thread.isUnread ? 'markRead' : 'markUnread', thread.id)}>
      <Mail />Mark {thread.isUnread ? 'read' : 'unread'}
    </button>
    {store.mailboxView === 'inbox' && <button onClick={() => store.executeMailAction('markDone', thread.id)}><Archive />Archive</button>}
    {store.mailboxView === 'muted'
      ? <button onClick={() => store.unmuteThread(thread.id)}><Bell />Unmute</button>
      : <button onClick={() => store.muteThread(thread.id)}><BellOff />Ignore</button>}
    {store.mailboxView === 'spam'
      ? <button onClick={() => store.executeMailAction('restoreFromSpam', thread.id)}><Inbox />Not spam</button>
      : <button onClick={() => store.executeMailAction('reportSpam', thread.id)}><OctagonAlert />Move to Spam</button>}
    {store.mailboxView === 'trash'
      ? <button onClick={() => store.executeMailAction('restoreFromTrash', thread.id)}><ArchiveRestore />Restore from Trash</button>
      : <button onClick={() => store.executeMailAction('moveToTrash', thread.id)}><Trash2 />Move to Trash</button>}
    <button onClick={() => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0);
      store.snoozeThread(thread, tomorrow);
    }}><Clock />Later · Tomorrow at 9</button>
    {store.mailboxView === 'inbox' && <button onClick={() => move(thread)}><Tags />Move to section…</button>}
    <hr />
    <button onClick={async () => {
      await open();
      store.saveDraftLocally('', thread.senderEmail, '', thread);
    }}><Reply />Reply</button>
    {store.senderRuleMenuState(thread) === 'available' &&
      <button onClick={() => store.requestSenderRule(thread)}><Archive />Always archive from this sender…</button>}
  </div>;
}
