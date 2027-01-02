import type { ContactRef, ShellState, SidePanelTab } from './shellState';

export interface PanelMemory {
  contact: ContactRef | null;
  day: string | null;
  proposal: ShellState['scheduleProposal'];
  /** The conversation these were asked for. */
  owner: string | null;
  tab?: ShellState['sideTab'];
}

export const EMPTY_MEMORY: PanelMemory = { contact: null, day: null, proposal: null, owner: null };

/**
 * What the panel keeps across its tabs. An explicit contact or proposal ends
 * when another conversation opens; closing the conversation (a search does)
 * keeps the contact.
 */
export function rememberPanel(memory: PanelMemory, shell: Pick<ShellState, 'sideTab' | 'sideContact' | 'scheduleDay' | 'scheduleProposal'>, owner: string | null): PanelMemory {
  let next = memory;
  if (memory.owner !== owner) next = owner === null ? { ...EMPTY_MEMORY, contact: memory.contact } : { ...EMPTY_MEMORY, owner };
  if (shell.sideContact && shell.sideContact !== memory.contact) next = { ...next, contact: shell.sideContact };
  if ((shell.scheduleProposal && shell.scheduleProposal !== memory.proposal) || (shell.scheduleDay && shell.scheduleDay !== memory.day)) {
    next = { ...next, day: shell.scheduleDay, proposal: shell.scheduleProposal };
  }
  if ((memory.tab ?? null) !== shell.sideTab) {
    // The panel's own tabs carry these values over, so arriving without them is a fresh request.
    next = { ...next, tab: shell.sideTab };
    if (shell.sideTab === 'contact') next.contact = shell.sideContact;
    if (shell.sideTab === 'schedule') { next.day = shell.scheduleDay; next.proposal = shell.scheduleProposal; }
  }
  return next;
}

export function panelTabs(hasContact: boolean): SidePanelTab[] {
  return hasContact ? ['ask', 'contact', 'schedule'] : ['ask', 'schedule'];
}

/** A conversation with nobody else in it still opens the panel, on the schedule. */
export function activePanelTab(askOpen: boolean, sideTab: ShellState['sideTab'], hasContact: boolean, hasThread = false): SidePanelTab | null {
  if (askOpen) return 'ask';
  if (sideTab === 'contact' && !hasContact) return hasThread ? 'schedule' : null;
  return sideTab;
}
