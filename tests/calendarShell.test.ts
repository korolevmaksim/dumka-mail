import { describe, expect, it } from 'vitest';
import type { CalendarEvent, MailActionLog, MailThread } from '../shared/types';
import { addCalendarDays, calendarDateKey, calendarEventCountsByDay, calendarEventsForDate, pendingCalendarInvitations } from '../shared/calendarWorkspace';
import { EMPTY_THREAD_SIGNALS } from '../shared/threadSignals';
import { calendarCommandForKey, calendarOwnsKey, type ShortcutTarget } from '../renderer/src/calendar/calendarShortcuts';
import { calendarHeaderLayout, calendarInspectorOverlays, calendarNavPlacement } from '../renderer/src/calendar/calendarLayout';
import { calendarToolbarTitle, hourLabelsInZone, splitTitleYear } from '../renderer/src/calendar/calendarDateLabels';
import { describeSyncIssue } from '../renderer/src/calendar/CalendarSyncIssues';
import { calendarMailTasks } from '../renderer/src/calendar/calendarWorkspaceUtils';
import { reminderOptions } from '../renderer/src/lib/calendarEventFormHelpers';

const NOW = new Date(2027, 0, 10, 12).getTime();
const at = (day: number, hour = 10) => new Date(2027, 0, day, hour).toISOString();

function event(partial: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'e1', accountId: 'me@x.example', calendarId: 'primary', summary: 'Review', startAt: at(11), endAt: at(11, 11),
    isAllDay: false, attendees: [], organizerEmail: 'ann@y.example', updatedAt: at(1), ...partial,
  };
}

function thread(partial: Partial<MailThread> = {}): MailThread {
  return {
    id: 't1', accountId: 'me@x.example', subject: 'Invitation: Offsite @ Mon Jan 11', snippet: '', lastMessageAt: at(9),
    senderNames: ['Ann'], senderEmail: 'ann@y.example', labelIds: ['INBOX'], hasAttachments: false, isUnread: true,
    signals: { ...EMPTY_THREAD_SIGNALS, hasCalendarInvite: true, inviteNeedsAnswer: true }, ...partial,
  };
}

const inside = (selector: string, tagName = 'BUTTON'): ShortcutTarget => ({ tagName, closest: list => (list.includes(selector) ? {} : null) });
const body: ShortcutTarget = { tagName: 'BODY', closest: () => null };

describe('calendar shortcuts', () => {
  it('act on the calendar itself', () => {
    expect(calendarOwnsKey({ key: 'n' }, [body, body])).toBe(true);
    expect(calendarOwnsKey({ key: 'n' }, [{ tagName: 'INPUT', type: 'checkbox' }])).toBe(true);
  });

  it('stay quiet while typing', () => {
    for (const target of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true }, inside('[data-calendar-editor]')]) {
      expect(calendarOwnsKey({ key: 'n' }, [target])).toBe(false);
      expect(calendarOwnsKey({ key: 'n' }, [body, target])).toBe(false);
      expect(calendarOwnsKey({ key: 'Escape' }, [target])).toBe(true);
    }
  });

  it('leave every key to the side panel, popovers and dialogs', () => {
    for (const surface of ['[data-side-panel-root]', '.ui-pop', '[role="dialog"]', '.dm-compose']) {
      expect(calendarOwnsKey({ key: 'n' }, [inside(surface)])).toBe(false);
      expect(calendarOwnsKey({ key: 'Escape' }, [inside(surface)])).toBe(false);
    }
    expect(calendarOwnsKey({ key: 'n' }, [body], true)).toBe(false);
    expect(calendarOwnsKey({ key: 'n', metaKey: true }, [body])).toBe(false);
    expect(calendarOwnsKey({ key: 'n', isComposing: true }, [body])).toBe(false);
  });

  it('keep the existing keys and add view letters', () => {
    expect(calendarCommandForKey({ key: 'n' }, false)).toEqual({ type: 'create' });
    expect(calendarCommandForKey({ key: 'c' }, false)).toEqual({ type: 'create' });
    expect(calendarCommandForKey({ key: 'τ', code: 'KeyT' }, false)).toEqual({ type: 'today' });
    expect(calendarCommandForKey({ key: '/' }, false)).toEqual({ type: 'search' });
    expect(calendarCommandForKey({ key: '6' }, false)).toEqual({ type: 'view', view: 'year' });
    expect(calendarCommandForKey({ key: 'w' }, false)).toEqual({ type: 'view', view: 'week' });
    expect(calendarCommandForKey({ key: 'ArrowLeft' }, false)).toEqual({ type: 'previous' });
    expect(calendarCommandForKey({ key: 'ArrowLeft', altKey: true }, true)).toEqual({ type: 'shift', minutes: -15 });
    expect(calendarCommandForKey({ key: 'ArrowDown', altKey: true }, true)).toEqual({ type: 'resize', minutes: 15 });
    expect(calendarCommandForKey({ key: 'ArrowLeft', altKey: true }, false)).toBeNull();
  });
});

describe('calendar layout', () => {
  it('uses the shell slot unless it is missing or compact', () => {
    expect(calendarNavPlacement(true, false)).toBe('shell');
    expect(calendarNavPlacement(true, true)).toBe('popover');
    expect(calendarNavPlacement(false, false)).toBe('popover');
  });

  it('adapts to the width left beside a docked panel', () => {
    expect(calendarHeaderLayout(1300)).toEqual({ compactTitle: false, collapsedSearch: false, collapsedViews: false, showSecondaryTime: true });
    expect(calendarHeaderLayout(860).collapsedViews).toBe(false);
    expect(calendarHeaderLayout(600).collapsedViews).toBe(true);
    expect(calendarInspectorOverlays(860)).toBe(false);
    expect(calendarInspectorOverlays(600)).toBe(true);
    expect(calendarInspectorOverlays(0)).toBe(false);
  });

  it('splits the year off titles', () => {
    expect(splitTitleYear('January 2027')).toEqual({ main: 'January', year: '2027' });
    expect(splitTitleYear('Nov 9 – 15, 2026')).toEqual({ main: 'Nov 9 – 15,', year: '2026' });
    expect(splitTitleYear('2027')).toEqual({ main: '2027', year: null });
    expect(calendarToolbarTitle(new Date(2027, 0, 1), 'week', 1)).toBe('Dec 2026 – Jan 2027');
    expect(hourLabelsInZone(new Date(2027, 0, 1), 'Asia/Tokyo')).toHaveLength(24);
    expect(hourLabelsInZone(new Date(2027, 0, 1), 'Nowhere/City')).toBeNull();
  });
});

describe('pending invitations', () => {
  it('lists upcoming unanswered events once per series', () => {
    const events = [
      event({ id: 'b', recurringEventId: 'r', selfResponseStatus: 'needsAction', startAt: at(13), endAt: at(13, 11) }),
      event({ id: 'a', recurringEventId: 'r', selfResponseStatus: 'needsAction', attendees: [{ email: 'ann@y.example', displayName: 'Ann Lee' }] }),
      event({ id: 'past', selfResponseStatus: 'needsAction', startAt: at(5), endAt: at(5, 11) }),
      event({ id: 'done', selfResponseStatus: 'accepted' }),
      event({ id: 'gone', selfResponseStatus: 'needsAction', status: 'cancelled' }),
    ];
    const list = pendingCalendarInvitations(events, events, [], NOW);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'event', from: 'Ann Lee', event: { id: 'a' } });
  });

  it('adds recent inbox invitations the calendar does not know', () => {
    const threads = [thread(), thread({ id: 'old', lastMessageAt: new Date(2026, 9, 1).toISOString() }), thread({ id: 'archived', labelIds: [] })];
    expect(pendingCalendarInvitations([], [], threads, NOW)).toMatchObject([{ kind: 'mail', title: 'Offsite', from: 'Ann' }]);
    const answered = event({ summary: 'Offsite', selfResponseStatus: 'accepted' });
    expect(pendingCalendarInvitations([], [answered], threads, NOW)).toEqual([]);
  });
});

describe('calendar helpers', () => {
  it('counts events per day like the per-day lookup', () => {
    const events = [event(), event({ id: 'x', isAllDay: true, startDate: '2027-01-10', endDate: '2027-01-13' }), event({ id: 'c', status: 'cancelled' })];
    const days = Array.from({ length: 7 }, (_, index) => addCalendarDays(new Date(2027, 0, 8), index));
    const counts = calendarEventCountsByDay(events, days);
    for (const day of days) expect(counts.get(calendarDateKey(day)) || 0).toBe(calendarEventsForDate(events, day).length);
  });

  it('reads sync issues defensively', () => {
    const action = { id: 'a', accountId: 'me@x.example', kind: 'updateCalendarEvent', status: 'failed', createdAt: at(1) } as MailActionLog;
    expect(describeSyncIssue({ ...action, payloadJson: JSON.stringify({ conflict: true, input: { summary: 'Review', startAt: at(11), endAt: at(11, 11) } }) }))
      .toMatchObject({ conflict: true, summary: 'Review' });
    expect(describeSyncIssue({ ...action, payloadJson: '{oops' })).toMatchObject({ conflict: false, title: 'Change not applied', summary: null });
  });

  it('scopes mail tasks and keeps unusual reminders', () => {
    const threads = [thread({ reminderAt: at(12) }), thread({ id: 't2', accountId: 'o@x.example', reminderAt: at(11) })];
    expect(calendarMailTasks(threads, [], 'unified').map(task => task.threadId)).toEqual(['t2', 't1']);
    expect(calendarMailTasks(threads, [], 'me@x.example')).toHaveLength(1);
    expect(reminderOptions(20).map(([minutes]) => minutes)).toContain(20);
  });
});
