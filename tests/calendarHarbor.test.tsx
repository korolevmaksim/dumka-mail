import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  Account,
  CalendarEvent,
  CalendarInvite,
  CalendarListEntry,
  CalendarLocalTask,
  CalendarSettings,
  MailActionLog,
  MailThread,
} from '../shared/types';
import { calendarCompactHeaderTitle, calendarHeaderTitle } from '../renderer/src/calendar/calendarDateLabels';
import { CalendarHeader } from '../renderer/src/calendar/CalendarHeader';
import { CalendarSidebar } from '../renderer/src/calendar/CalendarSidebar';
import { CalendarRelatedMail } from '../renderer/src/calendar/CalendarRelatedMail';
import { CalendarDeleteDialog, CalendarEventDetails, CalendarImportPreview } from '../renderer/src/calendar/CalendarWorkspaceInspector';
import { CalendarDateField, CalendarTimeField } from '../renderer/src/calendar/CalendarDateField';
import { CalendarGuestAvailability } from '../renderer/src/components/CalendarGuestAvailability';
import { CalendarEventForm } from '../renderer/src/components/CalendarEventForm';
import { CalendarEventEditor } from '../renderer/src/calendar/CalendarEventEditor';
import { forgetCalendarReads, noteCalendarRead } from '../renderer/src/lib/calendarReads';
import { CalendarTimeGrid } from '../renderer/src/calendar/CalendarTimeGrid';
import { CalendarSyncIssuesDialog } from '../renderer/src/calendar/CalendarSyncIssues';
import { CalendarConnectState } from '../renderer/src/calendar/CalendarNotices';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const noop = () => undefined;
const ANCHOR = new Date(2027, 0, 1, 12);

const ACCOUNTS: Account[] = [
  { id: 'acc-1', email: 'alex@folio.example', displayName: 'Alex · Work', provider: 'gmail', isPrimary: true },
  { id: 'acc-2', email: 'alex@home.example', displayName: 'Alex · Home', provider: 'gmail', isPrimary: false },
];

const CALENDARS: CalendarListEntry[] = [
  {
    id: 'primary',
    accountId: 'alex@folio.example',
    summary: 'Studio',
    primary: true,
    selected: true,
    accessRole: 'owner',
    backgroundColor: '#12675f',
    foregroundColor: '#ffffff',
    updatedAt: '2027-01-01T00:00:00.000Z',
  },
  {
    id: 'holidays',
    accountId: 'alex@folio.example',
    summary: 'Team holidays',
    primary: false,
    selected: true,
    accessRole: 'reader',
    backgroundColor: '#f6bf26',
    foregroundColor: '#000000',
    updatedAt: '2027-01-01T00:00:00.000Z',
  },
];

const SETTINGS: CalendarSettings = {
  defaultCalendarId: 'primary',
  defaultMeetingDurationMinutes: 30,
  defaultConferenceProvider: 'googleMeet',
  calendlyUrl: '',
  calComUrl: '',
  availabilityLookaheadDays: 5,
  availabilityStartTime: '09:00',
  availabilityEndTime: '17:00',
  availabilityStepMinutes: 30,
  workingDays: [1, 2, 3, 4, 5],
  weekStartsOn: 1,
  defaultView: 'month',
  showWeekends: true,
  hiddenCalendarIds: [],
  showSidebarAgenda: true,
  lastAccountScope: 'unified',
  lastAnchorDate: '2027-01-01',
  secondaryTimeZone: 'America/New_York',
  favoriteTimeZones: ['America/New_York', 'Asia/Tokyo'],
  defaultReminderMinutes: 10,
  defaultTravelTimeMinutes: 15,
  mutedNotificationCalendarKeys: ['alex@folio.example:holidays'],
  hideNotificationDetails: false,
  activeCalendarSetId: 'work-set',
  calendarSets: [{ id: 'work-set', name: 'Work only', calendarKeys: ['alex@folio.example:primary'], defaultCalendarKey: 'alex@folio.example:primary' }],
  eventTemplates: [{ id: 'tpl-1', name: 'Design review', summary: 'Design review', durationMinutes: 45, location: 'Studio A', recurrence: 'weekly' }],
};

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'evt-1',
    accountId: 'alex@folio.example',
    calendarId: 'primary',
    summary: 'Atlas launch review',
    description: 'Confirm launch date and pilot owners.',
    location: 'Room 4B',
    startAt: new Date(2027, 0, 1, 14, 30).toISOString(),
    endAt: new Date(2027, 0, 1, 15, 30).toISOString(),
    isAllDay: false,
    conferenceUrl: 'https://meet.google.com/abc-defg-hij',
    htmlLink: 'https://calendar.google.com/calendar/event?eid=123',
    attendees: [
      { email: 'alex@folio.example', displayName: 'Alex Rivera', responseStatus: 'accepted' },
      { email: 'john@northline.example', displayName: 'John Mercer', responseStatus: 'tentative' },
    ],
    organizerEmail: 'john@northline.example',
    selfResponseStatus: 'needsAction',
    sourceThreadId: 'thread-atlas',
    status: 'confirmed',
    updatedAt: '2027-01-01T09:00:00.000Z',
    ...overrides,
  };
}

function makeThread(overrides: Partial<MailThread> = {}): MailThread {
  return {
    id: 'thread-atlas',
    accountId: 'alex@folio.example',
    subject: 'Atlas launch plan, final revision',
    snippet: 'Legal cleared the last two changes.',
    lastMessageAt: new Date(2027, 0, 1, 10, 42).toISOString(),
    senderNames: ['John Mercer'],
    senderEmail: 'john@northline.example',
    labelIds: ['INBOX'],
    hasAttachments: true,
    isUnread: true,
    ...overrides,
  };
}

describe('calendar header & responsive layout', () => {
  it('formats compact titles cleanly across all six views without 12-hour or numeric dates', () => {
    expect(calendarCompactHeaderTitle(new Date(2027, 0, 1, 12), 'month', 1)).toBe('Jan 2027');
    expect(calendarCompactHeaderTitle(new Date(2027, 8, 15, 12), 'month', 1)).toBe('Sep 2027');
    expect(calendarCompactHeaderTitle(new Date(2026, 10, 12, 12), 'week', 1)).toBe('Nov 9 – 15');
    expect(calendarCompactHeaderTitle(new Date(2026, 11, 31, 12), 'week', 1)).toBe('Dec 28 – Jan 3');
    expect(calendarCompactHeaderTitle(new Date(2026, 10, 12, 12), 'day', 1)).toBe('Nov 12, 2026');
    expect(calendarCompactHeaderTitle(new Date(2026, 10, 12, 12), 'quarter', 1)).toBe('Q4 2026');
    expect(calendarCompactHeaderTitle(new Date(2026, 10, 12, 12), 'year', 1)).toBe('2026');
    expect(calendarHeaderTitle(new Date(2027, 0, 1, 12), 'month', 1)).toBe('January 2027');
  });

  const header = (overrides: Partial<Parameters<typeof CalendarHeader>[0]> = {}) => renderToStaticMarkup(
    <CalendarHeader
      anchor={ANCHOR} view="month" weekStartsOn={1} secondaryTime="08:00 New York" secondaryTimeZone="America/New_York"
      query="Atlas" searchInputRef={{ current: null }} searchResults={[makeEvent()]} isSyncing={false}
      onPrevious={noop} onToday={noop} onNext={noop} onChangeView={noop} onChangeQuery={noop}
      onSelectSearchResult={noop} onRefresh={noop} onImport={noop} {...overrides}
    />,
  );

  it('shows a serif title, four views and an overflow menu for the rest', () => {
    const html = header();
    expect(html).toContain('class="ui-title dm-calendar-title" title="January 2027"');
    expect(html).toContain('January <span>2027</span>');
    expect(html).toContain('08:00 New York');
    expect(html).toContain('Atlas launch review');
    for (const label of ['Day', 'Week', 'Month', 'Agenda']) expect(html).toContain(`>${label}<`);
    expect(html).not.toContain('>Quarter<');
    expect(html).toContain('aria-label="More views"');
    expect(html).toContain('aria-label="More calendar actions"');
    expect(header({ view: 'year' })).toContain('aria-label="Year, more views"');
  });

  it('offers navigation and New event in the toolbar only when the shell cannot hold them', () => {
    expect(header()).not.toContain('New event');
    expect(header()).not.toContain('Calendars and dates');
    const html = header({ onCreate: noop, navigation: () => null });
    expect(html).toContain('New event');
    expect(html).toContain('aria-label="Calendars and dates"');
  });

  it('tightens with the workspace width and the text scale', () => {
    expect(header({ width: 800, query: '' })).toContain('Jan <span>2027</span>');
    expect(header({ width: 800, query: '' })).toContain('data-calendar-search-toggle');
    expect(header({ width: 560, query: '' })).toContain('aria-label="Calendar view: Month"');
    expect(header({ width: 950, query: '' })).not.toContain('data-calendar-search-toggle');
    expect(header({ width: 950, fontScale: 1.2, query: '' })).toContain('data-calendar-search-toggle');
  });
});

describe('calendar sidebar, related mail & inspector surfaces', () => {
  it('renders multi-account switcher, calendar sets, linked mail follow-ups, deduplicated world clock, and conflict actions', () => {
    const tasks: CalendarLocalTask[] = [{
      kind: 'task',
      id: 'reminder:alex@folio.example:thread-atlas',
      accountId: 'alex@folio.example',
      threadId: 'thread-atlas',
      title: 'Atlas launch plan, final revision',
      dueAt: new Date(2027, 0, 1, 15, 0).toISOString(),
      priority: 50,
      source: 'threadReminder',
      status: 'pending',
    }];
    const syncIssues: MailActionLog[] = [{
      id: 'act-1',
      accountId: 'alex@folio.example',
      threadId: null,
      draftId: null,
      kind: 'updateCalendarEvent',
      status: 'failed',
      createdAt: '2027-01-01T10:00:00.000Z',
      failureMessage: 'ETag mismatch',
      payloadJson: JSON.stringify({ conflict: true }),
    }];

    const html = renderToStaticMarkup(
      <CalendarSidebar
        accounts={ACCOUNTS}
        accountEmail="unified"
        anchor={ANCHOR}
        selectedDate={ANCHOR}
        selectedEventKey="alex@folio.example:primary:evt-1"
        events={[makeEvent()]}
        invitations={[{ kind: 'event', key: 'k', title: 'Atlas launch review', from: 'John Mercer', event: makeEvent() }]}
        calendars={CALENDARS}
        mutationAccount="alex@folio.example"
        settings={SETTINGS}
        mailTasks={tasks}
        threads={[makeThread()]}
        syncIssues={syncIssues}
        onAccountChange={noop}
        onSelectDate={noop}
        onSelectEvent={noop}
        onNavigateMonth={noop}
        onCreate={noop}
        onAuthorize={noop}
        onApplyCalendarSet={noop}
        onCreateCalendarSet={noop}
        onDeleteCalendarSet={noop}
        onToggleCalendar={noop}
        onToggleCalendarAlerts={noop}
        onCompleteTask={noop}
        onSnoozeTask={noop}
        onOpenThread={noop}
        onResolveConflict={noop}
      />,
    );

    expect(html).toContain('aria-label="Accounts and calendar sets"');
    expect(html).toContain('Work only');
    expect(html).toContain('Mail to follow up');
    expect(html).toContain('Atlas launch plan, final revision');
    expect(html).toContain('World clock');
    // America/New_York appears in both secondaryTimeZone and favoriteTimeZones — render once.
    expect(html.match(/>New York</g)?.length).toBe(1);
    expect(html).toContain('>Tokyo<');
    expect(html).toContain('Keep Google&#x27;s');
    expect(html).toContain('Keep mine');

    const order = ['aria-label="Month"', '>Calendars<', '>Invitations<', '>Mail to follow up<', '>Up next<'].map(mark => html.indexOf(mark));
    expect(order.every(index => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('from John Mercer');
    expect(html).toMatch(/aria-expanded="false"[^>]*>(?:(?!<\/button>).)*Up next/);

    const dialog = renderToStaticMarkup(<CalendarSyncIssuesDialog issues={syncIssues} onResolve={noop} onClose={noop} />);
    expect(dialog).toContain('aria-modal="true"');
    expect(dialog).toContain('Keep mine');
  });

  it('lists no participants for a solo event and confirms deletion in a dialog', () => {
    const solo = makeEvent({ attendees: [{ email: 'alex@folio.example', responseStatus: 'accepted' }], organizerEmail: 'alex@folio.example' });
    const html = renderToStaticMarkup(
      <CalendarEventDetails event={solo} calendar={CALENDARS[0]} writable isResponding={false} isDeleting={false} travelTimeMinutes={0}
        threads={[]} onClose={noop} onEdit={noop} onDuplicate={noop} onDelete={noop} onRespond={noop} onDraftFollowUp={noop}
        onAddTravel={noop} onOpenThread={noop} />,
    );
    expect(html).not.toMatch(/participant/i);
    expect(html).not.toContain('Email all');

    const plain = renderToStaticMarkup(<CalendarDeleteDialog event={solo} isDeleting={false} onCancel={noop} onDelete={noop} />);
    expect(plain).toContain('aria-modal="true"');
    expect(plain).toContain('Confirm delete');
    expect(plain).not.toContain('Guests will be told');
    const series = renderToStaticMarkup(<CalendarDeleteDialog event={makeEvent({ recurringEventId: 'r1' })} isDeleting={false} onCancel={noop} onDelete={noop} />);
    expect(series).toContain('Guests will be told');
    expect(series).toContain('Delete this event only');
    expect(series.match(/type="radio"/g)?.length).toBe(3);
  });

  it('draws the new event and the second time zone on the grid', () => {
    const html = renderToStaticMarkup(
      <CalendarTimeGrid anchor={ANCHOR} mode="day" events={[]} calendars={CALENDARS} weekStartsOn={1} showWeekends
        workingDays={[1, 2, 3, 4, 5]} workingHoursStart="09:00" workingHoursEnd="17:00" selectedEventKey={null}
        secondaryTimeZone="Asia/Tokyo" draft={{ startAt: new Date(2027, 0, 1, 10).toISOString(), endAt: new Date(2027, 0, 1, 11).toISOString(), title: 'Lunch' }}
        onSelectDate={noop} onOpenDay={noop} onCreateRange={noop} onSelectEvent={noop} onMoveEvent={noop} onResizeEvent={noop} />,
    );
    expect(html).toMatch(/class="cal-ghost"[^>]*>Lunch</);
    expect(html).toContain('>Tokyo<');
  });

  it('reports overlaps and free time in the editor, and offers to connect a calendar', () => {
    const editor = (hour: number) => renderToStaticMarkup(
      <CalendarEventEditor mode="create" selectedDate={ANCHOR} defaultDurationMinutes={30} defaultConferenceProvider="none"
        calendarSettings={SETTINGS} calendarEvents={[makeEvent()]} calendars={CALENDARS} defaultAccountId="alex@folio.example"
        initialStartAt={new Date(2027, 0, 1, hour, 30).toISOString()} initialEndAt={new Date(2027, 0, 1, hour + 1).toISOString()}
        isSaving={false} onCancel={noop} onClose={noop} onSubmit={async () => undefined} />,
    );
    expect(editor(14)).toContain('Overlaps another event');
    expect(editor(9)).toContain('Ends 10:00');
    expect(editor(9)).not.toContain('Free ·');
    noteCalendarRead('alex@folio.example', { startAt: new Date(2027, 0, 1).toISOString(), endAt: new Date(2027, 0, 2).toISOString() });
    expect(editor(9)).toContain('Free · Ends 10:00');
    forgetCalendarReads();
    expect(editor(9)).toContain('role="switch"');
    expect(renderToStaticMarkup(<CalendarConnectState account="alex@folio.example" onConnect={noop} />)).toContain('Connect calendar');
    expect(renderToStaticMarkup(<CalendarConnectState account="" onConnect={noop} />)).toContain('No account connected');
  });

  it('scopes related mail strictly by account and displays senderNames cleanly', () => {
    const otherAccountThread = makeThread({
      id: 'thread-atlas',
      accountId: 'alex@home.example',
      subject: 'Private copy in other account',
      senderNames: ['Other Person'],
    });
    const sameAccountSuggested = makeThread({
      id: 'thread-followup',
      accountId: 'alex@folio.example',
      subject: 'Atlas launch timeline check',
      senderNames: ['John Mercer', 'Maya Chen'],
    });

    const html = renderToStaticMarkup(
      <CalendarRelatedMail
        event={makeEvent()}
        threads={[makeThread(), otherAccountThread, sameAccountSuggested]}
        onOpen={noop}
      />,
    );

    expect(html).toContain('Linked conversation · John Mercer');
    expect(html).toContain('Atlas launch timeline check');
    expect(html).toContain('John Mercer, Maya Chen');
    expect(html).not.toContain('Private copy in other account');
  });

  it('renders read-only event details without Edit/Delete and shows View only badge + .ics import preview', () => {
    const readOnlyHtml = renderToStaticMarkup(
      <CalendarEventDetails
        event={makeEvent({ status: 'pending' })}
        calendar={CALENDARS[1]}
        writable={false}
        isResponding={false}
        isDeleting={false}
        travelTimeMinutes={15}
        threads={[makeThread()]}
        onClose={noop}
        onEdit={noop}
        onDuplicate={noop}
        onDelete={noop}
        onRespond={noop}
        onDraftFollowUp={noop}
        onAddTravel={noop}
        onOpenThread={noop}
      />,
    );
    expect(readOnlyHtml).toContain('View only');
    expect(readOnlyHtml).toContain('Join video call');
    expect(readOnlyHtml).toContain('Saved here; waiting to reach Google Calendar.');
    expect(readOnlyHtml).toContain('aria-label="Duplicate"');
    expect(readOnlyHtml).not.toContain('aria-label="Edit"');
    expect(readOnlyHtml).not.toContain('aria-label="Delete"');

    const invite: CalendarInvite = {
      uid: 'ics-1',
      summary: 'Coast shoot walkthrough',
      startAt: new Date(2027, 0, 2, 10, 0).toISOString(),
      endAt: new Date(2027, 0, 2, 11, 0).toISOString(),
      isAllDay: false,
      location: 'Pier 4',
      description: 'Bring test prints.',
      attendees: [{ email: 'nina@folio.example', displayName: 'Nina Wells' }],
    };
    const importHtml = renderToStaticMarkup(
      <CalendarImportPreview
        preview={{ filename: 'walkthrough.ics', invite }}
        calendarId="primary"
        calendars={CALENDARS}
        isSaving={false}
        onChangeCalendar={noop}
        onClose={noop}
        onConfirm={noop}
      />,
    );
    expect(importHtml).toContain('Coast shoot walkthrough');
    expect(importHtml).toContain('Import from walkthrough.ics');
    expect(importHtml).toContain('1 guest');
    expect(importHtml).toContain('>Studio<');
    expect(importHtml).not.toContain('>Team holidays<');
  });

  it('renders date/time fields, guest availability, and shared CalendarEventForm with the shared controls', () => {
    const dateFieldHtml = renderToStaticMarkup(
      <CalendarDateField label="Last day" value="2027-01-03" align="right" weekStartsOn={1} onChange={noop} />,
    );
    const timeFieldHtml = renderToStaticMarkup(
      <CalendarTimeField label="Start" value="14:30" onChange={noop} />,
    );
    expect(dateFieldHtml).toContain('ui-input');
    expect(timeFieldHtml).toContain('value="14:30"');

    const emptyAvail = renderToStaticMarkup(
      <CalendarGuestAvailability
        guestCount={0}
        canFindTimes={false}
        isFindingTimes={false}
        availabilityError={null}
        suggestedSlots={[]}
        onFindTimes={noop}
        onApplySlot={noop}
      />,
    );
    expect(emptyAvail).toBe('');

    const availHtml = renderToStaticMarkup(
      <CalendarGuestAvailability
        guestCount={2}
        canFindTimes
        isFindingTimes={false}
        availabilityError={null}
        suggestedSlots={[{
          startAt: new Date(2027, 0, 2, 10, 0).toISOString(),
          endAt: new Date(2027, 0, 2, 10, 30).toISOString(),
          dayLabel: 'Sat, Jan 2',
          timeLabel: '10:00–10:30',
          label: 'Sat, Jan 2, 10:00–10:30',
        }]}
        onFindTimes={noop}
        onApplySlot={noop}
      />,
    );
    expect(availHtml).toContain('2 guests');
    expect(availHtml).toContain('Sat, Jan 2');
    expect(availHtml).toContain('10:00–10:30');

    const formHtml = renderToStaticMarkup(
      <CalendarEventForm
        mode="create"
        selectedDate={ANCHOR}
        defaultDurationMinutes={30}
        defaultConferenceProvider="googleMeet"
        calendarSettings={SETTINGS}
        calendarEvents={[makeEvent()]}
        calendars={CALENDARS}
        defaultAccountId="alex@folio.example"
        eventTemplates={SETTINGS.eventTemplates}
        isSaving={false}
        onCancel={noop}
        onSubmit={async () => undefined}
      />,
    );
    expect(formHtml).toContain('dm-calendar-form');
    expect(formHtml).toContain('ui-input');
    expect(formHtml).not.toMatch(/type="(date|time)"/);
    expect(formHtml).toContain('Design review');
  });

  it('keeps calendar CSS in the components layer and on theme tokens', () => {
    const read = (name: string) => readFileSync(join(repoRoot, 'renderer/src/calendar', name), 'utf8');
    const css = read('calendarHarbor.css');
    expect(css).toContain('[data-theme="dark"]');
    expect(read('calendarViews.css')).toContain('[data-interface-style="soft"]');
    for (const sheet of [css, read('calendarViews.css'), read('calendarPanels.css')]) {
      expect(sheet).toContain('@layer components');
      expect(sheet).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(sheet).not.toMatch(/font-size:\s*\d/);
    }
  });
});
