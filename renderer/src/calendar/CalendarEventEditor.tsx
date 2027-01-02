// The event form of the calendar panel: every field has a visible label,
// dates and times read in the app's vocabulary, and Save / Cancel sit in a
// footer that stays visible while the fields scroll.
//
// Behaviour (quick add, templates, conflicts, guest availability, recurring
// scopes, Meet, reminders, visibility, guest emails, colour) is the one of the
// former `components/CalendarEventForm.tsx`, which this replaces in the
// calendar workspace.
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { CalendarPlus, CircleCheck, Clock } from 'lucide-react';
import type { CalendarAvailabilitySlot } from '../../../shared/calendarAvailability';
import type { CalendarEvent, CalendarEventCreateInput, CalendarEventRecurrence, CalendarEventUpdateInput, CalendarFreeBusyRequest, CalendarFreeBusyResult, CalendarListEntry, CalendarMutationScope, CalendarSettings, Recipient } from '../../../shared/types';
import { isValidEmail } from '../../../shared/compose';
import { findAvailabilitySlotsFromBusyIntervals, findRecurringCalendarConflicts, freeBusyWarningMessage } from '../../../shared/calendarAvailability';
import {
  calendarEventTimesFromLocalInput,
  calendarEventFormDefaultsFromRange,
  defaultCalendarEventFormForDate,
  localCalendarTimeZone,
  localDateInputValue,
  localTimeInputValue,
  normalizeCalendarRecurrenceRule,
  parseNaturalLanguageCalendarEvent,
} from '../../../shared/calendarCreate';
import { CALENDAR_DELETE_SCOPE_OPTIONS } from '../../../shared/calendarDeleteCopy';
import { formatDuration } from '../../../shared/dateFormat';
import { Button } from '../components/ui';
import { CalendarGuestAvailability } from '../components/CalendarGuestAvailability';
import { CalendarParticipantPicker } from '../components/CalendarParticipantPicker';
import {
  RECURRENCE_OPTIONS,
  attendeeRecipients,
  calendarSelectionKey,
  eventEndClock,
  formDefaultsFromEvent,
  initialCalendarSelection,
  nextCalendarDateInput,
  quickDraftLabel,
  sameBusyInterval,
} from '../lib/calendarEventFormHelpers';
import { eventCheckSpan, useCalendarRead, type CalendarSpan } from '../lib/calendarReads';
import { timeZoneCityName } from './calendarDateLabels';
import { CalendarDateField, CalendarTimeField } from './CalendarDateField';
import { CalendarMoreOptions, CalendarOverlaps, CalendarRow, CalendarTemplateSaver, CalendarToggle } from './CalendarEditorParts';
import type { CalendarDraftPreview } from './CalendarTimeGrid';
import { CalendarField as Field, CalendarPanelHeader } from './calendarUi';

export interface CalendarEventEditorProps {
  mode: 'create' | 'edit';
  event?: CalendarEvent | null;
  selectedDate: Date;
  defaultDurationMinutes: number;
  defaultConferenceProvider: 'none' | 'googleMeet' | 'calendly' | 'calCom';
  calendarSettings: CalendarSettings;
  calendarEvents: CalendarEvent[];
  calendars?: CalendarListEntry[];
  defaultAccountId?: string;
  eventTemplates?: CalendarSettings['eventTemplates'];
  onSaveTemplate?: (template: Omit<CalendarSettings['eventTemplates'][number], 'id'>) => void;
  initialTitle?: string;
  initialAttendees?: string[];
  sourceMessageId?: string | null;
  sourceThreadId?: string | null;
  initialStartAt?: string | null;
  initialEndAt?: string | null;
  isSaving: boolean;
  onCancel: () => void;
  onClose: () => void;
  onSubmit: (input: CalendarEventCreateInput | CalendarEventUpdateInput, accountId: string) => Promise<void>;
  onQueryFreeBusy?: (input: CalendarFreeBusyRequest, accountId: string) => Promise<CalendarFreeBusyResult>;
  /** Reads an account's calendar, so a time outside the loaded range can be checked. */
  onReadCalendar?: (accountId: string, span: CalendarSpan) => Promise<unknown>;
  /** Told where the timed event being written would land. */
  onPreview?: (preview: CalendarDraftPreview | null) => void;
}

const MIN_DURATION = 5;
const MAX_DURATION = 24 * 60;

export function CalendarEventEditor({
  mode,
  event,
  selectedDate,
  defaultDurationMinutes,
  defaultConferenceProvider,
  calendarSettings,
  calendarEvents,
  calendars = [],
  defaultAccountId = '',
  eventTemplates = [],
  onSaveTemplate,
  initialTitle = '',
  initialAttendees = [],
  sourceMessageId = null,
  sourceThreadId = null,
  initialStartAt,
  initialEndAt,
  isSaving,
  onCancel,
  onClose,
  onSubmit,
  onQueryFreeBusy,
  onReadCalendar,
  onPreview,
}: CalendarEventEditorProps) {
  const id = useId();
  const today = useMemo(() => new Date(), []);
  const initialRangeDefaults = !event && initialStartAt && initialEndAt
    ? calendarEventFormDefaultsFromRange(initialStartAt, initialEndAt, defaultDurationMinutes)
    : null;
  const defaults = event
    ? formDefaultsFromEvent(event, defaultDurationMinutes)
    : initialRangeDefaults || defaultCalendarEventFormForDate(selectedDate, defaultDurationMinutes, today);
  const hasExistingMeet = Boolean(event?.conferenceUrl);
  const [quickEventText, setQuickEventText] = useState('');
  const [title, setTitle] = useState(event?.summary || initialTitle);
  const [description, setDescription] = useState(event?.description || '');
  const [date, setDate] = useState(defaults.date);
  const [allDayEndDate, setAllDayEndDate] = useState(event?.endDate || nextCalendarDateInput(defaults.date));
  const [startTime, setStartTime] = useState(defaults.startTime);
  const [duration, setDuration] = useState(defaults.durationMinutes);
  const [durationText, setDurationText] = useState(String(defaults.durationMinutes));
  const [location, setLocation] = useState(event?.location || '');
  const [participants, setParticipants] = useState<Recipient[]>(() => attendeeRecipients(event, initialAttendees));
  const [recurrence, setRecurrence] = useState<CalendarEventRecurrence | 'custom'>('none');
  const [customRecurrenceInput, setCustomRecurrenceInput] = useState('');
  const [mutationScope, setMutationScope] = useState<CalendarMutationScope>('single');
  const writableCalendars = useMemo(
    () => calendars.filter(calendar => calendar.accessRole === 'writer' || calendar.accessRole === 'owner'),
    [calendars],
  );
  const [calendarSelection, setCalendarSelection] = useState(() => initialCalendarSelection(
    calendars,
    event,
    event?.accountId || defaultAccountId,
    calendarSettings.defaultCalendarId,
  ));
  const selectedCalendar = writableCalendars.find(calendar => calendarSelectionKey(calendar) === calendarSelection);
  const selectedAccountId = selectedCalendar?.accountId || event?.accountId || defaultAccountId;
  const calendarId = selectedCalendar?.id || event?.calendarId || calendarSettings.defaultCalendarId || 'primary';
  const [isAllDay, setIsAllDay] = useState(event?.isAllDay === true);
  // True while the start field holds text that is not a time: saving then would use the previous time.
  const [startTimeInvalid, setStartTimeInvalid] = useState(false);
  const [sendUpdates, setSendUpdates] = useState<'all' | 'externalOnly' | 'none'>((event?.attendees.length || 0) > 0 ? 'all' : 'none');
  const [transparency, setTransparency] = useState<'opaque' | 'transparent'>(event?.transparency || 'opaque');
  const [visibility, setVisibility] = useState<'default' | 'public' | 'private' | 'confidential'>(event?.visibility || 'default');
  const [colorId, setColorId] = useState(event?.colorId || '');
  const [reminderMinutes, setReminderMinutes] = useState(event?.reminders?.overrides?.[0]?.minutes ?? calendarSettings.defaultReminderMinutes ?? 10);
  const [timeZone] = useState(() => localCalendarTimeZone());
  const [addMeet, setAddMeet] = useState(mode === 'create' && defaultConferenceProvider === 'googleMeet');
  const [isFindingTimes, setIsFindingTimes] = useState(false);
  const [suggestedSlots, setSuggestedSlots] = useState<CalendarAvailabilitySlot[]>([]);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const fieldId = (name: string) => `${id}-${name}`;

  useEffect(() => {
    if (selectedCalendar || writableCalendars.length === 0) return;
    setCalendarSelection(initialCalendarSelection(
      writableCalendars,
      event,
      event?.accountId || defaultAccountId,
      calendarSettings.defaultCalendarId,
    ));
  }, [calendarSettings.defaultCalendarId, defaultAccountId, event, selectedCalendar, writableCalendars]);

  const quickEventDraft = useMemo(
    () => mode === 'create'
      ? parseNaturalLanguageCalendarEvent(quickEventText, selectedDate, defaultDurationMinutes, today)
      : null,
    [defaultDurationMinutes, mode, quickEventText, selectedDate, today],
  );
  const proposedEventTimes = useMemo(() => {
    const quickValues = mode === 'create' && title.trim() ? null : quickEventDraft;
    if (isAllDay) {
      const start = new Date(`${quickValues?.date || date}T00:00:00`);
      const end = new Date(`${allDayEndDate}T00:00:00`);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return null;
      return { startAt: start.toISOString(), endAt: end.toISOString() };
    }
    return calendarEventTimesFromLocalInput(
      quickValues?.date || date,
      quickValues?.startTime || startTime,
      quickValues?.durationMinutes || duration,
    );
  }, [allDayEndDate, date, duration, isAllDay, mode, quickEventDraft, startTime, title]);
  const normalizedCustomRecurrence = recurrence === 'custom' ? normalizeCalendarRecurrenceRule(customRecurrenceInput) : null;
  const proposedRecurrence: CalendarEventRecurrence = mode === 'create'
    ? (title.trim() ? (recurrence === 'custom' ? 'none' : recurrence) : quickEventDraft?.recurrence || (recurrence === 'custom' ? 'none' : recurrence))
    : 'none';
  const proposedConflicts = useMemo(
    () => proposedEventTimes
      ? findRecurringCalendarConflicts(
        calendarEvents,
        proposedEventTimes.startAt,
        proposedEventTimes.endAt,
        proposedRecurrence,
        { excludeEventId: event?.id, horizonDays: 90, maxOccurrences: 24 },
      ).slice(0, 3)
      : [],
    [calendarEvents, event?.id, proposedEventTimes, proposedRecurrence],
  );
  const participantEmails = useMemo(() => participants.map(participant => participant.email.trim()).filter(Boolean), [participants]);
  const invalidParticipants = useMemo(() => participantEmails.filter(email => !isValidEmail(email)), [participantEmails]);
  const hasTitle = Boolean(title.trim() || quickEventDraft?.title);
  const timeProblem = !isAllDay && startTimeInvalid;
  const canSubmit = hasTitle
    && invalidParticipants.length === 0
    && Boolean(proposedEventTimes)
    && !timeProblem
    && (recurrence !== 'custom' || Boolean(normalizedCustomRecurrence));
  const canFindGuestTimes = Boolean(onQueryFreeBusy)
    && participantEmails.length > 0
    && invalidParticipants.length === 0
    && Boolean(proposedEventTimes);
  const endClock = isAllDay ? null : eventEndClock(date, startTime, duration);
  const lastAllDay = nextCalendarDateInput(allDayEndDate, -1);
  const submitBlocker = !hasTitle
    ? 'Add a title to save.'
    : invalidParticipants.length > 0
      ? `Check the guest address ${invalidParticipants[0]}.`
      : !proposedEventTimes || timeProblem
        ? 'Check the date and time.'
        : recurrence === 'custom' && !normalizedCustomRecurrence
          ? 'Check the repeat rule.'
          : null;

  function applyDuration(minutes: number) {
    const next = Math.max(MIN_DURATION, Math.min(MAX_DURATION, Math.round(minutes)));
    setDuration(next);
    setDurationText(String(next));
  }

  function applyQuickEventDraft() {
    if (!quickEventDraft) return;
    setTitle(quickEventDraft.title);
    setDate(quickEventDraft.date);
    setAllDayEndDate(nextCalendarDateInput(quickEventDraft.date));
    setStartTime(quickEventDraft.startTime);
    applyDuration(quickEventDraft.durationMinutes);
    setLocation(quickEventDraft.location || '');
    setParticipants(attendeeRecipients(null, quickEventDraft.attendees));
    setRecurrence(quickEventDraft.recurrence);
    setQuickEventText('');
  }

  function confirmSaveTemplate(name: string) {
    if (!name || !onSaveTemplate || !title.trim()) return;
    onSaveTemplate({
      name,
      summary: title.trim(),
      durationMinutes: duration,
      location: location.trim() || null,
      recurrence: recurrence === 'custom' ? 'none' : recurrence,
    });
  }

  async function submitForm(formEvent: FormEvent) {
    formEvent.preventDefault();
    if (!canSubmit || isSaving) return;
    const quickValues = mode === 'create' && title.trim() ? null : quickEventDraft;
    const times = proposedEventTimes;
    const summary = title.trim() || quickValues?.title.trim() || '';
    if (!times || !summary || invalidParticipants.length > 0) return;
    const conferenceProvider = addMeet && !hasExistingMeet ? 'googleMeet' : 'none';
    const attendees = quickValues?.attendees.length ? quickValues.attendees : participantEmails;
    const baseInput: CalendarEventCreateInput = {
      calendarId,
      summary,
      description: description.trim() || null,
      location: quickValues ? quickValues.location : location.trim() || null,
      startAt: times.startAt,
      endAt: times.endAt,
      attendees,
      conferenceProvider,
      recurrence: mode === 'create' ? (quickValues?.recurrence || (recurrence === 'custom' ? 'none' : recurrence)) : 'none',
      recurrenceRules: mode === 'create' && !quickValues && normalizedCustomRecurrence ? [normalizedCustomRecurrence] : undefined,
      timeZone,
      isAllDay,
      startDate: isAllDay ? (quickValues?.date || date) : null,
      endDate: isAllDay ? allDayEndDate : null,
      sendUpdates,
      transparency,
      visibility,
      colorId: colorId || null,
      reminders: reminderMinutes < 0
        ? { useDefault: true }
        : { useDefault: false, overrides: [{ method: 'popup', minutes: reminderMinutes }] },
      sourceMessageId,
      sourceThreadId,
    };

    if (mode === 'edit' && event) {
      await onSubmit({
        ...baseInput,
        eventId: event.id,
        calendarId,
        originalCalendarId: event.calendarId || 'primary',
        recurringEventId: event.recurringEventId,
        originalStartAt: event.originalStartAt,
        mutationScope,
        etag: event.etag,
      }, selectedAccountId);
      return;
    }
    await onSubmit(baseInput, selectedAccountId);
  }

  async function findGuestAvailability() {
    const times = proposedEventTimes;
    if (!times || !onQueryFreeBusy || participantEmails.length === 0 || invalidParticipants.length > 0) return;
    setIsFindingTimes(true);
    setAvailabilityError(null);
    setSuggestedSlots([]);
    try {
      const rangeStart = new Date(times.startAt);
      const rangeEnd = new Date(rangeStart);
      rangeEnd.setDate(rangeEnd.getDate() + Math.max(1, Math.floor(calendarSettings.availabilityLookaheadDays || 5)));
      const result = await onQueryFreeBusy({
        timeMin: rangeStart.toISOString(),
        timeMax: rangeEnd.toISOString(),
        attendees: participantEmails,
        timeZone,
      }, selectedAccountId);
      const warning = freeBusyWarningMessage(result, participantEmails);
      if (warning) {
        setAvailabilityError(`${warning} Ask the guest to share their availability, or reconnect Calendar in Settings.`);
        return;
      }
      const busy = event
        ? result.busy.filter(interval => !sameBusyInterval(interval.startAt, interval.endAt, event.startAt, event.endAt))
        : result.busy;
      const slots = findAvailabilitySlotsFromBusyIntervals(
        busy,
        { ...calendarSettings, defaultMeetingDurationMinutes: duration },
        rangeStart,
        5,
      );
      setSuggestedSlots(slots);
      if (slots.length === 0) setAvailabilityError('No time when everyone is free in your working hours.');
    } catch (error) {
      console.error('Calendar free/busy query failed:', error);
      setAvailabilityError('Could not check guest availability. Reconnect Calendar in Settings and try again.');
    } finally {
      setIsFindingTimes(false);
    }
  }

  function applySuggestedSlot(slot: CalendarAvailabilitySlot) {
    const slotStart = new Date(slot.startAt);
    const slotEnd = new Date(slot.endAt);
    setDate(localDateInputValue(slotStart));
    setStartTime(localTimeInputValue(slotStart));
    const durationMs = slotEnd.getTime() - slotStart.getTime();
    if (Number.isFinite(durationMs) && durationMs > 0) applyDuration(durationMs / 60_000);
  }

  const previewStart = !isAllDay && proposedEventTimes ? proposedEventTimes.startAt : null;
  const previewEnd = !isAllDay && proposedEventTimes ? proposedEventTimes.endAt : null;
  const previewTitle = title.trim() || quickEventDraft?.title || '';
  useEffect(() => {
    onPreview?.(previewStart && previewEnd ? { startAt: previewStart, endAt: previewEnd, title: previewTitle } : null);
  }, [onPreview, previewEnd, previewStart, previewTitle]);
  useEffect(() => () => onPreview?.(null), [onPreview]);

  const showCalendar = writableCalendars.length > 0 && (mode === 'create' || !event?.recurringEventId);
  const checkSpan = useMemo(
    () => (proposedEventTimes && !isAllDay ? eventCheckSpan(proposedEventTimes, proposedRecurrence) : null),
    [isAllDay, proposedEventTimes, proposedRecurrence],
  );
  const calendarRead = useCalendarRead(selectedAccountId, checkSpan, onReadCalendar);
  // A repeat rule of one's own is never checked for overlaps.
  const free = calendarRead && recurrence !== 'custom' && proposedConflicts.length === 0 && Boolean(endClock) && !timeProblem;
  const allDayToggle = (
    <CalendarToggle label="All day" checked={isAllDay} beside={!isAllDay} onChange={value => {
      setIsAllDay(value);
      // The date may have moved while the event was timed: the last day never precedes the first.
      if (value && allDayEndDate <= date) setAllDayEndDate(nextCalendarDateInput(date));
    }} />
  );

  return (
    <form data-calendar-editor onSubmit={submitForm} className="cal-panel" aria-labelledby={fieldId('heading')}>
      <CalendarPanelHeader id={fieldId('heading')} title={mode === 'edit' ? 'Edit event' : 'New event'} onClose={onClose} />

      <div className="cal-panel-body cal-form">
        {mode === 'create' && (
          <>
            <Field
              label="Quick add"
              htmlFor={fieldId('quick')}
              hint={quickEventText.trim() && quickEventDraft ? (
                <button type="button" onClick={applyQuickEventDraft} className="cal-quick-use">
                  <CalendarPlus aria-hidden="true" />
                  <span>Use: {quickDraftLabel(quickEventDraft)}</span>
                </button>
              ) : null}
            >
              <input
                id={fieldId('quick')}
                value={quickEventText}
                onChange={inputEvent => setQuickEventText(inputEvent.target.value)}
                onKeyDown={keyEvent => {
                  if (keyEvent.key === 'Enter') {
                    keyEvent.preventDefault();
                    applyQuickEventDraft();
                  }
                }}
                placeholder="Try “Lunch tomorrow at 13:00”"
                title="Type the event in a sentence, with @ for a place, and press Enter"
                autoFocus={!initialTitle}
                className="ui-input cal-quick"
              />
            </Field>
            {eventTemplates.length > 0 && (
              <Field label="Template" htmlFor={fieldId('template')}>
                <select
                  id={fieldId('template')}
                  defaultValue=""
                  onChange={inputEvent => {
                    const template = eventTemplates.find(item => item.id === inputEvent.target.value);
                    if (!template) return;
                    setTitle(template.summary);
                    applyDuration(template.durationMinutes);
                    setLocation(template.location || '');
                    setRecurrence(template.recurrence || 'none');
                    inputEvent.target.value = '';
                  }}
                  className="ui-input"
                >
                  <option value="">Start from a template…</option>
                  {eventTemplates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
                </select>
              </Field>
            )}
          </>
        )}

        {mode === 'edit' && event?.recurringEventId && (
          <Field label="Apply changes to" htmlFor={fieldId('scope')}>
            <select id={fieldId('scope')} value={mutationScope} onChange={inputEvent => setMutationScope(inputEvent.target.value as CalendarMutationScope)} className="ui-input">
              {CALENDAR_DELETE_SCOPE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </Field>
        )}

        <Field label="Title" htmlFor={fieldId('title')}>
          <input
            id={fieldId('title')}
            value={title}
            autoFocus={mode === 'edit' || Boolean(initialTitle)}
            onChange={inputEvent => setTitle(inputEvent.target.value)}
            placeholder={mode === 'create' && quickEventDraft?.title ? quickEventDraft.title : 'Add a title'}
            className="ui-input"
          />
        </Field>

        {isAllDay ? (
          <>
            {allDayToggle}
            <CalendarRow>
              <CalendarDateField
                label="First day"
                value={date}
                weekStartsOn={calendarSettings.weekStartsOn}
                onChange={value => {
                  setDate(value);
                  if (allDayEndDate <= value) setAllDayEndDate(nextCalendarDateInput(value));
                }}
              />
              <CalendarDateField
                label="Last day"
                value={lastAllDay}
                min={date}
                align="right"
                weekStartsOn={calendarSettings.weekStartsOn}
                onChange={value => setAllDayEndDate(nextCalendarDateInput(value))}
              />
            </CalendarRow>
          </>
        ) : (
          <>
            <CalendarRow>
              <CalendarDateField label="Date" value={date} weekStartsOn={calendarSettings.weekStartsOn} onChange={setDate} />
              {allDayToggle}
            </CalendarRow>
            <CalendarRow>
              <CalendarTimeField label="Start" value={startTime} onChange={setStartTime} onValidityChange={valid => setStartTimeInvalid(!valid)} />
              <Field label="Duration" htmlFor={fieldId('duration')}>
                <div className="cal-suffix">
                  <input
                    id={fieldId('duration')}
                    type="number"
                    inputMode="numeric"
                    min={MIN_DURATION}
                    max={MAX_DURATION}
                    step={5}
                    value={durationText}
                    aria-describedby={fieldId('ends')}
                    onChange={inputEvent => {
                      setDurationText(inputEvent.target.value);
                      const value = Number(inputEvent.target.value);
                      if (Number.isFinite(value) && value >= MIN_DURATION && value <= MAX_DURATION) setDuration(Math.round(value));
                    }}
                    onBlur={() => applyDuration(Number(durationText) || duration)}
                    className="ui-input"
                  />
                  <span aria-hidden="true">min</span>
                </div>
              </Field>
            </CalendarRow>
            <div id={fieldId('ends')} className="cal-status" data-tone={free ? undefined : 'neutral'} title={timeZone}>
              {free ? <CircleCheck aria-hidden="true" /> : <Clock aria-hidden="true" />}
              <div>
                {endClock ? <>{free ? 'Free · ' : ''}Ends {endClock} <span>· {formatDuration(duration)} · {timeZoneCityName(timeZone)}</span></> : 'Check the start time.'}
              </div>
            </div>
          </>
        )}
        <CalendarOverlaps conflicts={proposedConflicts} />

        <div className="cal-field">
          <CalendarParticipantPicker accountId={selectedAccountId} recipients={participants} onChange={setParticipants} />
          {invalidParticipants.length > 0 && <div role="alert" className="cal-error">Not a valid address: {invalidParticipants[0]}</div>}
        </div>
        {!isAllDay && <CalendarGuestAvailability
          guestCount={participantEmails.length}
          canFindTimes={canFindGuestTimes}
          isFindingTimes={isFindingTimes}
          availabilityError={availabilityError}
          suggestedSlots={suggestedSlots}
          selected={proposedEventTimes}
          onFindTimes={() => void findGuestAvailability()}
          onApplySlot={applySuggestedSlot}
        />}

        <Field label="Location" htmlFor={fieldId('location')}>
          <input id={fieldId('location')} value={location} onChange={inputEvent => setLocation(inputEvent.target.value)} placeholder="Room, address or link" className="ui-input" />
        </Field>
        <CalendarToggle label={hasExistingMeet ? 'Google Meet link added' : 'Add a Google Meet link'}
          checked={addMeet || hasExistingMeet} disabled={hasExistingMeet} onChange={setAddMeet} />

        {(showCalendar || mode === 'create') && (
          <CalendarRow>
            {showCalendar && (
              <Field label="Calendar" htmlFor={fieldId('calendar')}>
                <select id={fieldId('calendar')} value={calendarSelection} onChange={inputEvent => setCalendarSelection(inputEvent.target.value)} className="ui-input">
                  {[...new Set(writableCalendars.map(calendar => calendar.accountId))].map(accountId => (
                    <optgroup key={accountId} label={accountId}>
                      {writableCalendars.filter(calendar => calendar.accountId === accountId).map(calendar => (
                        <option key={calendarSelectionKey(calendar)} value={calendarSelectionKey(calendar)}>{calendar.summary}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
            )}
            {mode === 'create' && (
              <Field label="Repeat" htmlFor={fieldId('repeat')}>
                <select id={fieldId('repeat')} value={recurrence} onChange={inputEvent => setRecurrence(inputEvent.target.value as CalendarEventRecurrence | 'custom')} className="ui-input">
                  {RECURRENCE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  <option value="custom">Custom rule…</option>
                </select>
              </Field>
            )}
          </CalendarRow>
        )}
        {mode === 'create' && recurrence === 'custom' && (
          <Field
            label="Repeat rule"
            htmlFor={fieldId('rrule')}
            hint={customRecurrenceInput && !normalizedCustomRecurrence
              ? <span className="cal-error">Start the rule with FREQ=, for example FREQ=WEEKLY;BYDAY=MO,WE.</span>
              : null}
          >
            <input id={fieldId('rrule')} value={customRecurrenceInput} onChange={inputEvent => setCustomRecurrenceInput(inputEvent.target.value)} placeholder="FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE" aria-invalid={customRecurrenceInput.length > 0 && !normalizedCustomRecurrence} className="ui-input" />
          </Field>
        )}

        <Field label="Notes" htmlFor={fieldId('notes')}>
          <textarea id={fieldId('notes')} value={description} onChange={inputEvent => setDescription(inputEvent.target.value)} rows={3} className="ui-input" />
        </Field>

        <div className="flex flex-col gap-2">
          <CalendarMoreOptions
            reminderMinutes={reminderMinutes} onReminder={setReminderMinutes}
            transparency={transparency} onTransparency={setTransparency}
            visibility={visibility} onVisibility={setVisibility}
            colorId={colorId} onColor={setColorId}
            sendUpdates={sendUpdates} onSendUpdates={setSendUpdates}
          />
          {mode === 'create' && onSaveTemplate && title.trim() && <CalendarTemplateSaver suggestedName={title.trim()} onSave={confirmSaveTemplate} />}
        </div>
      </div>

      <div className="cal-panel-foot">
        {submitBlocker && <span className="ui-meta" title={submitBlocker}>{submitBlocker}</span>}
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!canSubmit || isSaving}>{isSaving ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  );
}
