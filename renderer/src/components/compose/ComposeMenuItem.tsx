import type { ReactNode } from 'react';
import { Check, type LucideIcon } from 'lucide-react';

/** A row of a composer menu. These menus also hold fields, so rows stay plain buttons in the tab order. */
export function ComposeMenuItem({ icon: Icon, children, detail, hint, shortcut, checked, onSelect, ...data }: {
  icon?: LucideIcon; children: ReactNode; detail?: ReactNode; hint?: ReactNode; shortcut?: string;
  checked?: boolean; onSelect: () => void; [attribute: `data-${string}`]: string | undefined;
}) {
  return (
    <button type="button" className="ui-menu-item" onClick={onSelect} aria-pressed={checked} {...data}>
      {Icon && <Icon aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {detail && <span className="ui-meta block">{detail}</span>}
      </span>
      {hint && <span className="ui-meta shrink-0">{hint}</span>}
      {checked && <Check aria-hidden="true" />}
      {shortcut && <kbd aria-hidden="true">{shortcut}</kbd>}
    </button>
  );
}
