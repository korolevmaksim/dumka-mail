import { MailSyncDetails } from './MailSyncStatus';
import { ScheduledActivity } from './ScheduledActivity';
import { useAppStore } from '../../stores/AppStore';
import { describeActivity } from '../../lib/mailActivity';

export function MailActivity() {
  const store = useAppStore();
  const scope = store.activeAccount;
  const entries = store.actionLog.filter(item => scope?.id === 'unified' || scope?.email === item.accountId);
  const now = Date.now();
  return <>
    <MailSyncDetails />
    {store.handledItems.length > 0 && <>
      <h3>Archived by a sender rule</h3>
      {store.handledItems.map(item => (
        <details key={item.actionId}>
          <summary>{item.senderName || item.senderEmail} · {item.subject || '(no subject)'}</summary>
          <p>Mail from {item.senderEmail} was archived in {item.accountId} on {new Date(item.handledAt).toLocaleString()}.</p>
          <button className="harbor-choice" onClick={() => void store.bringBackHandled(item)}>Bring back to Inbox</button>
        </details>
      ))}
    </>}
    <ScheduledActivity />
    <h3>Recent activity</h3>
    {!entries.length && <p>No recent actions in this mailbox.</p>}
    {entries.slice(0, 6).map(entry => {
      const row = describeActivity(entry, now);
      return <details key={entry.id}>
        <summary>{[row.actor, row.title, row.status].filter(Boolean).join(' · ')}</summary>
        <p>{entry.accountId} · {new Date(row.date).toLocaleString()}</p>
        {entry.failureMessage && <p>{entry.failureMessage}</p>}
      </details>;
    })}
  </>;
}
