import { Clock, Search } from 'lucide-react';
import type { CalendarAvailabilitySlot } from '../../../shared/calendarAvailability';
import { CAL_BUTTON, CAL_FOCUS } from '../calendar/calendarUi';

interface CalendarGuestAvailabilityProps {
  guestCount: number;
  canFindTimes: boolean;
  isFindingTimes: boolean;
  availabilityError: string | null;
  suggestedSlots: CalendarAvailabilitySlot[];
  onFindTimes: () => void;
  onApplySlot: (slot: CalendarAvailabilitySlot) => void;
}

export function CalendarGuestAvailability({
  guestCount,
  canFindTimes,
  isFindingTimes,
  availabilityError,
  suggestedSlots,
  onFindTimes,
  onApplySlot,
}: CalendarGuestAvailabilityProps) {
  if (guestCount === 0) return null;

  return (
    <div className="dm-calendar-availability dm-inset rounded-[var(--panel-radius)] border border-[var(--border)] bg-[var(--rail-bg)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)]">
          {guestCount} guest{guestCount === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={onFindTimes}
          disabled={!canFindTimes || isFindingTimes}
          className={`${CAL_BUTTON} min-h-[30px] px-2.5 text-[calc(12px*var(--font-scale))]`}
        >
          <Search aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          {isFindingTimes ? 'Checking…' : 'Find times'}
        </button>
      </div>
      {availabilityError && (
        <div role="status" className="mt-2 text-[calc(12px*var(--font-scale))] leading-snug text-[var(--warning-solid)]">
          {availabilityError}
        </div>
      )}
      {suggestedSlots.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5" role="group" aria-label="Suggested free times">
          {suggestedSlots.map(slot => (
            <button
              key={slot.startAt}
              type="button"
              onClick={() => onApplySlot(slot)}
              className={`flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--control-radius)] border border-[var(--border)] bg-[var(--panel-bg)] px-2.5 py-2 text-left transition-colors hover:border-[var(--cal-accent-ring)] hover:bg-[var(--cal-accent-tint)] ${CAL_FOCUS}`}
            >
              <span className="flex min-w-0 items-center gap-1.5 text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)]">
                <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--cal-accent-text)]" strokeWidth={1.75} />
                <span className="truncate">{slot.dayLabel}</span>
              </span>
              <span className="shrink-0 text-[calc(12px*var(--font-scale))] font-medium tabular-nums text-[var(--text-secondary)]">
                {slot.timeLabel}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
