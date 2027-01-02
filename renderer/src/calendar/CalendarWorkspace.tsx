import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import type { CalendarAttendeeResponse, CalendarEvent, CalendarEventCreateInput, CalendarEventUpdateInput, CalendarInvite, CalendarLocalTask, CalendarMutationScope, CalendarSettings, CalendarWorkspaceView, MailActionLog } from '../../../shared/types';
import { calendarDeleteSuccessMessage } from '../../../shared/calendarDeleteCopy';
import { calendarNavigationDate, calendarViewRange, filterCalendarEvents, pendingCalendarInvitations } from '../../../shared/calendarWorkspace';
import { parseIcsInvite } from '../../../shared/calendar';
import { useAppStore } from '../stores/AppStore';
import { emitToast } from '../lib/toastBus';
import { requestSettingsTab } from '../lib/settingsNavigation';
import { CalendarMonthView } from './CalendarMonthView';
import { CalendarTimeGrid, type CalendarDraftPreview } from './CalendarTimeGrid';
import { CalendarAgendaView, CalendarOverviewView } from './CalendarOverviewViews';
import { CalendarSidebar, type CalendarSidebarProps } from './CalendarSidebar';
import { calendarDuplicateInput, calendarEventFormKey, calendarEventUpdateInput, calendarMailTasks, localCalendarDateKey, resolveCalendarAccountScope, restoredCalendarAnchor, secondaryCalendarTimeLabel } from './calendarWorkspaceUtils';
import { CalendarHeader } from './CalendarHeader';
import { CalendarEventDetails, CalendarImportPreview, CalendarWorkspaceEventForm } from './CalendarWorkspaceInspector';
import { CalendarConflictBanner, CalendarConnectState, CalendarSyncBanner } from './CalendarNotices';
import { CalendarSyncIssuesDialog, describeSyncIssue } from './CalendarSyncIssues';
import { calendarEventKey } from './calendarTimeLayout';
import { calendarInspectorOverlays } from './calendarLayout';
import { calendarCommandForKey, calendarOwnsKey } from './calendarShortcuts';
import { useCalendarShell } from './useCalendarShell';
import { useElementSize } from './useElementSize';
import './calendarUi';

export function CalendarWorkspace() {
  const store = useAppStore();
  const initialAccount = resolveCalendarAccountScope(
    store.settings.calendar.lastAccountScope,
    store.accounts.map(account => account.email),
  );
  const [accountEmail, setAccountEmail] = useState(initialAccount);
  const [view, setViewState] = useState<CalendarWorkspaceView>(store.settings.calendar.defaultView || 'month');
  const [anchor, setAnchor] = useState(() => restoredCalendarAnchor(store.settings.calendar.lastAnchorDate));
  const [selectedDate, setSelectedDate] = useState(() => restoredCalendarAnchor(store.settings.calendar.lastAnchorDate));
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [formSession, setFormSession] = useState(0);
  const [initialRange, setInitialRange] = useState<{ startAt: string; endAt: string } | null>(null);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CalendarEvent[]>([]);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [draftPreview, setDraftPreview] = useState<CalendarDraftPreview | null>(null);
  const shell = useCalendarShell();
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [icsPreview, setIcsPreview] = useState<{ filename: string; invite: CalendarInvite } | null>(null);
  const [icsCalendarId, setIcsCalendarId] = useState('primary');
  const [draftSeed, setDraftSeed] = useState<{ summary: string; attendees: string[]; sourceMessageId?: string | null; sourceThreadId?: string | null } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const { width: workspaceWidth } = useElementSize(workspaceRef);
  const loadedCalendarAccountsRef = useRef(new Set<string>());
  const settings = store.settings.calendar;
  const accountEmailsKey = useMemo(() => store.accounts.map(account => account.email).sort().join('\n'), [store.accounts]);
  const scopedAccountIds = useMemo(
    () => accountEmail === 'unified' ? store.accounts.map(account => account.email) : accountEmail ? [accountEmail] : [],
    [accountEmail, accountEmailsKey],
  );
  const secondaryTime = useMemo(() => secondaryCalendarTimeLabel(settings.secondaryTimeZone), [settings.secondaryTimeZone]);
  const range = useMemo(() => calendarViewRange(anchor, view, settings.weekStartsOn), [anchor, settings.weekStartsOn, view]);
  const accountEvents = useMemo(() => store.calendarEvents.filter(event => accountEmail === 'unified' || event.accountId === accountEmail), [accountEmail, store.calendarEvents]);
  const accountCalendars = useMemo(() => store.calendarLists.filter(calendar => accountEmail === 'unified' || calendar.accountId === accountEmail), [accountEmail, store.calendarLists]);
  const mutationAccount = accountEmail === 'unified' ? store.accounts[0]?.email || '' : accountEmail;
  const mutationCalendars = useMemo(() => accountCalendars.filter(calendar => calendar.accountId === mutationAccount), [accountCalendars, mutationAccount]);
  const visibleEvents = useMemo(
    () => filterCalendarEvents(accountEvents, accountCalendars, settings.hiddenCalendarIds || [], query),
    [accountCalendars, accountEvents, query, settings.hiddenCalendarIds],
  );
  const visibleSearchResults = useMemo(
    () => filterCalendarEvents(searchResults, accountCalendars, settings.hiddenCalendarIds || [], ''),
    [accountCalendars, searchResults, settings.hiddenCalendarIds],
  );
  const syncIssues = useMemo(() => store.actionLog.filter(action =>
    ['createCalendarEvent', 'updateCalendarEvent', 'deleteCalendarEvent'].includes(action.kind)
    && (action.status === 'failed' || action.status === 'pending_sync')
    && (accountEmail === 'unified' || action.accountId === accountEmail)
  ).slice(0, 5), [accountEmail, store.actionLog]);
  const mailTasks = useMemo(
    () => calendarMailTasks(store.threads, store.replyPipelineItems, accountEmail),
    [accountEmail, store.replyPipelineItems, store.threads],
  );
  const invitations = useMemo(() => pendingCalendarInvitations(
    filterCalendarEvents(accountEvents, accountCalendars, settings.hiddenCalendarIds || [], ''),
    accountEvents,
    accountEmail === 'unified' ? store.threads : store.threads.filter(thread => thread.accountId === accountEmail),
    Date.now(),
  ), [accountCalendars, accountEmail, accountEvents, settings.hiddenCalendarIds, store.threads]);
  const conflictCount = useMemo(() => syncIssues.filter(action => describeSyncIssue(action).conflict).length, [syncIssues]);
  useEffect(() => { if (syncIssues.length === 0) setIssuesOpen(false); }, [syncIssues.length]);
  useEffect(() => {
    if (!accountEmail) return;
    let active = true;
    setIsSyncing(true);
    setSyncError(null);
    const emails = accountEmail === 'unified' ? store.accounts.map(account => account.email) : [accountEmail];
    const calendarOnlyEmails = store.accounts.map(account => account.email).filter(email => !emails.includes(email) && !loadedCalendarAccountsRef.current.has(email));
    calendarOnlyEmails.forEach(email => loadedCalendarAccountsRef.current.add(email));
    void Promise.allSettled(calendarOnlyEmails.map(email => store.syncCalendarLists(email)));
    void Promise.allSettled(emails.map(email => store.syncCalendarAgenda(email, range)))
      .then(results => {
        if (!active) return;
        const failures = results.filter(result => result.status === 'rejected');
        if (failures.length === 0) return;
        console.error(`Calendar workspace sync failed for ${failures.length} of ${emails.length} accounts.`);
        setSyncError(failures.length === emails.length
          ? 'Showing saved events. Reconnect Google Calendar to refresh.'
          : 'Some accounts could not refresh. Choose one under Calendars to reconnect it.');
      })
      .finally(() => { if (active) setIsSyncing(false); });
    return () => { active = false; };
  }, [accountEmail, accountEmailsKey, range.endAt, range.startAt, store.syncCalendarAgenda, store.syncCalendarLists]);
  useEffect(() => {
    const emails = store.accounts.map(account => account.email);
    if (accountEmail && (accountEmail === 'unified' || emails.includes(accountEmail))) return;
    setAccountEmail(resolveCalendarAccountScope(settings.lastAccountScope, emails));
  }, [accountEmailsKey, settings.lastAccountScope]);
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || scopedAccountIds.length === 0) {
      setSearchResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void window.electronAPI.searchCalendarEvents(scopedAccountIds, trimmed, 50)
        .then(results => { if (active) setSearchResults(results); })
        .catch(error => {
          console.error('Calendar cache search failed:', error);
          if (active) setSearchResults([]);
        });
    }, 120);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, scopedAccountIds]);

  useEffect(() => {
    const dateKey = localCalendarDateKey(anchor);
    if (settings.lastAnchorDate === dateKey) return;
    void store.updateSettings(draft => { draft.calendar.lastAnchorDate = dateKey; });
  }, [anchor, settings.lastAnchorDate, store.updateSettings]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (store.workspaceView !== 'calendar' || store.settingsOpen) return;
      const overlayOpen = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"], .ui-pop:not(.cal-results)'))
        .some(element => !element.closest('[inert]'));
      if (!calendarOwnsKey(event, [event.target as HTMLElement | null, document.activeElement as HTMLElement | null], overlayOpen)) return;
      const command = calendarCommandForKey(event, Boolean(selectedEvent));
      if (!command) return;
      switch (command.type) {
        case 'shift':
        case 'resize': {
          if (!selectedEvent) return;
          event.preventDefault();
          const start = Date.parse(selectedEvent.startAt);
          const end = Date.parse(selectedEvent.endAt);
          const delta = command.minutes * 60_000;
          if (command.type === 'shift') void moveEvent(selectedEvent, new Date(start + delta).toISOString(), new Date(end + delta).toISOString());
          else void moveEvent(selectedEvent, selectedEvent.startAt, new Date(Math.max(start + 15 * 60_000, end + delta)).toISOString());
          return;
        }
        case 'search':
          event.preventDefault();
          if (searchRef.current) searchRef.current.focus();
          else workspaceRef.current?.querySelector<HTMLElement>('[data-calendar-search-toggle]')?.click();
          return;
        case 'today': goToday(); return;
        case 'create': event.preventDefault(); openCreate(selectedDate); return;
        case 'previous': step(-1); return;
        case 'next': step(1); return;
        case 'view': changeView(command.view); return;
        case 'escape':
          // With nothing of its own to close, Escape is left to the app (a docked side panel).
          if (!query && !inspectorOpen) return;
          event.preventDefault();
          event.stopPropagation();
          if (query) {
            setQuery('');
            searchRef.current?.blur();
          } else if (formMode === 'edit' && selectedEvent) {
            setFormMode(null);
          } else {
            closePanel();
          }
          return;
        default: {
          const never: never = command;
          return never;
        }
      }
    }
    // On the document, so the calendar answers Escape before the app's window listener.
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (!store.calendarDraftSeed) return;
    setDraftSeed(store.calendarDraftSeed);
    openCreate(new Date(), undefined, true);
    store.clearCalendarDraftSeed();
  }, [store.calendarDraftSeed]);
  useEffect(() => {
    const request = store.calendarFocusRequest;
    if (!request) return;
    const event = store.calendarEvents.find(item => item.accountId === request.accountId && item.id === request.eventId);
    if (!event) return;
    setAccountEmail(request.accountId);
    setAnchor(new Date(event.startAt));
    openEvent(event);
    store.clearCalendarFocusRequest();
  }, [store.calendarEvents, store.calendarFocusRequest]);
  function goToday() {
    setAnchor(new Date());
    setSelectedDate(new Date());
  }

  function step(direction: -1 | 1) {
    setAnchor(current => calendarNavigationDate(current, view, direction));
  }

  function openSettings() {
    requestSettingsTab('calendar');
    store.setSettingsOpen(true);
  }

  function authorize() {
    store.authorizeGoogleIntegration('calendar', mutationAccount)
      .then(() => setSyncError(null))
      .catch(error => {
        console.error('Calendar authorization failed:', error);
        emitToast({ type: 'error', message: 'Could not connect Google Calendar.' });
      });
  }

  function exportEvent(event: CalendarEvent) {
    window.electronAPI.exportCalendarEventIcs(event).catch(error => {
      console.error('Calendar export failed:', error);
      emitToast({ type: 'error', message: 'Could not export the event.' });
    });
  }

  function changeView(next: CalendarWorkspaceView) {
    setViewState(next);
    void store.updateSettings(draft => { draft.calendar.defaultView = next; });
  }

  function changeAccountScope(next: string) {
    setAccountEmail(next);
    void store.updateSettings(draft => { draft.calendar.lastAccountScope = next; });
  }
  function selectDate(date: Date) {
    setSelectedDate(date);
    setAnchor(date);
    if (view === 'quarter' || view === 'year') changeView('day');
  }

  /** `+N more`, a week column's day name: show that whole day. */
  function openDay(date: Date) {
    setSelectedDate(date);
    setAnchor(date);
    changeView('day');
  }

  function closePanel() {
    setFormMode(null);
    setSelectedEvent(null);
    setDraftSeed(null);
    setIcsPreview(null);
  }
  function openCreate(date: Date, rangeOverride?: { startAt: string; endAt: string }, preserveSeed = false) {
    setIcsPreview(null);
    if (!preserveSeed) setDraftSeed(null);
    setSelectedDate(date);
    setSelectedEvent(null);
    setInitialRange(rangeOverride || null);
    setFormSession(session => session + 1);
    setFormMode('create');
  }

  function calendarFor(event: CalendarEvent) {
    return store.calendarLists.find(item => item.accountId === event.accountId && item.id === event.calendarId);
  }

  function isWritable(event: CalendarEvent): boolean {
    const role = calendarFor(event)?.accessRole;
    return role === 'writer' || role === 'owner';
  }

  /** Opens the read view of an event (editing is a separate step). */
  function openEvent(event: CalendarEvent) {
    setIcsPreview(null);
    setSelectedEvent(event);
    setSelectedDate(new Date(event.startAt));
    setInitialRange(null);
    setFormMode(null);
  }

  function editEvent(event: CalendarEvent) {
    if (!isWritable(event)) return;
    setIcsPreview(null);
    setSelectedEvent(event);
    setInitialRange(null);
    setFormSession(session => session + 1);
    setFormMode('edit');
  }

  async function refresh() {
    if (!accountEmail) return;
    setIsSyncing(true);
    setSyncError(null);
    const emails = accountEmail === 'unified' ? store.accounts.map(account => account.email) : [accountEmail];
    const results = await Promise.allSettled(emails.map(email => store.syncCalendarAgenda(email, range)));
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length > 0) {
      console.error(`Calendar refresh failed for ${failures.length} of ${emails.length} accounts.`);
      setSyncError(failures.length === emails.length
        ? 'Refresh failed. Cached events remain available.'
        : 'Some accounts could not refresh. Choose one under Calendars to reconnect it.');
    }
    setIsSyncing(false);
  }

  async function submitEvent(input: CalendarEventCreateInput | CalendarEventUpdateInput, targetAccountId: string) {
    setIsSaving(true);
    try {
      const saved = formMode === 'edit'
        ? await store.updateCalendarEvent(input as CalendarEventUpdateInput, selectedEvent?.accountId || targetAccountId)
        : await store.createCalendarEvent(input as CalendarEventCreateInput, targetAccountId);
      const savedDate = new Date(saved.startAt);
      setSelectedEvent(saved);
      setSelectedDate(savedDate);
      setAnchor(savedDate);
      setDraftSeed(null);
      setFormMode(null);
      emitToast({ type: 'success', message: formMode === 'edit' ? 'Event updated.' : 'Event created.' });
      const savedRange = calendarViewRange(savedDate, view, settings.weekStartsOn);
      void store.syncCalendarAgenda(saved.accountId, savedRange).catch(error => {
        console.error('Calendar post-save refresh failed:', error);
      });
    } catch (error) {
      console.error('Calendar event save failed:', error);
      const message = error instanceof Error && (error.message.includes('Calendar conflict') || error.message.includes('requires a network connection'))
        ? error.message
        : 'Could not save the event. Check Calendar access and try again.';
      emitToast({ type: 'error', message });
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteSelectedEvent(mutationScope: CalendarMutationScope = 'single') {
    if (!selectedEvent) return;
    setIsDeleting(true);
    const wasRecurring = Boolean(selectedEvent.recurringEventId);
    try {
      await store.deleteCalendarEvent(selectedEvent, selectedEvent.accountId, {
        mutationScope,
        recurringEventId: selectedEvent.recurringEventId,
        originalStartAt: selectedEvent.originalStartAt,
        sendUpdates: 'all',
        isAllDay: selectedEvent.isAllDay,
      });
      setSelectedEvent(null);
      setFormMode(null);
      emitToast({ type: 'success', message: calendarDeleteSuccessMessage(wasRecurring, mutationScope) });
    } catch (error) {
      console.error('Calendar event delete failed:', error);
      emitToast({ type: 'error', message: error instanceof Error && error.message.includes('requires a network connection') ? error.message : 'Could not delete the event.' });
    } finally {
      setIsDeleting(false);
    }
  }

  async function moveEvent(event: CalendarEvent, startAt: string, endAt: string, startDate?: string, endDate?: string) {
    const calendar = accountCalendars.find(item => item.accountId === event.accountId && item.id === event.calendarId);
    if (calendar?.accessRole !== 'writer' && calendar?.accessRole !== 'owner') {
      emitToast({ type: 'warning', message: 'This calendar is read-only.' });
      return;
    }
    try {
      await store.updateCalendarEvent(calendarEventUpdateInput(event, { startAt, endAt, startDate, endDate }), event.accountId);
      emitToast({
        type: 'success',
        message: startAt === event.startAt ? 'Event resized.' : 'Event moved.',
        actionLabel: 'Undo',
        onAction: () => {
          void store.updateCalendarEvent(calendarEventUpdateInput(event), event.accountId)
            .catch(error => {
              console.error('Calendar move undo failed:', error);
              emitToast({ type: 'error', message: 'Could not undo the calendar change.' });
            });
        },
      });
    } catch (error) {
      console.error('Calendar drag update failed:', error);
      emitToast({ type: 'error', message: 'Could not move the event.' });
    }
  }

  async function resolveConflict(action: MailActionLog, strategy: 'local' | 'remote') {
    try {
      await store.resolveCalendarConflict(action, strategy);
      emitToast({ type: 'success', message: strategy === 'local' ? 'Local version applied to Google Calendar.' : 'Remote version restored.' });
    } catch (error) {
      console.error('Calendar conflict resolution failed:', error);
      emitToast({ type: 'error', message: 'Could not resolve the calendar conflict. Check the connection and try again.' });
    }
  }

  function toggleCalendar(accountId: string, calendarId: string) {
    void store.updateSettings(draft => {
      const hidden = new Set(draft.calendar.hiddenCalendarIds || []);
      const key = `${accountId}:${calendarId}`;
      if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
      draft.calendar.hiddenCalendarIds = [...hidden];
    });
  }

  function toggleCalendarAlerts(accountId: string, calendarId: string) {
    void store.updateSettings(draft => {
      const key = `${accountId}:${calendarId}`;
      const muted = new Set(draft.calendar.mutedNotificationCalendarKeys || []);
      if (muted.has(key)) muted.delete(key); else muted.add(key);
      draft.calendar.mutedNotificationCalendarKeys = [...muted];
    });
  }

  function applyCalendarSet(setId: string) {
    void store.updateSettings(draft => {
      draft.calendar.activeCalendarSetId = setId || null;
      if (!setId) {
        draft.calendar.hiddenCalendarIds = [];
        return;
      }
      const set = draft.calendar.calendarSets.find(item => item.id === setId);
      if (!set) return;
      const visible = new Set(set.calendarKeys);
      draft.calendar.hiddenCalendarIds = store.calendarLists
        .map(calendar => `${calendar.accountId}:${calendar.id}`)
        .filter(key => !visible.has(key));
      if (set.defaultCalendarKey) {
        const separator = set.defaultCalendarKey.indexOf(':');
        draft.calendar.defaultCalendarId = separator >= 0 ? set.defaultCalendarKey.slice(separator + 1) : set.defaultCalendarKey;
      }
    });
  }

  function createCalendarSet(requestedName?: string) {
    const name = requestedName?.trim();
    if (!name) return;
    void store.updateSettings(draft => {
      const id = crypto.randomUUID();
      const hidden = new Set(draft.calendar.hiddenCalendarIds || []);
      draft.calendar.calendarSets.push({
        id,
        name,
        calendarKeys: accountCalendars.map(calendar => `${calendar.accountId}:${calendar.id}`).filter(key => !hidden.has(key)),
        defaultCalendarKey: mutationAccount && settings.defaultCalendarId ? `${mutationAccount}:${settings.defaultCalendarId}` : null,
      });
      draft.calendar.activeCalendarSetId = id;
    });
  }

  function deleteActiveCalendarSet() {
    const activeId = settings.activeCalendarSetId;
    if (!activeId) return;
    void store.updateSettings(draft => {
      draft.calendar.calendarSets = draft.calendar.calendarSets.filter(item => item.id !== activeId);
      draft.calendar.activeCalendarSetId = null;
    });
  }

  function saveEventTemplate(template: Omit<CalendarSettings['eventTemplates'][number], 'id'>) {
    const name = template.name.trim();
    if (!name) return;
    void store.updateSettings(draft => {
      draft.calendar.eventTemplates.push({ ...template, id: crypto.randomUUID(), name });
    });
    emitToast({ type: 'success', message: 'Event template saved.' });
  }

  async function completeMailTask(task: CalendarLocalTask) {
    const thread = store.threads.find(item => item.accountId === task.accountId && item.id === task.threadId);
    if (task.source === 'threadReminder' && thread) await store.clearThreadReminder(thread);
    if (task.source === 'replyPipeline') {
      const pipeline = store.replyPipelineItems.find(item => item.accountId === task.accountId && item.threadId === task.threadId);
      if (pipeline) await store.resolveReplyPipelineItem(pipeline);
    }
  }

  async function snoozeMailTask(task: CalendarLocalTask) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    const thread = store.threads.find(item => item.accountId === task.accountId && item.id === task.threadId);
    if (task.source === 'threadReminder' && thread) await store.snoozeThread(thread, tomorrow);
    if (task.source === 'replyPipeline') {
      const pipeline = store.replyPipelineItems.find(item => item.accountId === task.accountId && item.threadId === task.threadId);
      if (pipeline) await store.snoozeReplyPipelineItem(pipeline, tomorrow.toISOString());
    }
  }

  async function chooseIcsImport() {
    try {
      const file = await window.electronAPI.pickCalendarIcsFile();
      if (!file) return;
      const invite = parseIcsInvite(file.text);
      if (!invite) throw new Error('No supported VEVENT was found in this file.');
      const existing = accountEvents.find(event => event.iCalUID === invite.uid);
      if (existing) {
        openEvent(existing);
        emitToast({ type: 'warning', message: 'This event is already in your calendar.' });
        return;
      }
      const defaultCalendar = mutationCalendars.find(calendar => calendar.id === settings.defaultCalendarId)
        || mutationCalendars.find(calendar => calendar.primary)
        || mutationCalendars[0];
      setIcsCalendarId(defaultCalendar?.id || 'primary');
      setSelectedEvent(null);
      setFormMode(null);
      setIcsPreview({ filename: file.filename, invite });
    } catch (error) {
      emitToast({ type: 'error', message: error instanceof Error ? error.message : 'Could not read the calendar file.' });
    }
  }

  async function confirmIcsImport() {
    if (!icsPreview || !mutationAccount) return;
    setIsSaving(true);
    try {
      const saved = await window.electronAPI.importCalendarInvite(mutationAccount, icsPreview.invite, icsCalendarId);
      await store.syncCalendarAgenda(mutationAccount, range);
      setIcsPreview(null);
      openEvent(saved);
      emitToast({ type: 'success', message: 'Event imported.' });
    } catch (error) {
      console.error('Calendar ICS import failed:', error);
      emitToast({ type: 'error', message: 'Could not import the event.' });
    } finally {
      setIsSaving(false);
    }
  }

  function draftMeetingFollowUp(event: CalendarEvent) {
    const draft = store.startNewDraft(event.accountId, {
      to: event.attendees
        .filter(attendee => attendee.email.toLocaleLowerCase() !== event.accountId.toLocaleLowerCase())
        .map(attendee => ({ name: attendee.displayName || '', email: attendee.email })),
      subject: `Follow-up: ${event.summary}`,
    });
    if (!draft) { emitToast({ type: 'warning', message: 'Reconnect the event account before drafting a follow-up.' }); return; }
    store.updateDraftBody(`Hi,\n\nFollowing up on ${event.summary}.\n\n`);
    store.setWorkspaceView('mail');
  }

  async function duplicateEvent(event: CalendarEvent) {
    const writableCalendar = accountCalendars.find(calendar => calendar.accountId === event.accountId && calendar.id === event.calendarId && (calendar.accessRole === 'writer' || calendar.accessRole === 'owner'))
      || accountCalendars.find(calendar => calendar.accountId === event.accountId && (calendar.accessRole === 'writer' || calendar.accessRole === 'owner'));
    if (!writableCalendar) { emitToast({ type: 'warning', message: 'No writable calendar is available for this account.' }); return; }
    try {
      const saved = await store.createCalendarEvent(calendarDuplicateInput(event, writableCalendar.id), event.accountId);
      setSelectedEvent(saved); setSelectedDate(new Date(saved.startAt)); setInitialRange(null); setFormSession(session => session + 1); setFormMode('edit');
      emitToast({ type: 'success', message: 'Copy created. Guests were not emailed.' });
    } catch (error) {
      console.error('Calendar duplicate failed:', error); emitToast({ type: 'error', message: 'Could not duplicate the event.' });
    }
  }

  async function addTravelBlock(event: CalendarEvent) {
    const durationMinutes = settings.defaultTravelTimeMinutes;
    if (durationMinutes <= 0 || event.isAllDay) return;
    const end = new Date(event.startAt);
    const start = new Date(end.getTime() - durationMinutes * 60_000);
    try {
      await store.createCalendarEvent({
        calendarId: event.calendarId,
        summary: `Travel to ${event.location || event.summary}`,
        location: event.location || null,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        attendees: [],
        conferenceProvider: 'none',
        recurrence: 'none',
        timeZone: event.timeZone,
        sendUpdates: 'none',
        transparency: 'opaque',
        visibility: event.visibility || 'default',
        reminders: { useDefault: false, overrides: [] },
        sourceThreadId: event.sourceThreadId,
        sourceMessageId: event.sourceMessageId,
      }, event.accountId);
      emitToast({ type: 'success', message: `${durationMinutes} min of travel blocked before the event.` });
    } catch (error) {
      console.error('Travel block creation failed:', error); emitToast({ type: 'error', message: 'Could not create the travel block.' });
    }
  }

  async function respondToEvent(status: CalendarAttendeeResponse) {
    if (!selectedEvent) return;
    setIsResponding(true);
    try {
      const updated = await store.respondToCalendarEvent(selectedEvent, status);
      setSelectedEvent(updated); emitToast({ type: 'success', message: `Answered ${status === 'accepted' ? 'Yes' : status === 'declined' ? 'No' : 'Maybe'}.` });
    } catch (error) {
      console.error('Calendar RSVP failed:', error); emitToast({ type: 'error', message: 'Could not update the invitation response.' });
    } finally {
      setIsResponding(false);
    }
  }

  const inspectorOpen = formMode !== null || selectedEvent !== null || icsPreview !== null;
  const selectedEventKey = selectedEvent ? calendarEventKey(selectedEvent) : null;
  const selectedCalendar = selectedEvent ? calendarFor(selectedEvent) : undefined;
  const needsConnection = store.accounts.length === 0
    || (Boolean(syncError) && accountCalendars.length === 0 && accountEvents.length === 0);

  const navigation: CalendarSidebarProps = {
    accounts: store.accounts, accountEmail, anchor, view, selectedDate, selectedEventKey, events: visibleEvents,
    invitations, calendars: accountCalendars, mutationAccount, settings, mailTasks, threads: store.threads, syncIssues, isSyncing,
    onAccountChange: changeAccountScope,
    onSelectDate: selectDate,
    onSelectEvent: event => { setAnchor(new Date(event.startAt)); openEvent(event); },
    onNavigateMonth: delta => { const next = calendarNavigationDate(anchor, 'month', delta); setAnchor(next); setSelectedDate(next); },
    onCreate: date => openCreate(date),
    onAuthorize: authorize,
    onApplyCalendarSet: applyCalendarSet,
    onCreateCalendarSet: createCalendarSet,
    onDeleteCalendarSet: deleteActiveCalendarSet,
    onToggleCalendar: toggleCalendar,
    onToggleCalendarAlerts: toggleCalendarAlerts,
    onCompleteTask: task => void completeMailTask(task),
    onSnoozeTask: task => void snoozeMailTask(task),
    onOpenThread: thread => void store.openThreadFromCalendar(thread),
    onResolveConflict: (action, strategy) => void resolveConflict(action, strategy),
  };
  const navInShell = shell.placement === 'shell' && shell.navSlot;

  return (
    <div ref={workspaceRef} className="dm-calendar-workspace" aria-label="Calendar" aria-busy={isSyncing}>
      {shell.actionSlot && createPortal(
        <button type="button" className="shell-primary" title="New event (N)" aria-label="New event" aria-keyshortcuts="N" onClick={() => openCreate(selectedDate)}>
          <Plus aria-hidden="true" /><span>New event</span><kbd aria-hidden="true">N</kbd>
        </button>,
        shell.actionSlot,
      )}
      {navInShell && createPortal(<CalendarSidebar {...navigation} />, navInShell)}
      <CalendarHeader
        anchor={anchor}
        view={view}
        weekStartsOn={settings.weekStartsOn}
        width={workspaceWidth}
        fontScale={store.settings.appearance.fontScale}
        navigation={navInShell ? undefined : close => (
          <CalendarSidebar
            {...navigation}
            onSelectDate={date => { close(); selectDate(date); }}
            onSelectEvent={event => { close(); navigation.onSelectEvent(event); }}
            onCreate={date => { close(); openCreate(date); }}
            onOpenThread={thread => { close(); navigation.onOpenThread(thread); }}
            onAuthorize={() => { close(); authorize(); }}
          />
        )}
        navigationAttention={invitations.length > 0 || syncIssues.length > 0}
        secondaryTime={secondaryTime}
        secondaryTimeZone={settings.secondaryTimeZone}
        query={query}
        searchInputRef={searchRef}
        searchResults={visibleSearchResults}
        calendars={accountCalendars}
        isSyncing={isSyncing}
        onPrevious={() => step(-1)}
        onToday={goToday}
        onNext={() => step(1)}
        onChangeView={changeView}
        onChangeQuery={setQuery}
        onSelectSearchResult={event => { setAnchor(new Date(event.startAt)); setQuery(''); openEvent(event); }}
        onRefresh={() => void refresh()}
        onImport={() => void chooseIcsImport()}
        onExport={selectedEvent ? () => exportEvent(selectedEvent) : undefined}
        onOpenSettings={openSettings}
        onCreate={shell.actionSlot ? undefined : () => openCreate(selectedDate)}
      />
      {syncError && !needsConnection && (
        <CalendarSyncBanner message={syncError} isSyncing={isSyncing} onRetry={() => void refresh()}
          onReconnect={accountEmail !== 'unified' || store.accounts.length === 1 ? authorize : undefined} />
      )}
      {conflictCount > 0 && <CalendarConflictBanner count={conflictCount} onReview={() => setIssuesOpen(true)} />}
      {issuesOpen && syncIssues.length > 0 && (
        <CalendarSyncIssuesDialog issues={syncIssues} onResolve={(action, strategy) => void resolveConflict(action, strategy)} onClose={() => setIssuesOpen(false)} />
      )}
      <div className="dm-calendar-body">
        <main className="dm-calendar-canvas" aria-label="Calendar view">
          {needsConnection ? <CalendarConnectState account={mutationAccount} onConnect={mutationAccount ? authorize : openSettings} onRetry={mutationAccount ? () => void refresh() : undefined} /> : <>
          {view === 'month' && <CalendarMonthView anchor={anchor} selectedDate={selectedDate} events={visibleEvents} calendars={accountCalendars} weekStartsOn={settings.weekStartsOn} showWeekends={settings.showWeekends} selectedEventKey={selectedEventKey} onSelectDate={selectDate} onOpenDay={openDay} onCreate={openCreate} onSelectEvent={openEvent} onMoveEvent={(event, update) => void moveEvent(event, update.startAt, update.endAt, update.startDate, update.endDate)} />}
          {(view === 'day' || view === 'week') && <CalendarTimeGrid anchor={anchor} mode={view} events={visibleEvents} calendars={accountCalendars} weekStartsOn={settings.weekStartsOn} showWeekends={settings.showWeekends} workingDays={settings.workingDays} workingHoursStart={settings.availabilityStartTime} workingHoursEnd={settings.availabilityEndTime} selectedEventKey={selectedEventKey} secondaryTimeZone={settings.secondaryTimeZone} draft={formMode === 'create' ? draftPreview : null} onSelectDate={selectDate} onOpenDay={openDay} onCreateRange={(startAt, endAt) => openCreate(new Date(startAt), { startAt, endAt })} onSelectEvent={openEvent} onMoveEvent={(event, startAt, endAt) => void moveEvent(event, startAt, endAt)} onResizeEvent={(event, endAt) => void moveEvent(event, event.startAt, endAt)} />}
          {view === 'agenda' && <CalendarAgendaView anchor={anchor} events={visibleEvents} calendars={accountCalendars} selectedEventKey={selectedEventKey} onClearSearch={query.trim() ? () => setQuery('') : undefined} onSelectDate={selectDate} onSelectEvent={openEvent} onCreate={openCreate} />}
          {(view === 'quarter' || view === 'year') && <CalendarOverviewView anchor={anchor} events={visibleEvents} mode={view} weekStartsOn={settings.weekStartsOn} onSelectDate={selectDate} onCreate={openCreate} />}
          </>}
        </main>
        {inspectorOpen && (
          <aside className="dm-calendar-inspector" data-overlay={calendarInspectorOverlays(workspaceWidth) || undefined} aria-label={formMode ? (formMode === 'edit' ? 'Edit event' : 'New event') : icsPreview ? 'Import event' : 'Event details'}>
            {icsPreview && !formMode && (
              <CalendarImportPreview preview={icsPreview} calendarId={icsCalendarId} calendars={mutationCalendars} isSaving={isSaving} onChangeCalendar={setIcsCalendarId} onClose={() => setIcsPreview(null)} onConfirm={() => void confirmIcsImport()} />
            )}
            {!formMode && !icsPreview && selectedEvent && (
              <CalendarEventDetails
                key={calendarEventKey(selectedEvent)}
                event={selectedEvent}
                calendar={selectedCalendar}
                writable={isWritable(selectedEvent)}
                isResponding={isResponding}
                isDeleting={isDeleting}
                travelTimeMinutes={settings.defaultTravelTimeMinutes}
                threads={store.threads}
                onClose={closePanel}
                onEdit={() => editEvent(selectedEvent)}
                onDuplicate={() => void duplicateEvent(selectedEvent)}
                onDelete={scope => void deleteSelectedEvent(scope)}
                onRespond={status => void respondToEvent(status)}
                onDraftFollowUp={() => draftMeetingFollowUp(selectedEvent)}
                onAddTravel={() => void addTravelBlock(selectedEvent)}
                onOpenThread={thread => void store.openThreadFromCalendar(thread)}
              />
            )}
            {formMode && <CalendarWorkspaceEventForm
              key={calendarEventFormKey(formMode, selectedEvent, formSession)}
              mode={formMode}
              event={formMode === 'edit' ? selectedEvent : null}
              selectedDate={selectedDate}
              defaultAccountId={selectedEvent?.accountId || mutationAccount}
              onSaveTemplate={saveEventTemplate}
              onPreview={setDraftPreview}
              draftSeed={draftSeed}
              initialRange={initialRange}
              isSaving={isSaving}
              onCancel={() => {
                if (formMode === 'edit' && selectedEvent) setFormMode(null);
                else closePanel();
              }}
              onClose={closePanel}
              onSubmit={submitEvent}
            />}
          </aside>
        )}
      </div>
    </div>
  );
}
