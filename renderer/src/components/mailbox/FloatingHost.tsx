import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { placePopover, type PopoverAnchor, type PopoverPlacement } from '../ui';
import './mailbox.css';

/** Places a menu that brings its own surface next to `anchor`, outside the clipped list column. */
export function FloatingHost({ anchor, onClose, align = 'start', children }: {
  anchor: PopoverAnchor; onClose: () => void; align?: 'start' | 'end'; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<PopoverPlacement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const rect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
    // Room for the menu at its tallest, so filtering its rows does not move it.
    setPlace(placePopover(rect, { width: element.offsetWidth, height: Math.max(element.offsetHeight, 200) },
      { width: window.innerWidth, height: window.innerHeight }, align));
  }, [anchor, align]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      if (!target || ref.current?.contains(target)) return;
      if (anchor instanceof HTMLElement && anchor.contains(target)) return;
      closeRef.current();
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [anchor]);

  return createPortal(
    <div ref={ref} className="ml-label-host" style={{ left: place?.left ?? 0, top: place?.top ?? 0 }}
      onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
      {children}
    </div>,
    document.body,
  );
}
