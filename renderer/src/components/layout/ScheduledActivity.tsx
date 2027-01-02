import { useEffect, useMemo, useState } from 'react';
import { Send, TriangleAlert } from 'lucide-react';
import { formatTime, formatWeekdayDay } from '../../../../shared/dateFormat';
import type { ScheduledSendEntry } from '../../../../shared/scheduledSend';
import { useAppStore } from '../../stores/AppStore';
import { Banner, Button } from '../ui';

export function ScheduledActivity() {
  const { activeAccount, accounts } = useAppStore();
  const ids = useMemo(() => !activeAccount ? [] : activeAccount.id === 'unified'
    ? accounts.map(account => account.email) : [activeAccount.email], [activeAccount, accounts]);
  return ids.length ? <ScheduledRows key={JSON.stringify(ids)} ids={ids} /> : null;
}

function ScheduledRows({ ids }: { ids: string[] }) {
  const { cancelScheduledSend, draftsList } = useAppStore();
  const [entries, setEntries] = useState<ScheduledSendEntry[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const reload = () => refresh(current => current + 1);
    return window.electronAPI.onActionLogChanged(reload);
  }, []);

  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void Promise.all(ids.map(async id => window.electronAPI.listScheduledSends(id))).then(lists => {
      if (!current) return;
      const now = Date.now();
      const scheduled = lists.flat().filter(entry => ids.includes(entry.accountId) && Date.parse(entry.sendAt) > now)
        .sort((a, b) => Date.parse(a.sendAt) - Date.parse(b.sendAt));
      setError(false);
      setEntries(scheduled);
      if (scheduled.length) {
        timer = setTimeout(() => {
          setEntries(rows => rows.filter(row => Date.parse(row.sendAt) > Date.now()));
          refresh(value => value + 1);
        }, Math.min(Date.parse(scheduled[0].sendAt) - now, 2_147_483_647));
      }
    }).catch(cause => {
      console.error('Could not load scheduled messages:', cause);
      if (!current) return;
      setEntries([]);
      setError(true);
    });
    return () => { current = false; clearTimeout(timer); };
  }, [ids, revision]);

  const cancel = async (entry: ScheduledSendEntry) => {
    if (busy) return;
    setBusy(entry.actionId);
    try {
      if (await cancelScheduledSend(entry)) {
        setEntries(rows => rows.filter(row => row.actionId !== entry.actionId));
      }
    } finally {
      setBusy(null);
      refresh(value => value + 1);
    }
  };

  if (!entries.length && !error) return null;
  return (
    <section className="act-section">
      <h2 className="ui-label act-heading">Scheduled to send</h2>
      {error && (
        <Banner tone="warning" icon={TriangleAlert} actions={<Button size="sm" onClick={() => refresh(value => value + 1)}>Try again</Button>}>
          Could not load scheduled messages.
        </Banner>
      )}
      {entries.length > 0 && (
        <div className="ui-card">
          {entries.map(entry => {
            const to = draftsList.find(draft => draft.id === entry.draftId)?.to ?? [];
            const recipients = to.length ? `To ${to[0].name || to[0].email}${to.length > 1 ? ` and ${to.length - 1} more` : ''}` : '';
            const when = `${formatWeekdayDay(entry.sendAt)}, ${formatTime(entry.sendAt)}`;
            return (
              <div key={entry.actionId} className="ui-row act-row">
                <span className="act-icon"><Send aria-hidden="true" /></span>
                <div className="act-text">
                  <b>{entry.subject.trim() || '(no subject)'}</b>
                  <small>{[recipients, when, ids.length > 1 ? `from ${entry.accountId}` : ''].filter(Boolean).join(' · ')}</small>
                </div>
                <Button size="sm" disabled={busy !== null} title="Cancel send and return to Drafts" onClick={() => void cancel(entry)}>
                  {busy === entry.actionId ? 'Canceling…' : 'Cancel send'}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
