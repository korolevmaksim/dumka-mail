import { useRef, type ReactNode } from 'react';
import { Button, Dialog } from '../ui';

/** Asks before something that is hard to undo. Cancel has the focus. */
export function ConfirmDialog({ title, children, confirmLabel, danger = true, onConfirm, onClose }: {
  title: string; children: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      initialFocus={cancelRef}
      className="st-scope"
      footer={(
        <>
          <Button ref={cancelRef} onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'dangerSolid' : 'primary'} onClick={() => { onClose(); onConfirm(); }}>{confirmLabel}</Button>
        </>
      )}
    >
      <p>{children}</p>
    </Dialog>
  );
}
