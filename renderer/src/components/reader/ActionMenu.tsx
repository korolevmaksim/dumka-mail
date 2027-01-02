// Menu button (WAI-ARIA menu button pattern): Enter / Space / ↓ open it on
// the first item, ↑ on the last; ↑ ↓ Home End move; Enter / Space run the
// item; Esc and Tab close it and focus returns to the trigger. Keys pressed
// inside the menu never reach the app's single-key shortcuts.
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { MenuSeparator, placePopover, type PopoverPlacement } from '../ui';

export interface ActionMenuItem {
  id: string;
  label: string;
  /** Key hint shown at the right edge, e.g. `A` or `⌘P`. */
  shortcut?: string;
  icon?: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'danger' | 'ai';
  /** Second line under the label. */
  detail?: string;
  /** Draws a divider above this item. */
  separatorBefore?: boolean;
}

interface ActionMenuProps {
  /** Accessible name of the trigger. */
  label: string;
  items: ActionMenuItem[];
  /** Trigger content (icon + visible label). */
  children: ReactNode;
  triggerClassName: string;
  triggerTitle?: string;
  /** `data-*` hook for the harness. */
  testId?: string;
  align?: 'left' | 'right';
}

export function ActionMenu({ label, items, children, triggerClassName, triggerTitle, testId, align = 'right' }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [place, setPlace] = useState<PopoverPlacement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const triggerId = useId();
  const menuId = useId();

  const enabledIndexes = items.map((item, index) => (item.disabled ? -1 : index)).filter(index => index >= 0);

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  // Esc closes the menu and nothing behind it (the reader stays open).
  useEscapeLayer(open, () => close(true));

  const openAt = (position: 'first' | 'last') => {
    if (enabledIndexes.length === 0) return;
    setActiveIndex(position === 'first' ? enabledIndexes[0] : enabledIndexes[enabledIndexes.length - 1]);
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const update = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      setPlace(placePopover(trigger.getBoundingClientRect(), { width: menu.offsetWidth, height: menu.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight }, align === 'right' ? 'end' : 'start'));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [align, open, items.length]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.focus({ preventScroll: true });
    itemRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (menuRef.current?.contains(target) || triggerRef.current?.contains(target))) return;
      close(false);
    };
    const onBlur = () => { if (document.activeElement instanceof HTMLIFrameElement) close(false); };
    document.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [close, open]);

  const move = (direction: 1 | -1) => {
    if (enabledIndexes.length === 0) return;
    const position = enabledIndexes.indexOf(activeIndex);
    const next = (position + direction + enabledIndexes.length) % enabledIndexes.length;
    setActiveIndex(enabledIndexes[next]);
  };

  const runItem = (item: ActionMenuItem) => {
    if (item.disabled) return;
    close(true);
    item.onSelect();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keep the app's single-key shortcuts (E, R, Esc closing the thread…) out of the menu.
    if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'Home':
        event.preventDefault();
        if (enabledIndexes.length) setActiveIndex(enabledIndexes[0]);
        break;
      case 'End':
        event.preventDefault();
        if (enabledIndexes.length) setActiveIndex(enabledIndexes[enabledIndexes.length - 1]);
        break;
      case 'Escape':
        event.preventDefault();
        close(true);
        break;
      case 'Tab':
        event.preventDefault();
        close(true);
        break;
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const item = items[activeIndex];
        if (item) runItem(item);
        break;
      }
      default:
        break;
    }
  };

  return (
    <div className="relative flex flex-none">
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={triggerTitle ?? label}
        data-reader-action={testId}
        onClick={(event) => {
          event.stopPropagation();
          if (open) close(false);
          else openAt('first');
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            openAt('first');
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            openAt('last');
          } else if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            close(true);
          }
        }}
        className={triggerClassName}
      >
        {children}
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          data-reader-menu={testId}
          onKeyDown={onMenuKeyDown}
          onClick={(event) => event.stopPropagation()}
          className="ui-pop reader-menu"
          style={{ left: place?.left ?? 0, top: place?.top ?? 0, opacity: place ? undefined : 0 }}
        >
          {items.map((item, index) => {
            const Icon = item.icon;
            return (
              <Fragment key={item.id}>
                {item.separatorBefore && index > 0 && <MenuSeparator />}
                <button
                  ref={element => { itemRefs.current[index] = element; }}
                  type="button"
                  role="menuitem"
                  tabIndex={index === activeIndex ? 0 : -1}
                  aria-disabled={item.disabled || undefined}
                  aria-keyshortcuts={item.shortcut && item.shortcut.length === 1 ? item.shortcut : undefined}
                  data-menu-item={item.id}
                  data-tone={item.tone}
                  onMouseEnter={() => { if (!item.disabled) setActiveIndex(index); }}
                  onClick={() => runItem(item)}
                  className="ui-menu-item"
                >
                  {Icon && <Icon aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.label}</span>
                    {item.detail && <span className="ui-meta block truncate">{item.detail}</span>}
                  </span>
                  {item.shortcut && <kbd aria-hidden="true">{item.shortcut}</kbd>}
                </button>
              </Fragment>
            );
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}
