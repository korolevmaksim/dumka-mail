import './composePopovers.css';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

// Keep menus in the editor's focus order and theme, above its scroll clips.
export function ComposePopover({ children, onClose, suggestions = false, align = 'start', bare = false }: {
  children: ReactNode;
  onClose: () => void;
  suggestions?: boolean;
  align?: 'start' | 'end';
  /** The content draws its own surface. */
  bare?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const trigger = panel?.previousElementSibling;
    if (!panel || !(trigger instanceof HTMLElement)) return;
    panel.showPopover();

    const place = () => {
      const rect = trigger.getBoundingClientRect();
      const gutter = 10;
      const above = rect.top - gutter - 5;
      const below = window.innerHeight - rect.bottom - gutter - 5;
      const useAbove = suggestions ? below < 160 && above > below : above >= 250 || above >= below;
      panel.style.maxHeight = `${Math.max(80, useAbove ? above : below)}px`;
      const left = suggestions || align === 'start' ? rect.left : rect.right - panel.offsetWidth;
      const top = useAbove ? rect.top - panel.offsetHeight - 5 : rect.bottom + 5;
      panel.style.left = `${Math.max(gutter, Math.min(left, window.innerWidth - panel.offsetWidth - gutter))}px`;
      panel.style.top = `${Math.max(gutter, top)}px`;
    };
    const closeOutside = (event: Event) => {
      if (!(event.target instanceof Node) || panel.contains(event.target) || trigger.contains(event.target)) return;
      closeRef.current();
    };
    place();
    if (!suggestions) {
      const focus = panel.querySelector<HTMLElement>('input[type="url"], input[role="combobox"], input[aria-label="Reminder time"]')
        ?? panel.querySelector<HTMLElement>('button:not(:disabled)');
      focus?.focus({ preventScroll: true });
    }
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    observer.observe(trigger);
    const composer = trigger.closest('.dm-compose');
    if (composer) observer.observe(composer);
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      observer.disconnect();
      const hadFocus = panel.contains(document.activeElement);
      if (panel.matches(':popover-open')) panel.hidePopover();
      if (hadFocus && !suggestions && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [align, suggestions]);

  return (
    <div ref={panelRef} popover="manual" data-bare={bare || undefined}
      className={suggestions ? 'ui-pop compose-popover compose-suggestions' : bare ? 'compose-popover' : 'ui-pop compose-popover'}
      onKeyDown={event => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.stopPropagation();
        if (suggestions || bare || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
        if (event.target instanceof HTMLInputElement) return;
        const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.ui-menu-item'));
        const index = rows.findIndex(row => row === document.activeElement);
        if (rows.length === 0) return;
        event.preventDefault();
        rows[(index + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus();
      }}>
      {children}
    </div>
  );
}
