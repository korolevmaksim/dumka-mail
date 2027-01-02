import { useId, useState } from 'react';
import { Check, CircleDashed, CircleHelp, X, type LucideIcon } from 'lucide-react';
import type { CalendarAttendeeResponse, CalendarEvent } from '../../../shared/types';
import { Avatar } from '../components/ui';
import { calendarEventGuests, calendarParticipantDisplayName } from './calendarParticipants';

interface CalendarEventParticipantsProps {
  event: CalendarEvent;
  onEmailAll?: () => void;
}

// Shape as well as colour, and the word for screen readers and the tooltip.
const RESPONSES: Record<CalendarAttendeeResponse, { label: string; icon: LucideIcon }> = {
  accepted: { label: 'Going', icon: Check },
  declined: { label: 'Not going', icon: X },
  tentative: { label: 'Maybe', icon: CircleHelp },
  needsAction: { label: 'No answer', icon: CircleDashed },
};

const SHOWN = 5;

export function CalendarEventParticipants({ event, onEmailAll }: CalendarEventParticipantsProps) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const participants = calendarEventGuests(event);
  if (participants.length === 0) return null;
  const visible = expanded ? participants : participants.slice(0, SHOWN);

  return (
    <section className="cal-section" aria-labelledby={id}>
      <div className="cal-section-head">
        <h3 id={id} className="ui-label">{participants.length} participants</h3>
        {onEmailAll && <button type="button" className="ui-link" title="Write a follow-up to everyone" onClick={onEmailAll}>Email all</button>}
      </div>
      <ul>
        {visible.map(participant => {
          const name = calendarParticipantDisplayName(participant);
          const status = participant.responseStatus;
          const response = status ? RESPONSES[status] : null;
          const detail = [participant.isOrganizer ? 'Organizer' : null, participant.optional ? 'Optional' : null, participant.displayName ? participant.email : null]
            .filter(Boolean).join(' · ');
          return (
            <li key={participant.email.toLowerCase()} className="cal-person">
              <Avatar name={name} seed={participant.email} size={28} />
              <span title={participant.email}>
                <span className="cal-person-name"><b>{name}</b>{participant.isSelf && <em>(you)</em>}</span>
                {detail && <small>{detail}</small>}
              </span>
              {response && status && (
                <span className="cal-answer" data-status={status} title={response.label}>
                  {(status === 'declined' || status === 'tentative') && <span aria-hidden="true">{response.label}</span>}
                  <response.icon aria-hidden="true" />
                  <span className="sr-only">{response.label}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {participants.length > SHOWN && (
        <button type="button" className="ui-link mt-1" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer' : `Show ${participants.length - SHOWN} more`}
        </button>
      )}
    </section>
  );
}
