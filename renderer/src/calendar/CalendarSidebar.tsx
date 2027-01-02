import { useId, useMemo, useState, type ReactNode } from 'react';
import { AlarmClock, ChevronRight, Circle } from 'lucide-react';
import type { CalendarEvent, CalendarLocalTask, CalendarWorkspaceView, MailActionLog, MailThread } from '../../../shared/types';
import { calendarDateKey, pendingCalendarInvitations, startOfCalendarDay, type PendingCalendarInvitation } from '../../../shared/calendarWorkspace';
import { formatDateTime, formatDay, formatWeekdayDay } from '../../../shared/dateFormat';
import { IconButton } from '../components/ui';
import { calendarEventTimeLabel, calendarEventWhenLabel, secondaryClockLabel, timeZoneCityName } from './calendarDateLabels';
import { calendarEventColor } from './calendarEventColors';
import { calendarEventKey } from './calendarTimeLayout';
import { eventColorStyle } from './CalendarEventChip';
import { CalendarListSection, type CalendarListSectionProps } from './CalendarListSection';
import { CalendarMiniMonth } from './CalendarMiniMonth';
import { CalendarSyncIssueList, type ConflictStrategy } from './CalendarSyncIssues';
import './calendarUi';

export interface CalendarSidebarProps extends CalendarListSectionProps {
  anchor: Date;
  view?: CalendarWorkspaceView;
  selectedDate: Date;
  selectedEventKey: string | null;
  events: CalendarEvent[];
  /** Defaults to the invitations found in `events` and `threads`. */
  invitations?: PendingCalendarInvitation[];
  mailTasks: CalendarLocalTask[];
  threads: MailThread[];
  syncIssues: MailActionLog[];
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onNavigateMonth: (delta: -1 | 1) => void;
  onCreate: (date: Date) => void;
  onCompleteTask: (task: CalendarLocalTask) => void;
  onSnoozeTask: (task: CalendarLocalTask) => void;
  onOpenThread: (thread: MailThread) => void;
  onResolveConflict: (action: MailActionLog, strategy: ConflictStrategy) => void;
}

const INVITATIONS_SHOWN = 3;

function Fold({ title, count, defaultOpen = false, tone, children }: { title: string; count?: number; defaultOpen?: boolean; tone?: 'warning'; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section>
      <button type="button" className="cal-fold" aria-expanded={open} aria-controls={id} data-tone={tone} onClick={() => setOpen(!open)}>
        <ChevronRight aria-hidden="true" />
        <span>{title}</span>
        {count !== undefined && <small>{count}</small>}
      </button>
      <div id={id} hidden={!open}>{children}</div>
    </section>
  );
}

/** The calendar's navigation: in the app sidebar, or in a popover from the toolbar. */
export function CalendarSidebar(props: CalendarSidebarProps) {
  const id = useId();
  const [allInvitations, setAllInvitations] = useState(false);
  const now = new Date();
  const calendarByKey = useMemo(
    () => new Map(props.calendars.map(calendar => [`${calendar.accountId}:${calendar.id}`, calendar])),
    [props.calendars],
  );
  const invitations = useMemo(
    () => props.invitations ?? pendingCalendarInvitations(props.events, props.events, props.threads, Date.now()),
    [props.events, props.invitations, props.threads],
  );
  const upcoming = useMemo(() => {
    const threshold = startOfCalendarDay(props.selectedDate).getTime();
    const groups = new Map<string, { date: Date; events: CalendarEvent[] }>();
    props.events
      .filter(event => Date.parse(event.endAt) > threshold)
      .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt))
      .slice(0, 10)
      .forEach(event => {
        const date = new Date(Math.max(Date.parse(event.startAt), threshold));
        const key = calendarDateKey(date);
        const group = groups.get(key) || { date, events: [] };
        group.events.push(event);
        groups.set(key, group);
      });
    return Array.from(groups.values());
  }, [props.events, props.selectedDate]);
  const zones = Array.from(new Set([props.settings.secondaryTimeZone, ...(props.settings.favoriteTimeZones || [])].filter(Boolean)))
    .map(zone => ({ zone, label: secondaryClockLabel(zone, now) }))
    .filter(item => item.label);

  return (
    <div className="dm-calendar-sidebar" role="group" aria-label="Calendar navigation">
      <CalendarMiniMonth anchor={props.anchor} selectedDate={props.selectedDate} events={props.events}
        weekStartsOn={props.settings.weekStartsOn} highlightWeek={props.view === 'week'}
        onSelect={props.onSelectDate} onNavigate={props.onNavigateMonth} />

      <CalendarListSection {...props} />

      {invitations.length > 0 && (
        <section aria-labelledby={`${id}-invites`}>
          <div className="cal-nav-head"><h2 id={`${id}-invites`}>Invitations</h2></div>
          {(allInvitations ? invitations : invitations.slice(0, INVITATIONS_SHOWN)).map(invitation => {
            const isEvent = invitation.kind === 'event';
            const selected = invitation.kind === 'event' && calendarEventKey(invitation.event) === props.selectedEventKey;
            return (
              <button
                key={invitation.key}
                type="button"
                className="cal-invite"
                title={isEvent ? invitation.title : `${invitation.title} · Open the invitation in Mail`}
                aria-current={selected ? 'true' : undefined}
                onClick={() => (invitation.kind === 'event' ? props.onSelectEvent(invitation.event) : props.onOpenThread(invitation.thread))}
              >
                <b>{invitation.title}</b>
                <small>{invitation.kind === 'event' ? calendarEventWhenLabel(invitation.event, now) : `In Mail · ${formatDay(invitation.thread.lastMessageAt, now)}`}</small>
                {invitation.from && <small>from {invitation.from}</small>}
              </button>
            );
          })}
          {invitations.length > INVITATIONS_SHOWN && (
            <button type="button" className="ui-link cal-nav-more" aria-expanded={allInvitations} onClick={() => setAllInvitations(!allInvitations)}>
              {allInvitations ? 'Show fewer' : `Show ${invitations.length - INVITATIONS_SHOWN} more`}
            </button>
          )}
        </section>
      )}

      <div className="cal-folds">
        {props.syncIssues.length > 0 && (
          <Fold title="Not synced" count={props.syncIssues.length} defaultOpen tone="warning">
            <CalendarSyncIssueList issues={props.syncIssues} onResolve={props.onResolveConflict} />
          </Fold>
        )}

        {props.mailTasks.length > 0 && (
          <Fold title="Mail to follow up" count={props.mailTasks.length} defaultOpen>
            <ul>
              {props.mailTasks.slice(0, 8).map(task => {
                const thread = props.threads.find(item => item.accountId === task.accountId && item.id === task.threadId);
                return (
                  <li key={task.id} className="cal-task">
                    <IconButton icon={Circle} size="sm" label={`Mark done: ${task.title}`} title="Mark done" onClick={() => props.onCompleteTask(task)} />
                    <button type="button" className="cal-task-open" disabled={!thread} title={task.title} onClick={() => thread && props.onOpenThread(thread)}>
                      <span>
                        <b>{task.title}</b>
                        <small>{formatDateTime(task.dueAt, now)} · {task.source === 'threadReminder' ? 'Snoozed' : 'Follow-up'}</small>
                      </span>
                    </button>
                    <IconButton icon={AlarmClock} size="sm" className="cal-reveal" label={`Snooze ${task.title} until tomorrow`}
                      title="Snooze until tomorrow 09:00" onClick={() => props.onSnoozeTask(task)} />
                  </li>
                );
              })}
            </ul>
          </Fold>
        )}

        {zones.length > 0 && (
          <Fold title="World clock" defaultOpen>
            <ul>
              {zones.map(({ zone, label }) => (
                <li key={zone} className="cal-clock" title={zone}>
                  <span>{timeZoneCityName(zone)}</span>
                  <span>{label?.split(' ')[0]}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}

        <Fold title="Up next">
          {upcoming.length === 0 ? (
            <p className="cal-nav-note">
              Nothing scheduled from {formatDay(props.selectedDate, now)}.{' '}
              <button type="button" className="ui-link" onClick={() => props.onCreate(props.selectedDate)}>New event</button>
            </p>
          ) : upcoming.map(group => (
            <div key={calendarDateKey(group.date)}>
              <h3 className="cal-nav-sub">{formatWeekdayDay(group.date, now)}</h3>
              <ul>
                {group.events.map(event => {
                  const calendar = calendarByKey.get(`${event.accountId}:${event.calendarId}`);
                  const key = calendarEventKey(event);
                  const title = event.summary || '(No title)';
                  return (
                    <li key={key}>
                      <button type="button" className="cal-next" onClick={() => props.onSelectEvent(event)}
                        title={[title, calendar?.summary].filter(Boolean).join(' · ')}
                        aria-current={key === props.selectedEventKey ? 'true' : undefined}>
                        <i className="cal-dot" aria-hidden="true" style={eventColorStyle(calendarEventColor(event, calendar))} />
                        <span>
                          <b>{title}</b>
                          <small>{calendarEventTimeLabel(event, now)}{props.accountEmail === 'unified' && calendar ? ` · ${calendar.summary}` : ''}</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </Fold>
      </div>
    </div>
  );
}
