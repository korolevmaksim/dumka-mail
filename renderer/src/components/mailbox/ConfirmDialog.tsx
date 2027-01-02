import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { Dialog } from '../ui';

/** The shared dialog with `⌘↩` to confirm. */
export function ConfirmDialog({ onConfirm, children, footer, ...rest }: {
  title: string; onClose: () => void; onConfirm: () => void; children: ReactNode; footer: ReactNode;
  width?: number; initialFocus?: RefObject<HTMLElement | null>;
}) {
  // The dialog stops key events at its edge, so they are taken inside it.
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) onConfirm();
  };
  return (
    <Dialog {...rest} footer={<div className="contents" onKeyDownCapture={onKeyDownCapture}>{footer}</div>}>
      <div className="contents" onKeyDownCapture={onKeyDownCapture}>{children}</div>
    </Dialog>
  );
}
