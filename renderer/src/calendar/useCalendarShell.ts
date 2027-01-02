import { useLayoutEffect, useState } from 'react';
import { useShellState } from '../lib/shellState';
import { calendarNavPlacement, type CalendarNavPlacement } from './calendarLayout';

function isCompact(slot: HTMLElement | null): boolean {
  return slot?.closest('[data-compact]')?.getAttribute('data-compact') === 'true';
}

/** Where the app shell wants the calendar's navigation and primary action. */
export function useCalendarShell(): { navSlot: HTMLElement | null; actionSlot: HTMLElement | null; placement: CalendarNavPlacement } {
  const navSlot = useShellState(state => state.calendarNavSlot);
  const actionSlot = useShellState(state => state.calendarActionSlot);
  const [compact, setCompact] = useState(() => isCompact(navSlot));

  useLayoutEffect(() => {
    setCompact(isCompact(navSlot));
    const host = navSlot?.closest('[data-compact]');
    if (!host || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => setCompact(isCompact(navSlot)));
    observer.observe(host, { attributes: true, attributeFilter: ['data-compact'] });
    return () => observer.disconnect();
  }, [navSlot]);

  return { navSlot, actionSlot, placement: calendarNavPlacement(Boolean(navSlot), compact) };
}
