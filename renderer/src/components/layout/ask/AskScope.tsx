import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AskAccess } from '../../../lib/askDumka';
import { useAppStore } from '../../../stores/AppStore';

/** What the next answer may be based on: never left to be guessed. */
export function AskScope({ access, onBack, children }: {
  access: AskAccess;
  /** Set after a source was opened from a mailbox answer. */
  onBack: (() => void) | null;
  children: ReactNode;
}) {
  const { openedThread, activeAccount } = useAppStore();
  const accounts = access.accountIds.join(', ');
  return (
    <div className="ask-scope" data-ask-context={openedThread ? 'conversation' : 'mailbox'}>
      {onBack && <button type="button" className="ask-link" onClick={onBack}><ArrowLeft aria-hidden="true" />Back to the mailbox answer</button>}
      <small title={accounts}>{openedThread ? 'Conversation' : 'Mailbox'} · {accounts || 'No account shared with the model'}</small>
      <strong title={openedThread?.subject}>
        {openedThread
          ? openedThread.subject.trim() || '(no subject)'
          : activeAccount?.id === 'unified'
            ? access.blocked.length > 0 ? `${access.accountIds.length} of ${access.accountIds.length + access.blocked.length} accounts` : 'All accounts'
            : activeAccount?.displayName || activeAccount?.email || 'No account'}
      </strong>
      {!openedThread && <small>Searches the mail stored on this Mac.</small>}
      {access.status === 'ready' && access.blocked.length > 0 && (
        <small data-ask-blocked>Not included: {access.blocked.join(', ')}</small>
      )}
      {children}
    </div>
  );
}
