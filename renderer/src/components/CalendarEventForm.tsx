import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { BookmarkPlus, CalendarPlus, Trash2, Video, X } from 'lucide-react';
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
import { CalendarGuestAvailability } from './CalendarGuestAvailability';
import { CalendarParticipantPicker } from './CalendarParticipantPicker';
import {
  RECURRENCE_OPTIONS,
  attendeeRecipients,
  calendarSelectionKey,
  EVENT_COLOR_OPTIONS,
  formDefaultsFromEvent,
  initialCalendarSelection,
  nextCalendarDateInput,
  quickDraftLabel,
  sameBusyInterval,
} from '../lib/calendarEventFormHelpers';
import {
  CALENDAR_DELETE_SCOPE_OPTIONS,
  calendarDeleteButtonLabel,
  calendarDeleteScopeChooserLabel,
} from '../../../shared/calendarDeleteCopy';
import { buttonClass, IconButton } from './ui';
import { CalendarDateField, CalendarTimeField } from '../calendar/CalendarDateField';
import { CalendarOverlaps, CalendarToggle } from '../calendar/CalendarEditorParts';
import '../calendar/calendarUi';

const CAL_FIELD_LABEL = 'cal-field-label';

const CAL_BUTTON = buttonClass('secondary');
const CAL_PRIMARY_BUTTON = buttonClass('primary');
const CAL_INPUT = 'ui-input';
const CAL_SELECT = 'ui-input';
const CAL_TEXTAREA = 'ui-input';

interface CalendarEventFormProps {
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
  isDeleting?: boolean;
  onCancel: () => void;
  onSubmit: (input: CalendarEventCreateInput | CalendarEventUpdateInput, accountId: string) => Promise<void>;
  onDelete?: (scope: CalendarMutationScope) => Promise<void>;
  onQueryFreeBusy?: (input: CalendarFreeBusyRequest, accountId: string) => Promise<CalendarFreeBusyResult>;
}

export function CalendarEventForm({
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
  isDeleting = false,
  onCancel,
  onSubmit,
  onDelete,
  onQueryFreeBusy,
}: CalendarEventFormProps) {
  const id = useId();
  const today = new Date();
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
  const [startTimeInvalid, setStartTimeInvalid] = useState(false);
  const [sendUpdates, setSendUpdates] = useState<'all' | 'externalOnly' | 'none'>((event?.attendees.length || 0) > 0 ? 'all' : 'none');
  const [transparency, setTransparency] = useState<'opaque' | 'transparent'>(event?.transparency || 'opaque');
  const [visibility, setVisibility] = useState<'default' | 'public' | 'private' | 'confidential'>(event?.visibility || 'default');
  const [colorId, setColorId] = useState(event?.colorId || '');
  const [reminderMinutes, setReminderMinutes] = useState(event?.reminders?.overrides?.[0]?.minutes ?? calendarSettings.defaultReminderMinutes ?? 10);
  const [timeZone] = useState(() => localCalendarTimeZone());
  const [addMeet, setAddMeet] = useState(mode === 'create' && defaultConferenceProvider === 'googleMeet');
  const [deletePending, setDeletePending] = useState(false);
  const [isFindingTimes, setIsFindingTimes] = useState(false);
  const [suggestedSlots, setSuggestedSlots] = useState<CalendarAvailabilitySlot[]>([]);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);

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
  const canSubmit = Boolean(title.trim() || quickEventDraft?.title)
    && invalidParticipants.length === 0
    && Boolean(proposedEventTimes)
    && (isAllDay || !startTimeInvalid)
    && (recurrence !== 'custom' || Boolean(normalizedCustomRecurrence));
  const canFindGuestTimes = Boolean(onQueryFreeBusy)
    && participantEmails.length > 0
    && invalidParticipants.length === 0
    && Boolean(proposedEventTimes);

  function applyQuickEventDraft() {
    if (!quickEventDraft) return;
    setTitle(quickEventDraft.title);
    setDate(quickEventDraft.date);
    setAllDayEndDate(nextCalendarDateInput(quickEventDraft.date));
    setStartTime(quickEventDraft.startTime);
    setDuration(quickEventDraft.durationMinutes);
    setLocation(quickEventDraft.location || '');
    setParticipants(attendeeRecipients(null, quickEventDraft.attendees));
    setRecurrence(quickEventDraft.recurrence);
    setQuickEventText('');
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
        setAvailabilityError(`${warning} Ask the guest to share free/busy access or reauthorize Calendar in Settings.`);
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
      if (slots.length === 0) setAvailabilityError('No shared free time found in your configured window.');
    } catch (error) {
      console.error('Calendar free/busy query failed:', error);
      setAvailabilityError('Could not check guest availability. Reauthorize Calendar in Settings if this is the first time using FreeBusy.');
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
    if (Number.isFinite(durationMs) && durationMs > 0) {
      setDuration(Math.max(15, Math.round(durationMs / 60_000)));
    }
  }

  return (
    <form onSubmit={submitForm} className="ui-card dm-calendar-form" aria-labelledby={`${id}-heading`}>
      <div className="flex items-center justify-between gap-2">
        <span id={`${id}-heading`} className="font-semibold">
          {mode === 'edit' ? 'Edit event' : 'New event'}
        </span>
        <IconButton icon={X} label="Close" onClick={onCancel} />
      </div>
      <div className="flex flex-col gap-3">
        {mode === 'create' && (
          <>
            {eventTemplates.length > 0 && (
              <select
                defaultValue=""
                aria-label="Event template"
                onChange={inputEvent => {
                  const template = eventTemplates.find(item => item.id === inputEvent.target.value);
                  if (!template) return;
                  setTitle(template.summary);
                  setDuration(template.durationMinutes);
                  setLocation(template.location || '');
                  setRecurrence(template.recurrence || 'none');
                  inputEvent.target.value = '';
                }}
                className={CAL_SELECT}
              >
                <option value="">Use an event template…</option>
                {eventTemplates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            )}
            <div className="flex gap-2">
              <input
                value={quickEventText}
                aria-label="Quick add event"
                onChange={(inputEvent) => setQuickEventText(inputEvent.target.value)}
                onKeyDown={(keyEvent) => {
                  if (keyEvent.key === 'Enter' && quickEventDraft) {
                    keyEvent.preventDefault();
                    applyQuickEventDraft();
                  }
                }}
                placeholder="Lunch with Sarah tomorrow 13:00 @ Cafe"
                className={`${CAL_INPUT} flex-1`}
              />
              <button
                type="button"
                onClick={applyQuickEventDraft}
                disabled={!quickEventDraft}
                className={CAL_BUTTON}
              >
                Use
              </button>
            </div>
            {quickEventText.trim() && quickEventDraft && (
              <button
                type="button"
                onClick={applyQuickEventDraft}
                className="cal-quick-use"
              >
                <CalendarPlus aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{quickDraftLabel(quickEventDraft)}</span>
              </button>
            )}
          </>
        )}
        {mode === 'edit' && event?.recurringEventId && (
          <label className="flex flex-col gap-1.5">
            <span className={CAL_FIELD_LABEL}>
              {deletePending ? calendarDeleteScopeChooserLabel() : 'Apply changes to'}
            </span>
            <select
              value={mutationScope}
              onChange={inputEvent => setMutationScope(inputEvent.target.value as CalendarMutationScope)}
              aria-label={deletePending ? calendarDeleteScopeChooserLabel() : 'Apply changes to'}
              className={CAL_SELECT}
            >
              {CALENDAR_DELETE_SCOPE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        )}
        <input
          value={title}
          aria-label="Title"
          onChange={(inputEvent) => setTitle(inputEvent.target.value)}
          placeholder="Title"
          className={CAL_INPUT}
        />
        {calendars.length > 0 && (mode === 'create' || !event?.recurringEventId) && (
          <select
            value={calendarSelection}
            onChange={(inputEvent) => setCalendarSelection(inputEvent.target.value)}
            aria-label="Calendar and account"
            className={CAL_SELECT}
          >
            {[...new Set(writableCalendars.map(calendar => calendar.accountId))].map(accountId => (
              <optgroup key={accountId} label={accountId}>
                {writableCalendars.filter(calendar => calendar.accountId === accountId).map(calendar => (
                  <option key={calendarSelectionKey(calendar)} value={calendarSelectionKey(calendar)}>{calendar.summary}</option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        <CalendarToggle label="All day" checked={isAllDay} onChange={value => {
          setIsAllDay(value);
          if (value && allDayEndDate <= date) setAllDayEndDate(nextCalendarDateInput(date));
        }} />
        <div className={`grid gap-2 ${isAllDay ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-[1.2fr_0.9fr_0.8fr]'}`}>
          <CalendarDateField
            label={isAllDay ? 'First day' : 'Date'}
            value={date}
            weekStartsOn={calendarSettings.weekStartsOn}
            onChange={value => {
              setDate(value);
              if (allDayEndDate <= value) setAllDayEndDate(nextCalendarDateInput(value));
            }}
          />
          {isAllDay && <CalendarDateField
            label="Last day"
            value={nextCalendarDateInput(allDayEndDate, -1)}
            min={date}
            align="right"
            weekStartsOn={calendarSettings.weekStartsOn}
            onChange={value => setAllDayEndDate(nextCalendarDateInput(value))}
          />}
          {!isAllDay && <CalendarTimeField label="Start" value={startTime} onChange={setStartTime} onValidityChange={valid => setStartTimeInvalid(!valid)} />}
          {!isAllDay && <label className="cal-field">
            <span className={CAL_FIELD_LABEL}>Minutes</span>
            <input
              type="number"
              min={15}
              max={480}
              step={15}
              value={duration}
              aria-label="Duration in minutes"
              onChange={(inputEvent) => setDuration(Math.max(15, Math.min(480, Number(inputEvent.target.value) || 30)))}
              className={`${CAL_INPUT} tabular-nums`}
            />
          </label>}
        </div>
        {mode === 'create' && (
          <select
            value={recurrence}
            aria-label="Repeat"
            onChange={(inputEvent) => setRecurrence(inputEvent.target.value as CalendarEventRecurrence | 'custom')}
            className={CAL_SELECT}
          >
            {RECURRENCE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
            <option value="custom">Custom RRULE…</option>
          </select>
        )}
        {mode === 'create' && recurrence === 'custom' && (
          <label className="flex flex-col gap-1.5">
            <span className={CAL_FIELD_LABEL}>Custom recurrence</span>
            <input
              value={customRecurrenceInput}
              onChange={event => setCustomRecurrenceInput(event.target.value)}
              placeholder="FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE"
              aria-invalid={customRecurrenceInput.length > 0 && !normalizedCustomRecurrence}
              className={CAL_INPUT}
            />
            {customRecurrenceInput && !normalizedCustomRecurrence && (
              <span className="cal-error">Enter an RFC 5545 rule beginning with FREQ=.</span>
            )}
          </label>
        )}
        <input
          value={location}
          aria-label="Location"
          onChange={(inputEvent) => setLocation(inputEvent.target.value)}
          placeholder="Location"
          className={CAL_INPUT}
        />
        <textarea
          value={description}
          aria-label="Notes"
          onChange={(inputEvent) => setDescription(inputEvent.target.value)}
          placeholder="Notes"
          rows={3}
          className={CAL_TEXTAREA}
        />
        <CalendarParticipantPicker accountId={selectedAccountId} recipients={participants} onChange={setParticipants} />
        {invalidParticipants.length > 0 && (
          <div role="alert" className="ui-banner" data-tone="danger">
            Invalid guest: {invalidParticipants[0]}
          </div>
        )}
        {!isAllDay && <CalendarGuestAvailability
          guestCount={participantEmails.length}
          canFindTimes={canFindGuestTimes}
          isFindingTimes={isFindingTimes}
          availabilityError={availabilityError}
          suggestedSlots={suggestedSlots}
          onFindTimes={() => void findGuestAvailability()}
          onApplySlot={applySuggestedSlot}
        />}
        <div className="grid grid-cols-2 gap-2">
          <select value={reminderMinutes} aria-label="Reminder" onChange={event => setReminderMinutes(Number(event.target.value))} className={CAL_SELECT}>
            <option value={-1}>Default reminder</option>
            <option value={0}>At start time</option>
            <option value={5}>5 minutes before</option>
            <option value={10}>10 minutes before</option>
            <option value={15}>15 minutes before</option>
            <option value={30}>30 minutes before</option>
            <option value={60}>1 hour before</option>
            <option value={1440}>1 day before</option>
          </select>
          <select value={visibility} aria-label="Visibility" onChange={event => setVisibility(event.target.value as typeof visibility)} className={CAL_SELECT}>
            <option value="default">Default visibility</option>
            <option value="public">Public</option>
            <option value="private">Private</option>
            <option value="confidential">Confidential</option>
          </select>
          <select value={transparency} aria-label="Availability" onChange={event => setTransparency(event.target.value as typeof transparency)} className={CAL_SELECT}>
            <option value="opaque">Busy</option>
            <option value="transparent">Free</option>
          </select>
          <select value={sendUpdates} aria-label="Email guests" onChange={event => setSendUpdates(event.target.value as typeof sendUpdates)} className={CAL_SELECT}>
            <option value="all">Email guests</option>
            <option value="externalOnly">Email external guests only</option>
            <option value="none">Do not email guests</option>
          </select>
          <select value={colorId} onChange={event => setColorId(event.target.value)} aria-label="Event color" className={`${CAL_SELECT} col-span-2`}>
            <option value="">Default event color</option>
            {EVENT_COLOR_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <CalendarOverlaps conflicts={proposedConflicts} />
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          {mode === 'edit' && onDelete ? (
            <button
              type="button"
              onClick={() => {
                if (!deletePending) {
                  setDeletePending(true);
                  return;
                }
                void onDelete(mutationScope);
              }}
              disabled={isSaving || isDeleting}
              title={
                event?.recurringEventId
                  ? calendarDeleteButtonLabel(true, mutationScope, deletePending || isDeleting ? (isDeleting ? 'deleting' : 'confirm') : 'idle')
                  : undefined
              }
              className={buttonClass(deletePending ? 'dangerSolid' : 'danger')}
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
              {calendarDeleteButtonLabel(
                Boolean(event?.recurringEventId),
                mutationScope,
                isDeleting ? 'deleting' : deletePending ? 'confirm' : 'idle',
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={hasExistingMeet}
              aria-pressed={addMeet || hasExistingMeet}
              onClick={() => setAddMeet(value => !value)}
              className={CAL_BUTTON}
            >
              <Video aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
              {hasExistingMeet ? 'Google Meet' : 'Add Meet'}
            </button>
          )}
          <button
            type="submit"
            disabled={!canSubmit || isSaving || isDeleting}
            className={CAL_PRIMARY_BUTTON}
          >
            {isSaving ? 'Saving…' : mode === 'edit' ? 'Save' : 'Create'}
          </button>
        </div>
        {mode === 'create' && onSaveTemplate && title.trim() && (
          <button
            type="button"
            onClick={() => onSaveTemplate({ name: title.trim(), summary: title.trim(), durationMinutes: duration, location: location.trim() || null, recurrence: recurrence === 'custom' ? 'none' : recurrence })}
            className="ui-btn ui-btn-ghost ui-btn-sm self-start"
          >
            <BookmarkPlus aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            Save current fields as template
          </button>
        )}
        {mode === 'edit' && !hasExistingMeet && (
          <button
            type="button"
            aria-pressed={addMeet}
            onClick={() => setAddMeet(value => !value)}
            className={`${CAL_BUTTON} w-fit`}
          >
            <Video aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            Add Google Meet
          </button>
        )}
      </div>
    </form>
  );
}
