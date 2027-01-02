import { CalendarX, FilePenLine, Paperclip, Send, Trash2 } from 'lucide-react';
import type { AccountTag } from '../../../../shared/accountTags';
import { formatDateTime, listTimestampCompact } from '../../../../shared/dateFormat';
import type { Draft } from '../../../../shared/types';
import { AccountMark } from '../ThreadRow';
import { Avatar, IconButton, Tag } from '../ui';
import './mailbox.css';

export function DraftRow({ draft, onOpen, onDiscard, onCancelSchedule, height, showAvatars = true, avatarSize = 28, active = false, accountTag }: {
  draft: Draft;
  onOpen: () => void;
  onDiscard: () => void;
  /** Cancels a pending scheduled send and keeps the draft. */
  onCancelSchedule?: () => void;
  height?: number;
  showAvatars?: boolean;
  avatarSize?: number;
  active?: boolean;
  accountTag?: AccountTag;
}) {
  const recipients = [...draft.to, ...draft.cc, ...draft.bcc].filter(recipient => recipient.email);
  const names = recipients.map(recipient => recipient.name?.trim() || recipient.email).join(', ');
  const subject = draft.subject.trim() || '(no subject)';
  const snippet = draft.bodyPlain.replace(/\s+/g, ' ').trim();
  const updatedAt = formatDateTime(draft.updatedAt);
  const sendAt = draft.sendAt ? formatDateTime(draft.sendAt) : '';
  const label = [
    sendAt ? 'Scheduled draft' : 'Draft',
    `subject ${subject}`,
    names ? `to ${names}` : 'no recipients',
    sendAt ? `scheduled for ${sendAt}` : null,
    accountTag ? `account ${accountTag.email}` : null,
    updatedAt ? `last updated ${updatedAt}` : null,
    snippet ? `preview ${snippet.slice(0, 200)}` : null,
  ].filter(Boolean).join(', ');

  return (
    <div role="listitem" data-draft-row={draft.id} className="ml-row ml-draft" style={{ height }} aria-current={active ? 'true' : undefined}>
      <button type="button" className="ml-draft-open" aria-label={`Open ${label}`} onClick={onOpen}>
        {showAvatars && (
          <span className="ml-lead" data-static>
            {recipients[0]
              ? <Avatar name={recipients[0].name || recipients[0].email} seed={recipients[0].email} size={avatarSize} />
              : <span className="ml-draft-icon"><FilePenLine aria-hidden="true" /></span>}
          </span>
        )}
        <span className="ml-body">
          <span className="ml-l">
            <span className="ml-name">{names ? <><span className="ml-to">To </span>{names}</> : 'No recipients'}</span>
            {accountTag && <AccountMark tag={accountTag} />}
            <span className="ml-grow" />
            {updatedAt && <time className="ml-time" dateTime={draft.updatedAt} title={updatedAt}>{listTimestampCompact(draft.updatedAt)}</time>}
          </span>
          <span className="ml-l">
            <span className="ml-sub">{subject}</span>
            {draft.attachments.length > 0 && <Paperclip aria-hidden="true" className="ml-clip" />}
          </span>
          <span className="ml-l ml-l3">
            <span className="ml-prev">{snippet || 'No text yet'}</span>
            {sendAt && <span className="contents" data-draft-scheduled><Tag tone="info" icon={Send} title={`Sends ${sendAt}`}>{sendAt}</Tag></span>}
          </span>
        </span>
      </button>
      <div className="ml-acts">
        {sendAt && onCancelSchedule && (
          <IconButton icon={CalendarX} data-draft-cancel-schedule={draft.id} label={`Cancel schedule for ${subject}`}
            title="Cancel schedule and keep the draft" onClick={onCancelSchedule} />
        )}
        <IconButton icon={Trash2} label={`Discard draft: ${subject}`} title="Discard draft" onClick={onDiscard} />
      </div>
    </div>
  );
}
