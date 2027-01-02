import { CalendarClock, Link2, Video } from 'lucide-react';
import { SendLaterMenu } from './SendLaterMenu';
import { ComposeMenuItem } from './ComposeMenuItem';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { MenuLabel, MenuSeparator } from '../ui';

interface ComposeSchedulingMenuProps {
  showSendLater?: boolean;
  onScheduleSend: (date: Date) => void;
  onInsertGoogleMeet: () => void;
  onInsertAvailability: () => void;
  onInsertCalendly: () => void;
  onInsertCalCom: () => void;
  /** Esc closes the menu (not the draft behind it). */
  onClose?: () => void;
}

export function ComposeSchedulingMenu({
  showSendLater = true, onScheduleSend, onInsertGoogleMeet, onInsertAvailability, onInsertCalendly, onInsertCalCom, onClose,
}: ComposeSchedulingMenuProps) {
  useEscapeLayer(true, onClose);
  return (
    <div className="compose-menu" role="group" aria-label="Scheduling links">
      {showSendLater && <><SendLaterMenu onSchedule={onScheduleSend} onClose={onClose} floating={false} /><MenuSeparator /></>}
      <MenuLabel>Meeting and availability</MenuLabel>
      <ComposeMenuItem icon={CalendarClock} onSelect={onInsertAvailability}>Insert available times</ComposeMenuItem>
      <ComposeMenuItem icon={Video} detail="Adds a calendar event without sending invites" onSelect={onInsertGoogleMeet}>Create Google Meet link</ComposeMenuItem>
      <ComposeMenuItem icon={Link2} onSelect={onInsertCalendly}>Insert Calendly link</ComposeMenuItem>
      <ComposeMenuItem icon={Link2} onSelect={onInsertCalCom}>Insert Cal.com link</ComposeMenuItem>
    </div>
  );
}
