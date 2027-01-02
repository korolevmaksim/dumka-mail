import { Clock, Search } from 'lucide-react';
import type { CalendarAvailabilitySlot } from '../../../shared/calendarAvailability';
import { formatTimeRange, formatWeekdayDay } from '../../../shared/dateFormat';
import { Button } from './ui';
import '../calendar/calendarUi';

interface CalendarGuestAvailabilityProps {
  guestCount: number;
  canFindTimes: boolean;
  isFindingTimes: boolean;
  availabilityError: string | null;
  suggestedSlots: CalendarAvailabilitySlot[];
  /** The time currently in the form, to mark the slot that was taken. */
  selected?: { startAt: string; endAt: string } | null;
  onFindTimes: () => void;
  onApplySlot: (slot: CalendarAvailabilitySlot) => void;
}

export function CalendarGuestAvailability({
  guestCount,
  canFindTimes,
  isFindingTimes,
  availabilityError,
  suggestedSlots,
  selected,
  onFindTimes,
  onApplySlot,
}: CalendarGuestAvailabilityProps) {
  if (guestCount === 0) return null;

  return (
    <div className="ui-inset dm-calendar-availability">
      <div className="cal-avail-head">
        <span>{guestCount} guest{guestCount === 1 ? '' : 's'}</span>
        <Button size="sm" icon={Search} onClick={onFindTimes} disabled={!canFindTimes || isFindingTimes}>
          {isFindingTimes ? 'Checking…' : 'Find times'}
        </Button>
      </div>
      {availabilityError && <div role="status" className="cal-avail-error">{availabilityError}</div>}
      {suggestedSlots.length > 0 && (
        <div className="cal-slots" role="group" aria-label="Suggested free times">
          {suggestedSlots.map(slot => (
            <Button key={slot.startAt} size="sm" icon={Clock} onClick={() => onApplySlot(slot)}
              aria-pressed={selected ? Date.parse(selected.startAt) === Date.parse(slot.startAt) && Date.parse(selected.endAt) === Date.parse(slot.endAt) : undefined}>
              {/* The shared helper labels slots in the system locale. */}
              <span>{formatWeekdayDay(slot.startAt)}</span>
              <span>{formatTimeRange(slot.startAt, slot.endAt)}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
