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
import { CalendarEventDetails, CalendarImportPreview } from '../renderer/src/calendar/CalendarWorkspaceInspector';
import { CalendarDateField, CalendarTimeField } from '../renderer/src/calendar/CalendarDateField';
import { CalendarGuestAvailability } from '../renderer/src/components/CalendarGuestAvailability';
import { CalendarEventForm } from '../renderer/src/components/CalendarEventForm';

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

describe('Harbor calendar header & responsive layout', () => {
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

  it('switches the six-view bar to a compact select below 1300px so 1120px at 1.2x scale keeps the full title visible', () => {
    const html = renderToStaticMarkup(
      <CalendarHeader
        anchor={ANCHOR}
        view="month"
        weekStartsOn={1}
        sidebarOpen
        secondaryTime="08:00 New York"
        secondaryTimeZone="America/New_York"
        query="Atlas"
        searchInputRef={{ current: null }}
        searchResults={[makeEvent()]}
        isSyncing={false}
        onToggleSidebar={noop}
        onPrevious={noop}
        onToday={noop}
        onNext={noop}
        onChangeView={noop}
        onChangeQuery={noop}
        onSelectSearchResult={noop}
        onRefresh={noop}
        onImport={noop}
        onCreate={noop}
      />,
    );

    expect(html).toContain('January 2027');
    expect(html).toContain('Jan 2027');
    expect(html).toContain('@min-[1300px]:flex');
    expect(html).toContain('@min-[1300px]:hidden');
    expect(html).toContain('dm-cal-select-inline');
    expect(html).toContain('dm-cal-search-input');
    expect(html).toContain('08:00 New York');
    expect(html).toContain('Atlas launch review');
    for (const label of ['Day', 'Week', 'Month', 'Agenda', 'Quarter', 'Year']) {
      expect(html).toContain(`>${label}<`);
    }
  });
});

describe('Harbor calendar sidebar, related mail & inspector surfaces', () => {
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

    expect(html).toContain('All accounts');
    expect(html).toContain('Work only');
    expect(html).toContain('Mail to follow up');
    expect(html).toContain('Atlas launch plan, final revision');
    expect(html).toContain('World clock');
    // America/New_York appears in both secondaryTimeZone and favoriteTimeZones — render once.
    expect(html.match(/>New York</g)?.length).toBe(1);
    expect(html).toContain('>Tokyo<');
    expect(html).toContain('Keep Google&#x27;s');
    expect(html).toContain('Keep mine');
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

    expect(html).toContain('Linked thread · John Mercer');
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
    expect(readOnlyHtml).toContain('>Duplicate<');
    expect(readOnlyHtml).not.toContain('>Edit<');
    expect(readOnlyHtml).not.toContain('>Delete<');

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

  it('renders date/time fields, guest availability, and shared CalendarEventForm with Harbor classes', () => {
    const dateFieldHtml = renderToStaticMarkup(
      <CalendarDateField label="Last day" value="2027-01-03" align="right" weekStartsOn={1} onChange={noop} />,
    );
    const timeFieldHtml = renderToStaticMarkup(
      <CalendarTimeField label="Start" value="14:30" onChange={noop} />,
    );
    expect(dateFieldHtml).toContain('dm-cal-input');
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
          startAt: '2027-01-02T10:00:00.000Z',
          endAt: '2027-01-02T10:30:00.000Z',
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
    expect(formHtml).toContain('dm-cal-input');
    expect(formHtml).toContain('Design review');
  });

  it('layers scoped Harbor calendar CSS cleanly under @layer components and supports dark theme tokens', () => {
    const css = readFileSync(join(repoRoot, 'renderer/src/calendar/calendarHarbor.css'), 'utf8');
    expect(css).toContain('@layer components');
    expect(css).toContain('.dm-cal-search-input');
    expect(css).toContain('.dm-cal-select-inline');
    expect(css).toContain('[data-theme="dark"] .dm-calendar-workspace');
    expect(css).toContain('[data-interface-style="soft"]');
    // No raw Harbor hex backgrounds baked into the stylesheet; uses index.css variables.
    expect(css).not.toMatch(/background(?:-color)?:\s*#[0-9a-f]{3,8}/i);
  });
});
