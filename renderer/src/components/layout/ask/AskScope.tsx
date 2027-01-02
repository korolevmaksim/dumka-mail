import { History, Inbox, SquarePen } from 'lucide-react';
import { formatDateTime } from '../../../../../shared/dateFormat';
import type { AskScopeKind } from '../../../lib/askDumka';
import { emitToast } from '../../../lib/toastBus';
import { useAppStore } from '../../../stores/AppStore';
import { IconButton, MenuItem, MenuLabel, Popover, Segmented, usePopover } from '../../ui';
import type { AskView } from './askView';

const SCOPES: ReadonlyArray<{ value: AskScopeKind; label: string }> = [
  { value: 'thread', label: 'This conversation' },
  { value: 'mailbox', label: 'All mail' },
];
const HISTORY_LIMIT = 20;

function ChatHistory({ onPicked }: { onPicked: () => void }) {
  const store = useAppStore();
  const menu = usePopover();
  const chats = store.askHistory.slice(0, HISTORY_LIMIT);
  if (!store.settings.ai.savePromptHistory) return null;
  return <>
    <IconButton icon={History} label="Chat history" aria-haspopup="menu" {...menu.triggerProps} />
    {menu.anchor && (
      <Popover anchor={menu.anchor} onClose={menu.close} label="Chat history" align="end" width={280} menu>
        <MenuLabel>{chats.length ? 'Earlier chats' : 'No earlier chats here'}</MenuLabel>
        {chats.map(chat => (
          <MenuItem key={chat.id} checked={chat.id === store.activeAIConversation?.id} detail={formatDateTime(chat.updatedAt)}
            onSelect={() => {
              menu.close();
              store.selectAIConversation(chat).then(onPicked, error => {
                console.error('Could not open a saved chat:', error);
                emitToast({ type: 'error', message: 'Could not open this chat.' });
              });
            }}>
            {chat.title || 'Untitled chat'}
          </MenuItem>
        ))}
      </Popover>
    )}
  </>;
}

/** What the next answer may be based on: never left to be guessed. */
export function AskScope({ view, onFocusInput }: { view: AskView; onFocusInput: () => void }) {
  const store = useAppStore();
  const { access, thread, available } = view;
  const account = store.activeAccount;
  const accounts = access.accountIds.join(', ');
  const mailbox = account?.id === 'unified'
    ? access.blocked.length > 0 ? `${access.accountIds.length} of ${access.accountIds.length + access.blocked.length} accounts` : 'All accounts'
    : account?.displayName || account?.email || 'No account';
  const hasCalendar = store.calendarLists.length > 0 || store.calendarEvents.length > 0;
  const hasChat = store.activeAIMessages.length > 0 || store.aiPanelLoading;

  return (
    <div className="ask-scope" data-ask-context={thread ? 'conversation' : 'mailbox'}>
      <div className="ask-scope-row">
        {available ? (
          <Segmented label="What to ask about" value={view.scope} options={SCOPES} className="ask-scope-switch"
            onChange={next => store.setAskScope(next)} />
        ) : (
          <span className="ask-scope-all ui-meta" title={`${mailbox}: ${accounts}`}>
            <Inbox aria-hidden="true" />
            <span>{hasCalendar ? 'All mail and calendar' : 'All mail'}{account?.id === 'unified' ? ` · ${mailbox}` : ''}</span>
          </span>
        )}
        <ChatHistory onPicked={onFocusInput} />
        <IconButton icon={SquarePen} label="New chat" disabled={!hasChat}
          onClick={() => { store.startNewAIConversation(); onFocusInput(); }} />
      </div>
      {thread ? (
        <p className="ask-scope-detail ui-meta" title={`${thread.subject} · ${thread.accountId}`}>
          {thread.subject.trim() || '(no subject)'}{account?.id === 'unified' ? ` · ${thread.accountId}` : ''}
        </p>
      ) : available && (
        <p className="ask-scope-detail ui-meta" title={accounts}>{hasCalendar ? 'Mail and calendar' : 'Mail'} · {mailbox}</p>
      )}
      {access.status === 'ready' && access.blocked.length > 0 && (
        <p className="ask-scope-detail ui-meta" data-ask-blocked title={access.blocked.join(', ')}>Not included: {access.blocked.join(', ')}</p>
      )}
    </div>
  );
}
