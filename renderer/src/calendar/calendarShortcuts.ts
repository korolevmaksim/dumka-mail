// Whether a key press belongs to the calendar's shortcuts. Pure over a minimal
// element shape, so it is tested without a DOM (tests/calendarShell.test.ts).
import type { CalendarWorkspaceView } from '../../../shared/types';
import { physicalKeyChar } from '../../../shared/keyboard';

export const CALENDAR_VIEW_OPTIONS: Array<{ id: CalendarWorkspaceView; label: string; shortcut: string; letter?: string; overflow?: boolean }> = [
  { id: 'day', label: 'Day', shortcut: '1', letter: 'd' },
  { id: 'week', label: 'Week', shortcut: '2', letter: 'w' },
  { id: 'month', label: 'Month', shortcut: '3', letter: 'm' },
  { id: 'agenda', label: 'Agenda', shortcut: '4', letter: 'a' },
  { id: 'quarter', label: 'Quarter', shortcut: '5', overflow: true },
  { id: 'year', label: 'Year', shortcut: '6', overflow: true },
];

/** Surfaces beside or over the calendar that own every key pressed in them, Escape included. */
export const FOREIGN_SURFACES = '[data-side-panel-root], [data-ask-dumka-panel], .ui-pop, .ui-scrim, .dm-compose, [data-reply-dock], [role="dialog"], [role="menu"]';
const EDITOR = '[data-calendar-editor]';
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);

export interface ShortcutTarget {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

export interface ShortcutPress {
  key: string;
  defaultPrevented?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  isComposing?: boolean;
}

function isTyping(target: ShortcutTarget): boolean {
  const tag = target.tagName?.toUpperCase();
  if (target.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return tag === 'INPUT' && !NON_TEXT_INPUTS.has((target.type || 'text').toLowerCase());
}

/**
 * `targets`: where the key was pressed and what has focus. `overlayOpen`: a
 * modal dialog or a popover is open somewhere in the window.
 */
export function calendarOwnsKey(press: ShortcutPress, targets: ReadonlyArray<ShortcutTarget | null | undefined>, overlayOpen = false): boolean {
  if (press.defaultPrevented || press.metaKey || press.ctrlKey || press.isComposing || overlayOpen) return false;
  for (const target of targets) {
    if (!target) continue;
    if (target.closest?.(FOREIGN_SURFACES)) return false;
    // Escape still leaves the calendar's own search field and editor.
    if (press.key !== 'Escape' && (isTyping(target) || target.closest?.(EDITOR))) return false;
  }
  return true;
}

export type CalendarCommand =
  | { type: 'search' | 'today' | 'create' | 'previous' | 'next' | 'escape' }
  | { type: 'view'; view: CalendarWorkspaceView }
  | { type: 'shift' | 'resize'; minutes: number };

export function calendarCommandForKey(press: { key: string; code?: string; altKey?: boolean; shiftKey?: boolean }, hasSelection: boolean): CalendarCommand | null {
  if (press.key === 'Escape') return { type: 'escape' };
  if (press.altKey) {
    if (!hasSelection) return null;
    switch (press.key) {
      case 'ArrowLeft': return { type: 'shift', minutes: -15 };
      case 'ArrowRight': return { type: 'shift', minutes: 15 };
      case 'ArrowUp': return { type: 'resize', minutes: -15 };
      case 'ArrowDown': return { type: 'resize', minutes: 15 };
      default: return null;
    }
  }
  if (press.key === 'ArrowLeft') return { type: 'previous' };
  if (press.key === 'ArrowRight') return { type: 'next' };
  if (press.key === '/') return { type: 'search' };
  const key = physicalKeyChar(press.key, press.code || '').toLowerCase();
  if (key === 't') return { type: 'today' };
  if (key === 'n' || key === 'c') return { type: 'create' };
  const option = CALENDAR_VIEW_OPTIONS.find(item => item.shortcut === press.key || (!press.shiftKey && item.letter === key));
  return option ? { type: 'view', view: option.id } : null;
}
