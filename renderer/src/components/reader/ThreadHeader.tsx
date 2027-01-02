// Subject of the open conversation and what is known about it: its group, who
// put it there, labels and attachments. It scrolls with the mail.
import { useEffect, useRef } from 'react';
import { Bell, ChevronDown, CircleDot, Clock, Layers, Paperclip, Sparkles, Users, type LucideIcon } from 'lucide-react';
import { withKey } from '../../../../shared/appKeymap';
import { formatDateTime } from '../../../../shared/dateFormat';
import { INBOX_GROUP_LABELS, type InboxGroup, type InboxPlacement } from '../../../../shared/inboxGroups';
import { labelDotColor } from '../../../../shared/labels';
import type { MailLabelDefinition, ThreadDecision } from '../../../../shared/types';
import { placementDetail, placementSource } from '../../lib/threadHeader';

const GROUP_ICONS: Record<InboxGroup, LucideIcon> = { needsYou: CircleDot, people: Users, updates: Bell, lowPriority: Layers };

interface ThreadHeaderProps {
  subject: string;
  onVisibleChange?: (visible: boolean) => void;
  /** Absent outside the inbox. */
  placement?: { placement: InboxPlacement; decision: ThreadDecision; onMove: () => void; moveKey?: string } | null;
  snoozedUntil?: string | null;
  labels?: readonly MailLabelDefinition[];
  onLabel?: (label: MailLabelDefinition) => void;
  attachments?: number;
  onAttachments?: () => void;
}

export function threadTitle(subject: string): string {
  return subject.trim() || '(no subject)';
}

export function ThreadHeader({ subject, onVisibleChange, placement, snoozedUntil, labels = [], onLabel, attachments = 0, onAttachments }: ThreadHeaderProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !onVisibleChange || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => onVisibleChange(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [onVisibleChange]);

  const GroupIcon = placement ? (placement.decision.source === 'model' ? Sparkles : GROUP_ICONS[placement.placement.group]) : null;
  const group = placement ? INBOX_GROUP_LABELS[placement.placement.group] : '';
  const detail = placement ? placementDetail(placement.decision, placement.placement) : '';
  const hasMeta = Boolean(placement || snoozedUntil || labels.length > 0 || attachments > 0);

  return (
    <header className="dm-reader-header reader-header" data-reader-header>
      <h1 ref={ref} className="ui-heading" data-reader-subject>{threadTitle(subject)}</h1>
      {hasMeta && (
        <div className="reader-meta print-hidden" data-email-search-skip="">
          {placement && GroupIcon && (
            <>
              <button type="button" className="ui-tag reader-group" data-tone={placement.placement.group === 'needsYou' ? 'accent' : 'neutral'}
                data-group={placement.placement.group} data-reader-decision aria-haspopup="dialog"
                aria-label={`Group: ${group}. ${detail}. Move to another group`}
                title={`${detail}\n${withKey('Move to another group', placement.moveKey)}`} onClick={placement.onMove}>
                <GroupIcon aria-hidden="true" />{group}<ChevronDown aria-hidden="true" />
              </button>
              <span className="ui-meta reader-source" title={detail}>{placementSource(placement.decision, placement.placement)}</span>
            </>
          )}
          {snoozedUntil && (
            <span className="ui-tag reader-tag"><Clock aria-hidden="true" />Back {formatDateTime(snoozedUntil)}</span>
          )}
          {labels.map(label => (
            <button key={label.id} type="button" className="ui-chip reader-tag" title={`Show conversations labelled ${label.name}`}
              onClick={() => onLabel?.(label)} data-reader-label={label.id}>
              <i aria-hidden="true" style={{ background: labelDotColor(label) }} />
              <span className="truncate">{label.name}</span>
            </button>
          ))}
          {attachments > 0 && (
            <button type="button" className="ui-chip reader-tag" title="Show attachments" onClick={onAttachments} data-reader-attachments>
              <Paperclip aria-hidden="true" />{attachments} {attachments === 1 ? 'attachment' : 'attachments'}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
