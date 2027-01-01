import { CalendarPlus, Link2 } from 'lucide-react';
import { SendLaterMenu } from './SendLaterMenu';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';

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
  showSendLater = true,
  onScheduleSend,
  onInsertGoogleMeet,
  onInsertAvailability,
  onInsertCalendly,
  onInsertCalCom,
  onClose,
}: ComposeSchedulingMenuProps) {
  useEscapeLayer(true, onClose);
  return (
    <div className="dm-overlay compose-menu p-1.5" role="group" aria-label="Scheduling links">
      {showSendLater && <SendLaterMenu onSchedule={onScheduleSend} onClose={onClose} floating={false} />}
      <h3 className={showSendLater ? 'border-t border-[var(--border)]' : undefined}>Meeting and availability</h3>
      <button
        type="button"
        onClick={onInsertGoogleMeet}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] hover:bg-[var(--hover-row)]"
      >
        <CalendarPlus className="h-3.5 w-3.5" />
        <span>
          Create Google Meet link
          <span className="block text-[var(--text-secondary)] text-[calc(12px*var(--font-scale))]">
            Adds a calendar event without sending invites
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onInsertAvailability}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] hover:bg-[var(--hover-row)]"
      >
        <CalendarPlus className="h-3.5 w-3.5" />
        Propose available times
      </button>
      <button
        type="button"
        onClick={onInsertCalendly}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] hover:bg-[var(--hover-row)]"
      >
        <Link2 className="h-3.5 w-3.5" />
        Insert Calendly link
      </button>
      <button
        type="button"
        onClick={onInsertCalCom}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] hover:bg-[var(--hover-row)]"
      >
        <Link2 className="h-3.5 w-3.5" />
        Insert Cal.com link
      </button>
    </div>
  );
}
