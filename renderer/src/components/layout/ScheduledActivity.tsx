import { useEffect, useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { formatDateTime } from '../../../../shared/dateFormat';
import type { ScheduledSendEntry } from '../../../../shared/scheduledSend';
import { useAppStore } from '../../stores/AppStore';

export function ScheduledActivity() {
  const { activeAccount, accounts } = useAppStore();
  const ids = useMemo(() => !activeAccount ? [] : activeAccount.id === 'unified'
    ? accounts.map(account => account.email) : [activeAccount.email], [activeAccount, accounts]);
  return ids.length ? <ScheduledRows key={JSON.stringify(ids)} ids={ids} /> : null;
}

function ScheduledRows({ ids }: { ids: string[] }) {
  const { cancelScheduledSend } = useAppStore();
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
    }).catch(() => {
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
  return <>
    <h3>Scheduled messages</h3>
    {error && <button type="button" className="harbor-choice" onClick={() => refresh(value => value + 1)}>
      Could not load scheduled messages. Try again
    </button>}
    {entries.map(entry => (
      <details key={entry.actionId}>
        <summary>{entry.subject.trim() || '(No subject)'} · {formatDateTime(entry.sendAt)}</summary>
        <p>From {entry.accountId} · Scheduled for {formatDateTime(entry.sendAt)}</p>
        <button type="button" className="harbor-choice" disabled={busy !== null}
          onClick={() => void cancel(entry)}>
          <CalendarClock size={16} aria-hidden="true" />
          {busy === entry.actionId ? 'Canceling…' : 'Cancel send and return to Drafts'}
        </button>
      </details>
    ))}
  </>;
}
