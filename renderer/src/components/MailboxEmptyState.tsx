import { ListFilter, LoaderCircle, SearchX, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { MailboxEmptyCopy } from '../../../shared/mailboxEmptyCopy';
import { Button, EmptyState } from './ui';
import './mailbox/mailbox.css';

export function MailboxEmptyState({ icon, copy, onClearSearch, onRetryLoad, onClearFilter }: {
  icon: LucideIcon;
  copy: MailboxEmptyCopy;
  onClearSearch: () => void;
  onRetryLoad?: () => void;
  onClearFilter?: () => void;
}) {
  const view = (): { icon: LucideIcon; action?: { label: string; run: () => void } } => {
    switch (copy.action) {
      case 'clearSearch': return { icon: SearchX, action: { label: 'Clear search', run: onClearSearch } };
      case 'retryLoad': return { icon: TriangleAlert, action: onRetryLoad && { label: 'Try again', run: onRetryLoad } };
      case 'clearFilter': return { icon: ListFilter, action: onClearFilter && { label: 'Clear filter', run: onClearFilter } };
      case 'none': return { icon: copy.busy ? LoaderCircle : icon };
      default: { const never: never = copy.action; return never; }
    }
  };
  const shown = view();
  return (
    <div role="status" aria-live="polite" className="ml-empty">
      <EmptyState icon={shown.icon} title={copy.title} className={copy.busy ? 'ml-spin' : undefined}
        actions={shown.action && <Button onClick={shown.action.run}>{shown.action.label}</Button>}>
        {copy.body}
      </EmptyState>
    </div>
  );
}
