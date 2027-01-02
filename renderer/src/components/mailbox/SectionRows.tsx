import type { MouseEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { INBOX_GROUP_HINTS, type InboxGroup } from '../../../../shared/inboxGroups';
import { conversationsLabel } from '../../../../shared/inboxSections';
import type { Decision } from '../../../../shared/types';
import { Button } from '../ui';
import './mailbox.css';

export interface SectionAction {
  id: string;
  label: string;
  title?: string;
  shortcut?: string;
  onRun: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** Stands in for the label in a narrow list. */
  icon?: LucideIcon;
  /** The confirming step of a review. */
  primary?: boolean;
}

/** After a pointer click the keyboard goes back to the list. */
function release(event: MouseEvent<HTMLElement>) {
  if (event.detail > 0) event.currentTarget.blur();
}

export function SectionHeaderRow({ decision, group, label, count, height, expanded, summary, isFocused, actions = [], onToggle }: {
  decision: Decision;
  group: InboxGroup;
  label: string;
  count: number;
  height: number;
  expanded: boolean;
  /** Senders named while the group is collapsed. */
  summary?: string;
  isFocused?: boolean;
  actions?: readonly SectionAction[];
  onToggle: () => void;
}) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const crowded = actions.length > 1;
  return (
    <div role="listitem" className="ml-group" style={{ height }} data-group={group} data-section-header={decision}
      data-group-row={expanded ? undefined : decision} data-focused={isFocused ? 'true' : undefined}>
      <button type="button" className="ml-group-toggle" aria-expanded={expanded} title={INBOX_GROUP_HINTS[group]}
        data-group-expand={expanded ? undefined : decision}
        aria-label={`${label}, ${conversationsLabel(count)}${!expanded && summary ? `: ${summary}` : ''}`}
        onClick={event => { release(event); onToggle(); }}>
        <Chevron aria-hidden="true" />
        <span className="ml-group-name">{label}</span>
        <em>{count}</em>
        {!expanded && summary && actions.length === 0 && <span className="ml-group-sum">{summary}</span>}
      </button>
      {actions.length > 0 && (
        <div className="ml-group-actions" data-crowded={crowded || undefined}>
          {actions.map(action => {
            const caption = action.busy ? 'Preparing…' : action.label;
            const props = {
              'data-group-action': action.id,
              'aria-label': caption,
              title: action.title,
              'aria-keyshortcuts': action.shortcut,
              disabled: action.busy || action.disabled,
              onClick: (event: MouseEvent<HTMLButtonElement>) => { release(event); action.onRun(); },
            };
            const Icon = crowded ? action.icon : undefined;
            const text = Icon ? <><Icon aria-hidden="true" /><span>{caption}</span></> : caption;
            return action.primary
              ? <Button key={action.id} variant="primary" size="sm" {...props}>{text}</Button>
              : <button key={action.id} type="button" className="ui-link" {...props}>{text}</button>;
          })}
        </div>
      )}
    </div>
  );
}

export function ShowMoreRow({ label, hidden, height, onToggle }: { label: string; hidden: number; height: number; onToggle: () => void }) {
  return (
    <div role="listitem" className="flex shrink-0" style={{ height }}>
      <button type="button" className="ml-more" data-show-more aria-expanded={hidden === 0}
        aria-label={hidden > 0 ? `Show ${hidden} more in ${label}` : `Show fewer in ${label}`}
        onClick={event => { release(event); onToggle(); }}>
        {hidden > 0 ? `Show ${hidden} more` : 'Show fewer'}
      </button>
    </div>
  );
}

export function DividerRow({ text, height }: { text: string; height: number }) {
  return <div role="listitem" className="ml-plain-head ml-divider" style={{ height }} title={text}><span className="truncate">{text}</span></div>;
}

export function SearchHeaderRow({ label, height }: { label: string; height: number }) {
  return <div role="presentation" className="ml-plain-head" style={{ height }}>{label}</div>;
}
