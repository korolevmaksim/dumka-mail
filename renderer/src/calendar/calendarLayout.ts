// How the calendar arranges itself in the width it is given. The width is the
// workspace's own, so a docked side panel counts as much as a small window.

export type CalendarNavPlacement = 'shell' | 'popover';

/** The app sidebar holds the navigation unless it is collapsed to icons or absent. */
export function calendarNavPlacement(hasSlot: boolean, compactSidebar: boolean): CalendarNavPlacement {
  return hasSlot && !compactSidebar ? 'shell' : 'popover';
}

export interface CalendarHeaderLayout {
  compactTitle: boolean;
  /** The search field waits behind a button. */
  collapsedSearch: boolean;
  /** All views move into one menu. */
  collapsedViews: boolean;
  showSecondaryTime: boolean;
}

/**
 * Widths are measured in pixels at text scale 1; larger text needs more room
 * for the same controls, though not in full proportion (icons stay fixed).
 */
export function calendarHeaderLayout(width: number, fontScale = 1, extraControls = 0): CalendarHeaderLayout {
  if (width <= 0) return { compactTitle: false, collapsedSearch: false, collapsedViews: false, showSecondaryTime: true };
  const scale = Math.min(1.2, Math.max(0.85, fontScale || 1));
  const room = (width - extraControls * 40) / (1 + (scale - 1) * 0.7);
  return {
    compactTitle: room < 1000,
    collapsedSearch: room < 900,
    collapsedViews: room < 640,
    showSecondaryTime: room >= 1180,
  };
}

/** Below this width the event panel lies over the view instead of squeezing it. */
export const INSPECTOR_OVERLAY_WIDTH = 760;

export function calendarInspectorOverlays(width: number): boolean {
  return width > 0 && width < INSPECTOR_OVERLAY_WIDTH;
}
