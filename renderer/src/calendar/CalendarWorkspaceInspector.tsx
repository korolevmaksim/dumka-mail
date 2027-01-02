import { useId, useRef, useState, type ReactNode } from 'react';
import { Calendar, Clock, Copy, Download, ExternalLink, MapPin, Pencil, Repeat, Route, TextAlignStart, Trash2, Users, Video, type LucideIcon } from 'lucide-react';
import type { CalendarAttendeeResponse, CalendarEvent, CalendarEventCreateInput, CalendarEventUpdateInput, CalendarInvite, CalendarListEntry, CalendarMutationScope, CalendarSettings, MailThread } from '../../../shared/types';
import { CALENDAR_DELETE_SCOPE_OPTIONS, calendarDeleteButtonLabel } from '../../../shared/calendarDeleteCopy';
import { useAppStore } from '../stores/AppStore';
import { Banner, Button, buttonClass, Dialog, IconButton, Tag } from '../components/ui';
import { CalendarEventParticipants } from './CalendarEventParticipants';
import { CalendarRsvpActions } from './CalendarRsvpActions';
import { CalendarRelatedMail } from './CalendarRelatedMail';
import { CalendarEventEditor } from './CalendarEventEditor';
import { calendarEventTimeZoneNote, calendarEventWhenLabel } from './calendarDateLabels';
import { calendarEventColor } from './calendarEventColors';
import { calendarOtherParticipants } from './calendarParticipants';
import { eventColorStyle } from './CalendarEventChip';
import type { CalendarDraftPreview } from './CalendarTimeGrid';
import { CalendarPanelHeader } from './calendarUi';

function DetailRow({ icon: Icon, action, children }: { icon: LucideIcon; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="cal-detail" data-action={action ? 'true' : undefined}>
      <Icon aria-hidden="true" />
      <div>{children}</div>
      {action}
    </div>
  );
}

function isWebLink(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

function conferenceName(url: string): string {
  try {
    const host = new URL(url).hostname;
    if (host === 'meet.google.com') return 'Google Meet';
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Zoom';
    if (host.endsWith('teams.microsoft.com') || host === 'teams.live.com') return 'Microsoft Teams';
    return host;
  } catch {
    return 'Video call';
  }
}

interface CalendarImportPreviewProps {
  preview: { filename: string; invite: CalendarInvite };
  calendarId: string;
  calendars: CalendarListEntry[];
  isSaving: boolean;
  onChangeCalendar: (calendarId: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function CalendarImportPreview({ preview, calendarId, calendars, isSaving, onChangeCalendar, onClose, onConfirm }: CalendarImportPreviewProps) {
  const id = useId();
  const writable = calendars.filter(calendar => calendar.accessRole === 'owner' || calendar.accessRole === 'writer');
  const guests = preview.invite.attendees.length;
  return (
    <section className="cal-panel" aria-label="Import event">
      <CalendarPanelHeader title="Import event" onClose={onClose} />
      <div className="cal-panel-body">
        <div className="cal-event-title mt-2">
          <div>
            <h2 id={`${id}-title`} className="ui-display">{preview.invite.summary || '(No title)'}</h2>
            <p>{calendarEventWhenLabel(preview.invite)}</p>
            <p className="ui-meta">Import from {preview.filename}</p>
          </div>
        </div>
        {preview.invite.location && <DetailRow icon={MapPin}>{preview.invite.location}</DetailRow>}
        {guests > 0 && <DetailRow icon={Users}>{guests} {guests === 1 ? 'guest' : 'guests'}</DetailRow>}
        {preview.invite.description && (
          <DetailRow icon={TextAlignStart}><p className="cal-notes max-h-44 overflow-y-auto">{preview.invite.description}</p></DetailRow>
        )}
        <label className="cal-field cal-section">
          <span className="cal-field-label">Add to calendar</span>
          <select value={calendarId} onChange={event => onChangeCalendar(event.target.value)} className="ui-input">
            {writable.map(calendar => <option key={calendar.id} value={calendar.id}>{calendar.summary}</option>)}
          </select>
        </label>
        <p className="ui-meta mt-2">
          {writable.length === 0 ? 'No calendar you can add events to is connected.' : 'Nothing is added until you press Import. Guests are not emailed.'}
        </p>
      </div>
      <div className="cal-panel-foot">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={isSaving || writable.length === 0} onClick={onConfirm}>{isSaving ? 'Importing…' : 'Import'}</Button>
      </div>
    </section>
  );
}

export function CalendarDeleteDialog({ event, isDeleting, onCancel, onDelete }: {
  event: CalendarEvent; isDeleting: boolean; onCancel: () => void; onDelete: (scope: CalendarMutationScope) => void;
}) {
  const name = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [deleteScope, setDeleteScope] = useState<CalendarMutationScope>('single');
  const recurring = Boolean(event.recurringEventId);
  const close = () => { if (!isDeleting) onCancel(); };
  return (
    <Dialog title={recurring ? 'Delete repeating event?' : 'Delete event?'} onClose={close} initialFocus={cancelRef} width={420}
      footer={<>
        <Button ref={cancelRef} variant="ghost" onClick={close} disabled={isDeleting}>Cancel</Button>
        <Button variant="dangerSolid" onClick={() => onDelete(deleteScope)} disabled={isDeleting}>
          {calendarDeleteButtonLabel(recurring, deleteScope, isDeleting ? 'deleting' : 'confirm')}
        </Button>
      </>}>
      <p>
        <strong className="font-semibold">{event.summary || '(No title)'}</strong> will be removed from your calendar.
        {calendarOtherParticipants(event).length > 0 && event.attendees.length > 0 ? ' Guests will be told.' : ''}
      </p>
      {recurring && (
        <div className="ui-card cal-choices" role="radiogroup" aria-label="Which events to delete">
          {CALENDAR_DELETE_SCOPE_OPTIONS.map(option => (
            <label key={option.value}>
              <input type="radio" name={name} checked={deleteScope === option.value} onChange={() => setDeleteScope(option.value)} />
              {option.label}
            </label>
          ))}
        </div>
      )}
    </Dialog>
  );
}

interface CalendarEventDetailsProps {
  event: CalendarEvent;
  calendar?: CalendarListEntry;
  writable: boolean;
  isResponding: boolean;
  isDeleting: boolean;
  travelTimeMinutes: number;
  threads: MailThread[];
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: (scope: CalendarMutationScope) => void;
  onRespond: (status: CalendarAttendeeResponse) => void;
  onDraftFollowUp: () => void;
  onAddTravel: () => void;
  onOpenThread: (thread: MailThread) => void;
}

/** Read view of an event: what, when, where, who, your answer; editing is one click away. */
export function CalendarEventDetails({
  event,
  calendar,
  writable,
  isResponding,
  isDeleting,
  travelTimeMinutes,
  threads,
  onClose,
  onEdit,
  onDuplicate,
  onDelete,
  onRespond,
  onDraftFollowUp,
  onAddTravel,
  onOpenThread,
}: CalendarEventDetailsProps) {
  const id = useId();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const recurring = Boolean(event.recurringEventId);
  const timeZoneNote = calendarEventTimeZoneNote(event);
  const location = event.location?.trim() || '';
  const notes = event.description?.trim();
  const canEmail = event.attendees.some(attendee => attendee.email.toLowerCase() !== event.accountId.toLowerCase());

  return (
    <section className="cal-panel" aria-labelledby={`${id}-title`}>
      <CalendarPanelHeader onClose={onClose}>
        {writable && <IconButton icon={Pencil} label="Edit" title="Edit event" onClick={onEdit} />}
        <IconButton icon={Copy} label="Duplicate" title={writable ? 'Duplicate event' : 'Copy this event to one of your calendars'} onClick={onDuplicate} />
        {writable && <IconButton icon={Trash2} label="Delete" title="Delete event" onClick={() => setConfirmDelete(true)} />}
      </CalendarPanelHeader>

      <div className="cal-panel-body">
        <div className="cal-event-title">
          <i aria-hidden="true" style={eventColorStyle(calendarEventColor(event, calendar))} />
          <div>
            <h2 id={`${id}-title`} className="ui-display">{event.summary || '(No title)'}</h2>
            <p>{calendarEventWhenLabel(event)}</p>
            {timeZoneNote && <p className="ui-meta">{timeZoneNote}</p>}
            {event.transparency === 'transparent' && <p className="ui-meta">Shown as free</p>}
          </div>
        </div>

        {event.status === 'pending' && <Banner tone="warning" icon={Clock}>Saved here; waiting to reach Google Calendar.</Banner>}

        {event.conferenceUrl && (
          <DetailRow icon={Video} action={
            <a href={event.conferenceUrl} target="_blank" rel="noreferrer" className={buttonClass('primary', 'sm')} aria-label="Join video call" title={event.conferenceUrl}>Join</a>
          }>{conferenceName(event.conferenceUrl)}</DetailRow>
        )}
        {location && (
          <DetailRow icon={MapPin}>
            {isWebLink(location)
              ? <a href={location} target="_blank" rel="noreferrer" className="ui-link">{location}</a>
              : <span className="cal-selectable">{location}</span>}
          </DetailRow>
        )}
        <DetailRow icon={Calendar}>
          <span title={`${calendar?.summary || 'Calendar'} · ${event.accountId}`}>{calendar?.summary || event.accountId}</span>
          {!writable && <Tag>View only</Tag>}
          {calendar?.summary && calendar.summary !== event.accountId && <span className="ui-meta block truncate">{event.accountId}</span>}
        </DetailRow>
        {recurring && <DetailRow icon={Repeat}>Repeats</DetailRow>}
        {notes && <DetailRow icon={TextAlignStart}><p className="cal-notes">{notes}</p></DetailRow>}

        {event.selfResponseStatus && <CalendarRsvpActions currentStatus={event.selfResponseStatus} disabled={isResponding} onRespond={onRespond} />}

        <CalendarEventParticipants event={event} onEmailAll={canEmail ? onDraftFollowUp : undefined} />
        <CalendarRelatedMail event={event} threads={threads} onOpen={onOpenThread} />

        <div className="cal-actions">
          {writable && !event.isAllDay && travelTimeMinutes > 0 && (
            <Button variant="ghost" size="sm" icon={Route} onClick={onAddTravel}>Block {travelTimeMinutes} min of travel before</Button>
          )}
          <Button variant="ghost" size="sm" icon={Download} onClick={() => void window.electronAPI.exportCalendarEventIcs(event)}>Save as .ics file</Button>
          {event.htmlLink && (
            <a href={event.htmlLink} target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm')}>
              <ExternalLink aria-hidden="true" />Open in Google Calendar
            </a>
          )}
        </div>
      </div>

      {confirmDelete && <CalendarDeleteDialog event={event} isDeleting={isDeleting} onCancel={() => setConfirmDelete(false)} onDelete={onDelete} />}
    </section>
  );
}

interface CalendarWorkspaceEventFormProps {
  mode: 'create' | 'edit';
  event: CalendarEvent | null;
  selectedDate: Date;
  defaultAccountId: string;
  draftSeed: { summary: string; attendees: string[]; sourceMessageId?: string | null; sourceThreadId?: string | null } | null;
  initialRange: { startAt: string; endAt: string } | null;
  isSaving: boolean;
  onCancel: () => void;
  onClose: () => void;
  onSubmit: (input: CalendarEventCreateInput | CalendarEventUpdateInput, accountId: string) => Promise<void>;
  onSaveTemplate: (template: Omit<CalendarSettings['eventTemplates'][number], 'id'>) => void;
  onPreview?: (preview: CalendarDraftPreview | null) => void;
}

export function CalendarWorkspaceEventForm({
  mode,
  event,
  selectedDate,
  defaultAccountId,
  draftSeed,
  initialRange,
  isSaving,
  onCancel,
  onClose,
  onSubmit,
  onSaveTemplate,
  onPreview,
}: CalendarWorkspaceEventFormProps) {
  const store = useAppStore();
  const settings = store.settings.calendar;
  const calendars = mode === 'edit' && event
    ? store.calendarLists.filter(calendar => calendar.accountId === event.accountId)
    : store.calendarLists;

  return <CalendarEventEditor
    mode={mode}
    event={event}
    selectedDate={selectedDate}
    defaultDurationMinutes={settings.defaultMeetingDurationMinutes}
    defaultConferenceProvider={settings.defaultConferenceProvider}
    calendarSettings={settings}
    calendarEvents={store.calendarEvents}
    calendars={calendars}
    defaultAccountId={event?.accountId || defaultAccountId}
    eventTemplates={settings.eventTemplates}
    onSaveTemplate={onSaveTemplate}
    onPreview={mode === 'create' ? onPreview : undefined}
    initialTitle={draftSeed?.summary}
    initialAttendees={draftSeed?.attendees}
    sourceMessageId={draftSeed?.sourceMessageId}
    sourceThreadId={draftSeed?.sourceThreadId}
    initialStartAt={initialRange?.startAt}
    initialEndAt={initialRange?.endAt}
    isSaving={isSaving}
    onCancel={onCancel}
    onClose={onClose}
    onSubmit={onSubmit}
    onReadCalendar={(targetAccountId, span) => store.syncCalendarAgenda(targetAccountId, span)}
    onQueryFreeBusy={(input, targetAccountId) => store.queryCalendarFreeBusy({
      ...input,
      calendarIds: store.calendarLists
        .filter(calendar => calendar.accountId === targetAccountId
          && !(settings.hiddenCalendarIds || []).includes(`${calendar.accountId}:${calendar.id}`)
          && calendar.accessRole !== 'none'
          && calendar.accessRole !== 'freeBusyReader')
        .map(calendar => calendar.id),
    }, targetAccountId)}
  />;
}
