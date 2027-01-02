import { describe, it, expect } from 'vitest';
import {
  REMINDER_PRESETS,
  ReminderPresetId,
  reminderDate,
  describeReminder,
  describeSnoozeOption,
  snoozeOptions,
} from '../shared/reminders';
import { normalizeClockInput, parseReminderInput } from '../shared/reminderInput';

describe('REMINDER_PRESETS', () => {
  it('exposes every preset id with a non-empty title', () => {
    const ids = REMINDER_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'laterToday',
      'thisEvening',
      'tomorrow',
      'thisWeekend',
      'nextWeek',
      'custom',
    ]);
    for (const preset of REMINDER_PRESETS) {
      expect(preset.title.length).toBeGreaterThan(0);
    }
  });
});

describe('reminderDate', () => {
  it('laterToday returns now + 3 hours exactly', () => {
    const now = new Date(2026, 5, 26, 10, 30, 15, 250); // Fri Jun 26 2026, 10:30:15.250
    const result = reminderDate('laterToday', now)!;
    expect(result.getTime()).toBe(now.getTime() + 3 * 60 * 60 * 1000);
  });

  it('thisEvening returns today at 18:00 when evening is still ahead', () => {
    const now = new Date(2026, 5, 26, 9, 0, 0); // 09:00
    const result = reminderDate('thisEvening', now)!;
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(5);
    expect(result.getDate()).toBe(26);
    expect(result.getHours()).toBe(18);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
    expect(result.getMilliseconds()).toBe(0);
  });

  it('thisEvening rolls to next day 18:00 when already past 18:00', () => {
    const now = new Date(2026, 5, 26, 19, 30, 0); // 19:30
    const result = reminderDate('thisEvening', now)!;
    expect(result.getDate()).toBe(27);
    expect(result.getHours()).toBe(18);
  });

  it('thisEvening rolls to next day when exactly at 18:00 (strictly future)', () => {
    const now = new Date(2026, 5, 26, 18, 0, 0);
    const result = reminderDate('thisEvening', now)!;
    expect(result.getDate()).toBe(27);
    expect(result.getHours()).toBe(18);
  });

  it('tomorrow returns the next calendar day at 09:00', () => {
    const now = new Date(2026, 5, 26, 23, 45, 0); // late Friday
    const result = reminderDate('tomorrow', now)!;
    expect(result.getDate()).toBe(27); // Saturday
    expect(result.getHours()).toBe(9);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
  });

  it('tomorrow rolls month boundary correctly', () => {
    const now = new Date(2026, 5, 30, 12, 0, 0); // Jun 30
    const result = reminderDate('tomorrow', now)!;
    expect(result.getMonth()).toBe(6); // July
    expect(result.getDate()).toBe(1);
    expect(result.getHours()).toBe(9);
  });

  it('thisWeekend returns the upcoming Saturday at 09:00 from a weekday', () => {
    const now = new Date(2026, 5, 24, 14, 0, 0); // Wed Jun 24 2026
    const result = reminderDate('thisWeekend', now)!;
    expect(result.getDay()).toBe(6); // Saturday
    expect(result.getDate()).toBe(27);
    expect(result.getHours()).toBe(9);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
  });

  it('thisWeekend returns the same Saturday when it is Saturday before 09:00', () => {
    const now = new Date(2026, 5, 27, 7, 0, 0); // Sat Jun 27 2026, 07:00
    const result = reminderDate('thisWeekend', now)!;
    expect(result.getDay()).toBe(6);
    expect(result.getDate()).toBe(27); // same day
    expect(result.getHours()).toBe(9);
  });

  it('thisWeekend means Sunday when it is Saturday after 09:00', () => {
    const now = new Date(2026, 5, 27, 11, 0, 0); // Sat Jun 27 2026, 11:00
    const result = reminderDate('thisWeekend', now)!;
    expect(result.getDay()).toBe(0);
    expect(result.getDate()).toBe(28);
    expect(result.getMonth()).toBe(5);
    expect(result.getHours()).toBe(9);
    expect(parseReminderInput('this weekend', now)).toEqual(result);
  });

  it('nextWeek returns the upcoming Monday at 09:00', () => {
    const now = new Date(2026, 5, 24, 14, 0, 0); // Wed Jun 24 2026
    const result = reminderDate('nextWeek', now)!;
    expect(result.getDay()).toBe(1); // Monday
    expect(result.getDate()).toBe(29);
    expect(result.getHours()).toBe(9);
  });

  it('nextWeek rolls to next Monday when it is Monday after 09:00', () => {
    const now = new Date(2026, 5, 29, 10, 0, 0); // Mon Jun 29 2026, 10:00
    const result = reminderDate('nextWeek', now)!;
    expect(result.getDay()).toBe(1);
    expect(result.getDate()).toBe(6); // next Monday, Jul 6
    expect(result.getMonth()).toBe(6);
    expect(result.getHours()).toBe(9);
  });

  it('custom returns null', () => {
    expect(reminderDate('custom', new Date())).toBeNull();
  });

  it('defaults now to the current time and returns a future date for laterToday', () => {
    const before = Date.now();
    const result = reminderDate('laterToday')!;
    expect(result.getTime()).toBeGreaterThan(before);
  });

  it('every non-custom preset produces a strictly future date', () => {
    const now = new Date(2026, 5, 26, 10, 0, 0);
    const presets: ReminderPresetId[] = [
      'laterToday',
      'thisEvening',
      'tomorrow',
      'thisWeekend',
      'nextWeek',
    ];
    for (const id of presets) {
      const result = reminderDate(id, now)!;
      expect(result).not.toBeNull();
      expect(result.getTime()).toBeGreaterThan(now.getTime());
    }
  });
});

describe('describeReminder', () => {
  it('reports Overdue for a past date', () => {
    const now = new Date(2026, 5, 26, 12, 0, 0);
    const past = new Date(2026, 5, 26, 11, 0, 0);
    expect(describeReminder(past, now)).toBe('Overdue');
  });

  it('describes a same-day future reminder with a Today prefix', () => {
    const now = new Date(2026, 5, 26, 9, 0, 0);
    const evening = reminderDate('thisEvening', now)!;
    expect(describeReminder(evening, now).startsWith('Today, ')).toBe(true);
  });

  it('describes a next-day reminder with a Tomorrow prefix', () => {
    const now = new Date(2026, 5, 26, 23, 0, 0);
    const tomorrow = reminderDate('tomorrow', now)!;
    expect(describeReminder(tomorrow, now).startsWith('Tomorrow, ')).toBe(true);
  });

  it('describes a reminder later in the week by weekday name', () => {
    const now = new Date(2026, 5, 22, 9, 0, 0); // Monday Jun 22 2026
    const saturday = reminderDate('thisWeekend', now)!; // Sat Jun 27
    const label = describeReminder(saturday, now);
    expect(label.startsWith('Sat, Jun 27, ')).toBe(true);
  });

  it('describes a far-future reminder by month and day', () => {
    const now = new Date(2026, 5, 26, 9, 0, 0);
    const far = new Date(2026, 6, 26, 9, 0, 0); // 30 days out
    const label = describeReminder(far, now);
    expect(label.startsWith('Jul 26, ')).toBe(true);
  });

  it('includes a formatted clock time in the description', () => {
    const now = new Date(2026, 5, 26, 9, 0, 0);
    const tomorrow = reminderDate('tomorrow', now)!; // 09:00
    expect(describeReminder(tomorrow, now)).toBe('Tomorrow, 09:00');
    expect(describeReminder(new Date(2026, 5, 26, 18, 5), now)).toBe('Today, 18:05');
    expect(describeSnoozeOption(tomorrow, now)).toBe('Sat, Jun 27, 09:00');
  });
});

describe('snoozeOptions', () => {
  const ids = (now: Date) => snoozeOptions(now).map(option => option.id);

  it('offers every preset on a weekday morning', () => {
    expect(ids(new Date(2026, 5, 24, 10))).toEqual(['laterToday', 'thisEvening', 'tomorrow', 'thisWeekend', 'nextWeek']);
  });

  it('leaves out the weekend on Saturday and Sunday', () => {
    expect(ids(new Date(2026, 5, 27, 11))).toEqual(['laterToday', 'thisEvening', 'tomorrow', 'nextWeek']);
    expect(ids(new Date(2026, 5, 27, 7))).not.toContain('thisWeekend');
    // On Sunday next week is tomorrow.
    expect(ids(new Date(2026, 5, 28, 11))).toEqual(['laterToday', 'thisEvening', 'tomorrow']);
  });

  it('leaves out options for today that have passed', () => {
    expect(ids(new Date(2026, 5, 24, 19))).toEqual(['laterToday', 'tomorrow', 'thisWeekend', 'nextWeek']);
    expect(ids(new Date(2026, 5, 24, 22))).toEqual(['tomorrow', 'thisWeekend', 'nextWeek']);
  });
});

describe('normalizeClockInput', () => {
  it('reads typed times as 24-hour', () => {
    expect(['9', '930', '14:30', '14.30', '2pm', '0:05'].map(normalizeClockInput)).toEqual(['09:00', '09:30', '14:30', '14:30', '14:00', '00:05']);
  });
  it('rejects anything else', () => {
    for (const text of ['', '25:00', '9:75', 'noon', '14pm', 'soon 9:00']) expect(normalizeClockInput(text)).toBeNull();
  });
});

describe('parseReminderInput', () => {
  it('parses tomorrow with a bare hour', () => {
    const now = new Date(2026, 5, 26, 10, 0, 0);
    const result = parseReminderInput('tomorrow 10', now)!;
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(5);
    expect(result.getDate()).toBe(27);
    expect(result.getHours()).toBe(10);
    expect(result.getMinutes()).toBe(0);
  });

  it('parses weekday and am/pm input', () => {
    const now = new Date(2026, 5, 24, 10, 0, 0); // Wednesday
    const result = parseReminderInput('fri 2pm', now)!;
    expect(result.getDay()).toBe(5);
    expect(result.getDate()).toBe(26);
    expect(result.getHours()).toBe(14);
    expect(result.getMinutes()).toBe(0);
  });

  it('parses month-day input with an explicit time', () => {
    const now = new Date(2026, 5, 26, 10, 0, 0);
    const result = parseReminderInput('jul 12 10am', now)!;
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(6);
    expect(result.getDate()).toBe(12);
    expect(result.getHours()).toBe(10);
  });

  it('parses numeric dates with 24-hour time', () => {
    const now = new Date(2026, 5, 26, 10, 0, 0);
    const result = parseReminderInput('2026-07-04 09:15', now)!;
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(6);
    expect(result.getDate()).toBe(4);
    expect(result.getHours()).toBe(9);
    expect(result.getMinutes()).toBe(15);
  });

  it('parses relative durations', () => {
    const now = new Date(2026, 5, 26, 10, 0, 0);
    const result = parseReminderInput('in 2h', now)!;
    expect(result.getTime()).toBe(now.getTime() + 2 * 60 * 60 * 1000);
  });

  it('rolls time-only input to tomorrow when the time has passed', () => {
    const now = new Date(2026, 5, 26, 18, 0, 0);
    const result = parseReminderInput('5pm', now)!;
    expect(result.getDate()).toBe(27);
    expect(result.getHours()).toBe(17);
  });

  it('reads the examples shown in the snooze field', () => {
    const now = new Date(2026, 5, 24, 10, 0, 0);
    expect(parseReminderInput('fri 14:00', now)).toEqual(new Date(2026, 5, 26, 14, 0));
    expect(parseReminderInput('fri 14.00', now)).toEqual(new Date(2026, 5, 26, 14, 0));
    expect(parseReminderInput('in 3 days', now)).toEqual(new Date(2026, 5, 27, 10, 0));
  });

  it('rejects explicitly past same-day reminders', () => {
    const now = new Date(2026, 5, 26, 10, 0, 0);
    expect(parseReminderInput('today 9', now)).toBeNull();
  });
});
