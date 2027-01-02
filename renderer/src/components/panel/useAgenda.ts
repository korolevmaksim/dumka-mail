import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { agendaAccounts, visibleAgendaEvents } from '../../lib/calendarAgenda';
import { useAppStore } from '../../stores/AppStore';

const FRESH_MS = 5 * 60 * 1000;
const loadedAt = new Map<string, number>();

export interface AgendaRange { key: string; startAt: string; endAt: string }

export type AgendaStatus = 'loading' | 'ready' | 'failed' | 'disconnected';

const NONE: readonly string[] = [];

/** The visible events of the active scope, loading `range` when it was not loaded lately. */
export function useAgenda(range: AgendaRange | null) {
  const store = useAppStore();
  const { activeAccount, accounts, calendarEvents, calendarLists, syncCalendarAgenda } = store;
  const hidden = store.settings.calendar.hiddenCalendarIds;
  const idsKey = agendaAccounts(activeAccount, accounts).join('\n');
  const ids = useMemo(() => (idsKey ? idsKey.split('\n') : []), [idsKey]);
  const primary = activeAccount && activeAccount.id !== 'unified' ? activeAccount.email : accounts[0]?.email || '';
  const events = useMemo(() => visibleAgendaEvents(calendarEvents, calendarLists, hidden, ids), [calendarEvents, calendarLists, hidden, ids]);

  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; status: AgendaStatus; loaded: readonly string[] } | null>(null);
  const listsRef = useRef(calendarLists);
  listsRef.current = calendarLists;
  const key = range ? `${idsKey}|${range.key}` : '';
  const startAt = range?.startAt;
  const endAt = range?.endAt;
  const cacheKey = (id: string) => `${id}|${startAt}|${endAt}`;

  useEffect(() => {
    if (!startAt || !endAt || ids.length === 0) return;
    let active = true;
    // A successful read always leaves calendars behind; without them the cache was cleared.
    const fresh = (id: string) => Date.now() - (loadedAt.get(cacheKey(id)) ?? 0) < FRESH_MS
      && listsRef.current.some(calendar => calendar.accountId === id);
    if (ids.every(fresh)) { setState({ key, status: 'ready', loaded: ids }); return; }
    setState({ key, status: 'loading', loaded: NONE });
    void (async () => {
      const statuses = await Promise.allSettled(ids.map(id => window.electronAPI.getGoogleIntegrationStatus(id)));
      const connected = ids.filter((_, index) => {
        const result = statuses[index];
        return result.status === 'fulfilled' && result.value.calendarEnabled;
      });
      // Syncing another account replaces the shared integration status, so the primary one goes last.
      const order = [...connected.filter(id => id !== primary), ...connected.filter(id => id === primary)];
      let failed = statuses.some(result => result.status === 'rejected');
      const loaded: string[] = [];
      for (const id of order) {
        if (fresh(id)) { loaded.push(id); continue; }
        try {
          await syncCalendarAgenda(id, { startAt, endAt });
          loadedAt.set(cacheKey(id), Date.now());
          loaded.push(id);
        } catch (error) {
          failed = true;
          console.warn('Could not load the calendar for the side panel:', error);
        }
      }
      if (active) setState({ key, status: failed ? 'failed' : connected.length ? 'ready' : 'disconnected', loaded });
    })();
    return () => { active = false; };
  }, [ids, key, startAt, endAt, primary, syncCalendarAgenda, attempt]);

  const retry = useCallback(() => {
    for (const id of ids) loadedAt.delete(cacheKey(id));
    setAttempt(value => value + 1);
  }, [ids, startAt, endAt]);

  const status: AgendaStatus = !range ? 'ready' : state?.key === key ? state.status : 'loading';
  /** Accounts whose events in this range were read from the calendar just now. */
  const loaded = range && state?.key === key ? state.loaded : NONE;
  return { events, status, loaded, accounts: ids, retry, primary };
}
