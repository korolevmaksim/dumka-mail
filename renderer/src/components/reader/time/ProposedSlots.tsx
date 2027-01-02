// Times the sender proposes, checked against the account's calendar. Accept
// and Decline only fill the reply editor.
import { useMemo } from 'react';
import { CalendarClock, CornerDownRight } from 'lucide-react';
import { formatDuration, formatTimeRange } from '../../../../../shared/dateFormat';
import type { MailThread } from '../../../../../shared/types';
import { showSchedule } from '../../../lib/shellState';
import { Button, IconButton } from '../../ui';
import { slotLabel, slotReply, type ProposedSlot } from '../facts/slots';
import { previewProps, type SourceHandlers } from '../source/SourceLink';
import { daysAround, slotAvailability } from './slotAvailability';
import { useCalendarRange } from './useCalendarRange';

interface ProposedSlotsProps extends SourceHandlers {
  thread: MailThread;
  slots: readonly ProposedSlot[];
  /** Absent when a reply cannot be filled in. */
  onAnswer?: (text: string) => void;
}

export function ProposedSlots({ thread, slots, onAnswer, onSource, onPreview }: ProposedSlotsProps) {
  const range = useMemo(() => daysAround(slots), [slots]);
  const calendar = useCalendarRange(thread.accountId, range);
  const checking = calendar.connected === true && !calendar.loaded && !calendar.failed;

  return (
    <div className="reader-fact reader-fact-top" role="group" aria-label="Proposed times" data-reader-slots>
      <CalendarClock aria-hidden="true" />
      <ul className="reader-slots">
        {slots.map(slot => {
          const label = slotLabel(slot);
          const state = slotAvailability(calendar.events, calendar.loaded, slot.start, slot.end);
          const assumed = slot.endStated ? '' : ` No end time given; checked for ${formatDuration((slot.end.getTime() - slot.start.getTime()) / 60_000)}.`;
          const show = () => {
            onPreview?.(slot.messageId, null);
            showSchedule(slot.start.toISOString(), { startAt: slot.start.toISOString(), endAt: slot.end.toISOString(), title: thread.subject, accountId: thread.accountId });
          };
          const answer = (accept: boolean, quiet: boolean) => onAnswer && (
            <Button size="sm" variant={quiet ? 'ghost' : 'secondary'} aria-label={`${accept ? 'Accept' : 'Decline'} ${label}`}
              title={`Fill in a reply: “${slotReply(slot, accept)}”`} onClick={() => onAnswer(slotReply(slot, accept))}
              data-slot-answer={accept ? 'accept' : 'decline'}>
              {accept ? 'Accept' : 'Decline'}
            </Button>
          );
          return (
            <li key={slot.id} className="reader-slot" data-availability={state.status} {...previewProps(slot.messageId, slot.quote, onPreview)}>
              <button type="button" className="reader-source-link reader-slot-time" title="Show this day in the side panel" onClick={show}>{label}</button>
              <span className="reader-slot-state" title={state.status === 'unknown' ? undefined : `From your calendar.${assumed}`}>
                {state.status === 'free' && 'You’re free'}
                {state.status === 'busy' && (
                  <span title={state.event.isAllDay ? 'All day' : formatTimeRange(state.event.startAt, state.event.endAt)}>
                    Busy · {state.event.summary.trim() || 'An event'}{state.more > 0 && ` +${state.more}`}
                  </span>
                )}
                {checking && <span className="ui-meta">Checking calendar…</span>}
              </span>
              <span className="reader-slot-actions">
                <IconButton icon={CornerDownRight} size="sm" label="Show where this is written" className="reader-slot-source"
                  onClick={() => onSource(slot.messageId, slot.quote)} />
                {state.status === 'busy' ? <>{answer(true, true)}{answer(false, false)}</> : <>{answer(false, true)}{answer(true, false)}</>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
