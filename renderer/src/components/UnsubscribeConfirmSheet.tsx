import { useCallback, useRef, useState } from 'react';
import {
  describeUnsubscribeMethod,
  showsUnsubscribeAccounts,
  unsubscribeSheetTitle,
  unsubscribeTargetKey,
  type UnsubscribeConfirmOptions,
  type UnsubscribeTarget,
} from '../../../shared/unsubscribeConfirm';
import { ConfirmDialog } from './mailbox/ConfirmDialog';
import { Avatar, Button } from './ui';
import './mailbox/mailbox.css';

interface UnsubscribeConfirmSheetProps {
  targets: UnsubscribeTarget[];
  busy?: boolean;
  /** The view mixes accounts, so each sender names the account that receives its mail. */
  showAccounts?: boolean;
  onConfirm: (options: UnsubscribeConfirmOptions) => void;
  onCancel: () => void;
}

/**
 * Confirmation for unsubscribing from one or several senders. With several,
 * each can be left out. `⌘↩` or the button confirms, `Esc` cancels.
 */
export function UnsubscribeConfirmSheet({ targets, busy = false, showAccounts = false, onConfirm, onCancel }: UnsubscribeConfirmSheetProps) {
  // Focus starts on Cancel: unsubscribing cannot be undone, so a stray Enter must not do it.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [archive, setArchive] = useState(true);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  const several = targets.length > 1;
  const withAccount = showsUnsubscribeAccounts(targets, showAccounts);
  const chosen = targets.filter(target => !skipped.has(unsubscribeTargetKey(target)));

  const cancel = useCallback(() => { if (!busy) onCancel(); }, [busy, onCancel]);
  const confirm = () => {
    if (busy || chosen.length === 0) return;
    onConfirm(several ? { archive, targets: chosen } : { archive });
  };
  const toggle = (key: string) => setSkipped(current => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  return (
    <ConfirmDialog title={several ? 'Unsubscribe' : unsubscribeSheetTitle(targets)} onClose={cancel} onConfirm={confirm} initialFocus={cancelRef}
      footer={<>
        <span className="ml-foot-note">This can’t be undone from Dumka.</span>
        <Button ref={cancelRef} onClick={cancel} disabled={busy}>Cancel</Button>
        <Button variant="primary" onClick={confirm} disabled={busy || chosen.length === 0} aria-keyshortcuts="Meta+Enter" title="Unsubscribe (⌘↩)">
          {busy ? 'Unsubscribing…' : several ? `Unsubscribe (${chosen.length})` : 'Unsubscribe'}
        </Button>
      </>}>
      <p className="ml-dialog-text">{several ? 'Dumka sends an unsubscribe request to each sender you choose.' : 'Dumka sends an unsubscribe request to this sender.'}</p>
      <ul className="ui-card ml-unsub" aria-label="Senders">
        {targets.map(target => {
          const key = unsubscribeTargetKey(target);
          const name = target.senderName || target.senderEmail;
          const method = describeUnsubscribeMethod(target.method);
          return (
            <li key={key}>
              <label className="ml-opt" data-choice={several || undefined}>
                {several && <input type="checkbox" checked={!skipped.has(key)} disabled={busy} onChange={() => toggle(key)} aria-label={withAccount ? `Unsubscribe ${target.accountId} from ${name}` : `Unsubscribe from ${name}`} />}
                <Avatar name={name} seed={target.senderEmail} automated />
                <span className="ml-grow">
                  <strong>{name}</strong>
                  <small title={`${target.senderEmail} · ${method}`}>{method}{name !== target.senderEmail ? ` · ${target.senderEmail}` : ''}</small>
                  {withAccount && <small data-unsubscribe-account title={target.accountId}>To {target.accountId}</small>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <label className="ml-opt">
        <input type="checkbox" checked={archive} disabled={busy} onChange={event => setArchive(event.target.checked)} />
        Also archive their routine mail
      </label>
    </ConfirmDialog>
  );
}
