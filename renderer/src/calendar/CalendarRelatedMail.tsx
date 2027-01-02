import { useId, useMemo } from 'react';
import type { CalendarEvent, MailThread } from '../../../shared/types';
import { Avatar } from '../components/ui';

interface CalendarRelatedMailProps {
  event: CalendarEvent;
  threads: MailThread[];
  onOpen: (thread: MailThread) => void;
}

const STOP_WORDS = new Set(['about', 'and', 'for', 'from', 'meeting', 're', 'sync', 'the', 'with']);

function subjectTokens(value: string): Set<string> {
  return new Set(value.toLowerCase().split(/[^a-z0-9]+/)
    .filter(token => token.length >= 4 && !STOP_WORDS.has(token)));
}

function participantEmails(thread: MailThread): string[] {
  return [thread.senderEmail, ...(thread.to || []).map(recipient => recipient.email), ...(thread.cc || []).map(recipient => recipient.email)]
    .map(email => email.toLowerCase());
}

function threadSenderLabel(thread: MailThread): string {
  return thread.senderNames.filter(Boolean).join(', ') || thread.senderEmail;
}

export function CalendarRelatedMail({ event, threads, onOpen }: CalendarRelatedMailProps) {
  const id = useId();
  const sourceThread = threads.find(thread => thread.accountId === event.accountId && thread.id === event.sourceThreadId) || null;
  const suggestions = useMemo(() => {
    const attendeeEmails = new Set(event.attendees.map(attendee => attendee.email.toLowerCase()));
    // The person's own address is on every conversation and relates nothing.
    attendeeEmails.delete(event.accountId.toLowerCase());
    const eventTokens = subjectTokens(event.summary);
    return threads
      .filter(thread => thread.accountId === event.accountId && thread.id !== sourceThread?.id)
      .map(thread => {
        const participantMatch = participantEmails(thread).some(email => attendeeEmails.has(email));
        const threadTokens = subjectTokens(thread.subject);
        const subjectMatch = [...eventTokens].some(token => threadTokens.has(token));
        const daysApart = Math.abs(Date.parse(thread.lastMessageAt) - Date.parse(event.startAt)) / 86_400_000;
        return { thread, score: (participantMatch ? 2 : 0) + (subjectMatch ? 2 : 0) + (daysApart <= 30 ? 1 : 0) };
      })
      .filter(candidate => candidate.score >= 3)
      .sort((left, right) => right.score - left.score || Date.parse(right.thread.lastMessageAt) - Date.parse(left.thread.lastMessageAt))
      .slice(0, 3)
      .map(candidate => candidate.thread);
  }, [event, sourceThread?.id, threads]);

  if (!sourceThread && suggestions.length === 0) return null;

  const row = (thread: MailThread, linked: boolean) => {
    const sender = threadSenderLabel(thread);
    return (
      <button key={`${thread.accountId}:${thread.id}`} type="button" className="cal-mail" data-linked={linked || undefined}
        onClick={() => onOpen(thread)} title={thread.subject}>
        <Avatar name={thread.senderNames.find(Boolean) || thread.senderEmail} seed={thread.senderEmail} size={26} />
        <span>
          <b>{thread.subject || '(No subject)'}</b>
          {(linked || sender) && <small>{linked ? ['Linked conversation', sender].filter(Boolean).join(' · ') : sender}</small>}
        </span>
      </button>
    );
  };

  return (
    <section className="cal-section" aria-labelledby={id}>
      <div className="cal-section-head"><h3 id={id} className="ui-label">Related mail</h3></div>
      {sourceThread && row(sourceThread, true)}
      {suggestions.length > 0 && (
        <>
          <p className="ui-meta mb-1.5">Maybe related (same people or subject)</p>
          {suggestions.map(thread => row(thread, false))}
        </>
      )}
    </section>
  );
}
