// Window-level UI state shared by the sidebar, the reader and the side panel,
// without threading props through the store.
import { useSyncExternalStore } from 'react';
import type { MailThread } from '../../../shared/types';

/** A full page shown in place of the mailbox. */
export type ShellPage = 'activity' | 'people';
export type SidePanelTab = 'ask' | 'contact' | 'schedule';

export interface ContactRef { email: string; name?: string; accountId?: string }

export interface ShellState {
  page: ShellPage | null;
  /** Contact selected on the People page. */
  pageContact: ContactRef | null;
  /** Non-AI tab of the side panel. The Ask tab follows `store.aiPanelOpen`. */
  sideTab: Exclude<SidePanelTab, 'ask'> | null;
  /** Contact shown in the side panel; null means the open conversation's counterpart. */
  sideContact: ContactRef | null;
  /** Day (ISO) the Schedule tab shows; null lets the panel choose. */
  scheduleDay: string | null;
  /** A time proposed in the open conversation, drawn on the Schedule tab. */
  scheduleProposal: {
    startAt: string; endAt: string; title?: string;
    /** The account whose calendar decides whether the time is free. */
    accountId?: string;
  } | null;
  /** Something other than the reader (a file preview) occupies the reading area. */
  readingOverlay: boolean;
  /** Element in the reading area that receives that content. */
  readingSlot: HTMLElement | null;
  /** Element in the sidebar that receives the calendar's own navigation. */
  calendarNavSlot: HTMLElement | null;
  /** Element in the sidebar that receives the calendar's primary action. */
  calendarActionSlot: HTMLElement | null;
}

const INITIAL: ShellState = {
  page: null, pageContact: null, sideTab: null, sideContact: null, scheduleDay: null,
  scheduleProposal: null, readingOverlay: false, readingSlot: null, calendarNavSlot: null, calendarActionSlot: null,
};

let state = INITIAL;
const listeners = new Set<() => void>();

export function getShellState(): ShellState { return state; }

export function setShellState(patch: Partial<ShellState>): void {
  const keys = Object.keys(patch) as Array<keyof ShellState>;
  if (keys.every(key => state[key] === patch[key])) return;
  state = { ...state, ...patch };
  listeners.forEach(listener => listener());
}

export function resetShellState(): void { setShellState(INITIAL); }

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useShellState<T>(select: (current: ShellState) => T): T {
  const read = () => select(state);
  return useSyncExternalStore(subscribe, read, read);
}

export const openShellPage = (page: ShellPage | null, contact: ContactRef | null = null) => setShellState({ page, pageContact: contact });
export const showContact = (contact: ContactRef | null = null) => setShellState({ sideTab: 'contact', sideContact: contact });
export const showSchedule = (day: string | null = null, proposal: ShellState['scheduleProposal'] = null) =>
  setShellState({ sideTab: 'schedule', scheduleDay: day, scheduleProposal: proposal });
export const closeSideTab = () => setShellState({ sideTab: null, sideContact: null, scheduleDay: null, scheduleProposal: null });

// --- Requests handled by the app shell -------------------------------------------

export type ShellRequest =
  | { type: 'snooze'; threads: MailThread[] }
  | { type: 'move'; thread: MailThread }
  | { type: 'commands' }
  | { type: 'shortcuts' }
  | { type: 'search' }
  | { type: 'accounts' }
  | { type: 'ask'; scope?: 'thread' | 'mailbox'; text?: string }
  | { type: 'summarize' }
  | { type: 'closeReadingOverlay' };

const handlers = new Set<(request: ShellRequest) => boolean | void>();

/** A handler returns true when it took the request. */
export function onShellRequest(handler: (request: ShellRequest) => boolean | void): () => void {
  handlers.add(handler);
  return () => { handlers.delete(handler); };
}

export function requestShell(request: ShellRequest): boolean {
  for (const handler of Array.from(handlers).reverse()) if (handler(request) === true) return true;
  return false;
}
