import type { MailActionLog } from '../../../shared/types';
import { Button, Dialog, Tag } from '../components/ui';
import { calendarEventWhenLabel } from './calendarDateLabels';

export type ConflictStrategy = 'local' | 'remote';

export interface CalendarSyncIssue {
  conflict: boolean;
  title: string;
  summary: string | null;
  when: string | null;
}

type Payload = Record<string, unknown>;
const record = (value: unknown): Payload => (value && typeof value === 'object' ? value as Payload : {});
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);

export function describeSyncIssue(action: MailActionLog): CalendarSyncIssue {
  let payload: Payload = {};
  try {
    payload = record(action.payloadJson ? JSON.parse(action.payloadJson) : null);
  } catch {
    // An unreadable payload is still listed, without details.
  }
  const nested = record(payload.payload);
  const input = record(payload.input ?? nested.input ?? payload.previousEvent ?? nested.previousEvent ?? payload);
  const startAt = text(input.startAt);
  const endAt = text(input.endAt);
  const conflict = payload.conflict === true;
  return {
    conflict,
    title: conflict ? 'Changed in Google Calendar too' : action.status === 'pending_sync' ? 'Waiting for connection' : 'Change not applied',
    summary: text(input.summary) || text(payload.summary),
    when: startAt && endAt
      ? calendarEventWhenLabel({ startAt, endAt, isAllDay: input.isAllDay === true, startDate: text(input.startDate), endDate: text(input.endDate) })
      : null,
  };
}

function Choices({ action, onResolve }: { action: MailActionLog; onResolve: (action: MailActionLog, strategy: ConflictStrategy) => void }) {
  return (
    <div>
      <Button size="sm" onClick={() => onResolve(action, 'remote')}>Keep Google's</Button>
      <Button size="sm" onClick={() => onResolve(action, 'local')}>Keep mine</Button>
    </div>
  );
}

interface IssuesProps {
  issues: MailActionLog[];
  onResolve: (action: MailActionLog, strategy: ConflictStrategy) => void;
}

export function CalendarSyncIssueList({ issues, onResolve }: IssuesProps) {
  return (
    <ul>
      {issues.map(action => {
        const issue = describeSyncIssue(action);
        return (
          <li key={action.id} className="cal-issue">
            <b>{issue.title}</b>
            {issue.summary && <p>{issue.summary}</p>}
            {action.failureMessage && <p>{action.failureMessage}</p>}
            {issue.conflict && <Choices action={action} onResolve={onResolve} />}
          </li>
        );
      })}
    </ul>
  );
}

export function CalendarSyncIssuesDialog({ issues, onResolve, onClose }: IssuesProps & { onClose: () => void }) {
  return (
    <Dialog title="Changes not in Google Calendar" onClose={onClose} width={500} footer={<Button onClick={onClose}>Done</Button>}>
      <p className="ui-meta mb-3">When an event changed here and in Google Calendar, choose which version to keep.</p>
      <ul className="ui-card">
        {issues.map(action => {
          const issue = describeSyncIssue(action);
          return (
            <li key={action.id} className="cal-dialog-issue">
              <div className="flex items-center gap-2">
                <b className="min-w-0 flex-1 truncate">{issue.summary || 'Calendar change'}</b>
                <Tag tone={issue.conflict ? 'warning' : 'neutral'}>{issue.title}</Tag>
              </div>
              <span className="ui-meta">{[issue.when && `Your version: ${issue.when}`, action.accountId].filter(Boolean).join(' · ')}</span>
              {action.failureMessage && <span className="ui-meta">{action.failureMessage}</span>}
              {issue.conflict && <Choices action={action} onResolve={onResolve} />}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
