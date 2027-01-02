import { useEffect, type RefObject } from 'react';

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';
const MODAL = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';

function tabbable(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0 && !element.closest('[inert]'));
}

/**
 * Where Tab goes from `index` in a ring of `count` stops, or null when the
 * browser's own move stays inside. `index` -1 means focus is outside the ring.
 */
export function wrappedTabIndex(index: number, count: number, backwards: boolean): number | null {
  if (count === 0) return null;
  if (index < 0) return backwards ? count - 1 : 0;
  if (backwards && index === 0) return count - 1;
  if (!backwards && index === count - 1) return 0;
  return null;
}

/**
 * Keeps Tab inside the settings window. A dialog opened over it and popovers
 * handle their own focus, so this steps aside for them. Buttons of toasts
 * shown above the window join the ring. Escape is left to the app.
 */
export function useSettingsFocus(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = root.closest<HTMLElement>(MODAL) ?? root;
    const nestedOpen = () => Array.from(document.querySelectorAll(MODAL)).some(modal => modal !== frame && !modal.contains(frame));

    if (!root.contains(document.activeElement) && !nestedOpen()) root.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (nestedOpen()) return;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (active?.closest('.ui-pop')) return;

      const inside = tabbable(root);
      const toasts = Array.from(document.querySelectorAll('.shell-toasts')).flatMap(host => tabbable(host));
      const ring = [...inside, ...toasts];
      if (ring.length === 0) return;

      const index = active ? ring.indexOf(active) : -1;
      if (index < 0 && active && root.contains(active)) {
        // Focus sits on a container: the browser moves on from there unless nothing follows.
        const position = inside.findIndex(element => active.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
        const next = event.shiftKey
          ? ring[(position < 0 ? inside.length : position) - 1] ?? ring[ring.length - 1]
          : ring[position < 0 ? inside.length : position] ?? ring[0];
        event.preventDefault();
        next.focus();
        return;
      }
      let target = wrappedTabIndex(index, ring.length, event.shiftKey);
      // Crossing between the window and the toasts needs a hand as well.
      if (target === null && index >= 0 && toasts.length > 0) {
        const step = event.shiftKey ? index - 1 : index + 1;
        if (step >= inside.length || index >= inside.length) target = step;
      }
      if (target === null) return;
      event.preventDefault();
      ring[target].focus();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const active = document.activeElement;
      if (previous?.isConnected && (!active || active === document.body || root.contains(active))) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [rootRef]);
}
