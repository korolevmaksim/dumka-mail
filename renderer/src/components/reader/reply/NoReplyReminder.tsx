import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { NO_REPLY_REMINDER_DAY_OPTIONS, noReplyDaysLabel } from '../../../../../shared/noReplyReminder';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { ComposeMenuItem } from '../../compose/ComposeMenuItem';
import { ComposePopover } from '../../compose/ComposePopover';
import { ComposeTool } from '../../compose/ComposeToolbar';
import { MenuLabel, MenuSeparator, Tag } from '../../ui';

interface ReminderProps { days: number | null; onChange: (days: number | null) => void }

function ReminderMenu({ days, onChange, onClose }: ReminderProps & { onClose: () => void }) {
  useEscapeLayer(true, onClose);
  const pick = (value: number | null) => { onChange(value); onClose(); };
  return (
    <div className="compose-menu compose-menu-narrow" role="group" aria-label="Remind me if no reply" data-reply-remind-days>
      <MenuLabel>Remind me if no reply</MenuLabel>
      {NO_REPLY_REMINDER_DAY_OPTIONS.map(option => (
        <ComposeMenuItem key={option} icon={Bell} checked={days === option} onSelect={() => pick(option)}>In {noReplyDaysLabel(option)}</ComposeMenuItem>
      ))}
      {days !== null && <><MenuSeparator /><ComposeMenuItem icon={X} onSelect={() => pick(null)}>No reminder</ComposeMenuItem></>}
    </div>
  );
}

export function NoReplyReminder({ days, onChange }: ReminderProps) {
  const [open, setOpen] = useState(false);
  return (
    <ComposeTool title="Remind me if no reply" icon={Bell} active={days !== null} expanded={open} onClick={() => setOpen(value => !value)}
      data-reply-remind data-reply-remind-toggle>
      {open && <ComposePopover onClose={() => setOpen(false)}><ReminderMenu days={days} onChange={onChange} onClose={() => setOpen(false)} /></ComposePopover>}
    </ComposeTool>
  );
}

export function NoReplyReminderTag({ days }: { days: number | null }) {
  return days === null ? null : <Tag icon={Bell} tone="accent">Reminder in {noReplyDaysLabel(days)} if no reply</Tag>;
}
