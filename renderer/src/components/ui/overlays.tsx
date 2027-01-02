// Popovers, menus and dialogs shared by every screen.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Check, X, type LucideIcon } from 'lucide-react';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { cx, IconButton } from './controls';

export type PopoverAnchor = HTMLElement | { x: number; y: number };

export interface PopoverPlacement { left: number; top: number }

/** Below the anchor, flipped above when there is no room, always inside the window. */
export function placePopover(
  anchor: { left: number; right: number; top: number; bottom: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  align: 'start' | 'end' = 'start',
): PopoverPlacement {
  const gap = 6;
  const edge = 8;
  const wanted = align === 'end' ? anchor.right - size.width : anchor.left;
  const left = Math.max(edge, Math.min(wanted, viewport.width - size.width - edge));
  let top = anchor.bottom + gap;
  if (top + size.height > viewport.height - edge) {
    const above = anchor.top - gap - size.height;
    top = above >= edge ? above : Math.max(edge, viewport.height - size.height - edge);
  }
  return { left, top };
}

function isElement(anchor: PopoverAnchor): anchor is HTMLElement {
  return 'getBoundingClientRect' in anchor;
}

const ITEMS = '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)';

/**
 * A floating surface next to `anchor`. Escape and a press outside close it;
 * keys typed inside never reach the app's shortcuts. With `menu`, arrows move
 * between its items.
 */
export function Popover({ anchor, onClose, label, align = 'start', width, menu = false, className, children }: {
  anchor: PopoverAnchor; onClose: () => void; label: string; align?: 'start' | 'end';
  width?: number; menu?: boolean; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<PopoverPlacement | null>(null);
  const restore = () => { if (isElement(anchor) && anchor.isConnected) anchor.focus({ preventScroll: true }); };

  useEscapeLayer(true, () => { closeRef.current(); restore(); });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const rect = isElement(anchor) ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
      setPlace(placePopover(rect, { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight }, align));
    };
    update();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(element);
    window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [anchor, align]);

  useEffect(() => {
    const element = ref.current;
    const first = element?.querySelector<HTMLElement>('[data-autofocus], input, textarea')
      || element?.querySelector<HTMLElement>(ITEMS) || element?.querySelector<HTMLElement>('button:not(:disabled)');
    (first || element)?.focus({ preventScroll: true });
    const onDown = (event: MouseEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      if (!target || element?.contains(target)) return;
      if (isElement(anchor) && anchor.contains(target)) return;
      // A popover opened from inside this one is portalled beside it.
      if (target instanceof Element && target.closest('.ui-pop') && element
        && element.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) return;
      closeRef.current();
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [anchor]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
    if (!menu) return;
    if (event.key === 'Tab') {
      if (ref.current?.querySelector('[role="radiogroup"], [role="switch"], input, select')) return;
      event.preventDefault(); closeRef.current(); restore(); return;
    }
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>(ITEMS) || []);
    if (items.length === 0) return;
    const index = items.findIndex(item => item === document.activeElement);
    const next = event.key === 'ArrowDown' ? (index + 1) % items.length
      : event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    items[next].focus();
  };

  const surface = (
    <div ref={ref} role={menu ? 'menu' : 'dialog'} aria-label={label} tabIndex={-1}
      className={cx('ui-pop', className)} onKeyDown={onKeyDown} onClick={event => event.stopPropagation()}
      style={{ left: place?.left ?? 0, top: place?.top ?? 0, width, opacity: place ? undefined : 0 }}>
      {children}
    </div>
  );
  return typeof document === 'undefined' ? surface : createPortal(surface, document.body);
}

export function MenuItem({ icon: Icon, leading, children, detail, hint, shortcut, checked, tone, disabled, onSelect }: {
  icon?: LucideIcon; leading?: ReactNode; children: ReactNode; detail?: ReactNode; hint?: ReactNode;
  shortcut?: string | null; checked?: boolean; tone?: 'danger' | 'ai'; disabled?: boolean; onSelect: () => void;
}) {
  return (
    <button type="button" className="ui-menu-item" data-tone={tone} disabled={disabled} onClick={onSelect}
      role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked}>
      {leading ?? (Icon && <Icon aria-hidden="true" />)}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {detail && <span className="ui-meta block truncate">{detail}</span>}
      </span>
      {hint && <span className="ui-meta shrink-0">{hint}</span>}
      {checked && <Check aria-hidden="true" />}
      {shortcut && <kbd aria-hidden="true">{shortcut}</kbd>}
    </button>
  );
}

export const MenuLabel = ({ children }: { children: ReactNode }) => <div className="ui-menu-label" role="presentation">{children}</div>;
export const MenuSeparator = () => <div className="ui-menu-sep" role="separator" />;

/** Open state and anchor for a popover owned by one trigger. */
export function usePopover<T extends HTMLElement = HTMLButtonElement>() {
  const [anchor, setAnchor] = useState<T | null>(null);
  return {
    anchor,
    open: anchor !== null,
    close: () => setAnchor(null),
    triggerProps: {
      'aria-expanded': anchor !== null,
      onClick: (event: { currentTarget: T }) => {
        const target = event.currentTarget;
        setAnchor(current => (current ? null : target));
      },
    },
  };
}

export function Dialog({ title, onClose, children, footer, width, initialFocus, className }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number;
  initialFocus?: RefObject<HTMLElement | null>; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useDialogFocus(ref, initialFocus ?? closeRef, onClose);
  const surface = (
    <div className="ui-scrim" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={cx('ui-dialog', className)}
        style={width ? { width: `min(${width}px, 100%)` } : undefined} onKeyDown={event => event.stopPropagation()}>
        <header className="ui-dialog-head">
          <h2 id={titleId}>{title}</h2>
          <IconButton ref={closeRef} icon={X} label="Close" onClick={onClose} />
        </header>
        <div className="ui-dialog-body">{children}</div>
        {footer && <footer className="ui-dialog-foot">{footer}</footer>}
      </div>
    </div>
  );
  return typeof document === 'undefined' ? surface : createPortal(surface, document.body);
}
