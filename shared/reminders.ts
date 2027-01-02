// Reminder presets — pure, dependency-free port of the Swift `ReminderPreset`
// snooze math (PersonalMailClient/Models/ReminderPreset.swift), reshaped to the
// preset set used by Dumka Mail. Runs in BOTH the Electron main process and the
// React renderer, so this file must stay free of Node/Electron/DOM imports.
//
// Preset semantics (local time, mirroring Calendar math in the Swift source):
//   laterToday  -> now + 3 hours
//   thisEvening -> today at 18:00:00, or next day 18:00:00 if already past
//   tomorrow    -> next calendar day at 09:00:00
//   thisWeekend -> next Saturday at 09:00:00; on a Saturday after 09:00, Sunday at 09:00:00
//   nextWeek    -> next Monday at 09:00:00 (strictly after now, weekday rollover)
//   custom      -> null (caller supplies an explicit date)

import { formatDateTime, formatTime, formatWeekdayDay } from './dateFormat';

export type ReminderPresetId =
  | 'laterToday'
  | 'thisEvening'
  | 'tomorrow'
  | 'thisWeekend'
  | 'nextWeek'
  | 'custom';

export interface ReminderPreset {
  id: ReminderPresetId;
  title: string;
}

export const REMINDER_PRESETS: ReminderPreset[] = [
  { id: 'laterToday', title: 'Later today' },
  { id: 'thisEvening', title: 'This evening' },
  { id: 'tomorrow', title: 'Tomorrow' },
  { id: 'thisWeekend', title: 'This weekend' },
  { id: 'nextWeek', title: 'Next week' },
  { id: 'custom', title: 'Custom…' },
];

const HOUR_MS = 60 * 60 * 1000;

// JS Date.getDay(): 0 = Sunday, 1 = Monday, ... 6 = Saturday.
const SUNDAY = 0;
const SATURDAY = 6;
const MONDAY = 1;

/**
 * Returns the next local datetime strictly after `now` whose day-of-week equals
 * `targetDow` and whose time-of-day is exactly `hour:00:00.000`. Mirrors Swift's
 * `Calendar.nextDate(after:matching:)` with `.nextTime` / `.forward`.
 */
function nextWeekdayAt(now: Date, targetDow: number, hour: number): Date {
  const d = new Date(now.getTime());
  d.setHours(hour, 0, 0, 0);
  // Advance one day at a time until the weekday matches AND the candidate is in
  // the future. The loop runs at most 7 times.
  while (d.getDay() !== targetDow || d.getTime() <= now.getTime()) {
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
  }
  return d;
}

/**
 * Computes the concrete reminder datetime for a preset. Returns `null` for
 * `'custom'` (the caller is responsible for supplying an explicit date).
 */
export function reminderDate(id: ReminderPresetId, now: Date = new Date()): Date | null {
  switch (id) {
    case 'laterToday':
      return new Date(now.getTime() + 3 * HOUR_MS);

    case 'thisEvening': {
      const d = new Date(now.getTime());
      d.setHours(18, 0, 0, 0);
      if (d.getTime() <= now.getTime()) {
        // setDate preserves the 18:00:00 time-of-day across the day rollover.
        d.setDate(d.getDate() + 1);
      }
      return d;
    }

    case 'tomorrow': {
      const d = new Date(now.getTime());
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    }

    case 'thisWeekend': {
      const saturday = nextWeekdayAt(now, SATURDAY, 9);
      // Later on a Saturday the rest of this weekend is Sunday.
      return now.getDay() === SATURDAY && saturday.getDate() !== now.getDate() ? nextWeekdayAt(now, SUNDAY, 9) : saturday;
    }

    case 'nextWeek':
      return nextWeekdayAt(now, MONDAY, 9);

    case 'custom':
      return null;

    default: {
      // Exhaustiveness guard: if a new preset id is added without a branch here,
      // this assignment fails to typecheck.
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

export interface SnoozeOption {
  id: Exclude<ReminderPresetId, 'custom'>;
  title: string;
  date: Date;
}

/**
 * The presets worth offering now. "Later today" and "This evening" only while
 * they still fall on today, "This weekend" only on weekdays, and no two
 * options for the same moment.
 */
export function snoozeOptions(now: Date = new Date()): SnoozeOption[] {
  const options: SnoozeOption[] = [];
  const weekend = now.getDay() === SATURDAY || now.getDay() === SUNDAY;
  for (const { id, title } of REMINDER_PRESETS) {
    if (id === 'custom' || (id === 'thisWeekend' && weekend)) continue;
    const date = reminderDate(id, now);
    if (!date) continue;
    if ((id === 'laterToday' || id === 'thisEvening') && date.getDate() !== now.getDate()) continue;
    if (options.some(option => option.date.getTime() === date.getTime())) continue;
    options.push({ id, title, date });
  }
  return options;
}

function startOfDay(d: Date): number {
  const x = new Date(d.getTime());
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

const daysAhead = (date: Date, now: Date) => Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);

/**
 * Produces a short, human-readable description of a reminder's due time relative
 * to `now`, e.g. "Overdue", "Today, 18:00", "Tomorrow, 09:00",
 * "Sat, Jun 27, 09:00", or "Jul 26, 09:00".
 */
export function describeReminder(date: Date, now: Date = new Date()): string {
  if (date.getTime() < now.getTime()) {
    return 'Overdue';
  }
  const dayDiff = daysAhead(date, now);
  if (dayDiff <= 0) return `Today, ${formatTime(date)}`;
  if (dayDiff === 1) return `Tomorrow, ${formatTime(date)}`;
  if (dayDiff <= 7) return `${formatWeekdayDay(date, now)}, ${formatTime(date)}`;
  return formatDateTime(date, now);
}

/** The moment beside a preset, which already says "Tomorrow": "Today, 18:00" or "Sat, Jun 27, 09:00". */
export function describeSnoozeOption(date: Date, now: Date = new Date()): string {
  return daysAhead(date, now) <= 0 ? `Today, ${formatTime(date)}` : `${formatWeekdayDay(date, now)}, ${formatTime(date)}`;
}
