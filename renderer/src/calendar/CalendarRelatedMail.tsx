import { useMemo } from 'react';
import { ArrowUpRight, Mail } from 'lucide-react';
import type { CalendarEvent, MailThread } from '../../../shared/types';
import { CAL_FOCUS } from './calendarUi';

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
  const sourceThread = threads.find(thread => thread.accountId === event.accountId && thread.id === event.sourceThreadId) || null;
  const suggestions = useMemo(() => {
    const attendeeEmails = new Set(event.attendees.map(attendee => attendee.email.toLowerCase()));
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

  const sourceSender = sourceThread ? threadSenderLabel(sourceThread) : '';

  return (
    <section aria-labelledby={`calendar-related-${event.id}`} className="border-t border-[var(--border)] pt-3">
      <h3 id={`calendar-related-${event.id}`} className="mb-2 flex items-center gap-2 text-[calc(13px*var(--font-scale))] font-semibold text-[var(--text-primary)]">
        <Mail className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
        Related mail
      </h3>
      <div className="flex flex-col gap-1">
        {sourceThread && (
          <button
            type="button"
            onClick={() => onOpen(sourceThread)}
            title={sourceThread.subject}
            className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--row-radius)] border border-[var(--cal-accent-ring)] bg-[var(--cal-accent-tint)] px-2.5 py-2 text-left transition-opacity hover:opacity-90 ${CAL_FOCUS}`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[calc(13px*var(--font-scale))] font-semibold text-[var(--cal-accent-text)]">
                {sourceThread.subject || '(no subject)'}
              </span>
              {sourceSender && (
                <span className="block truncate text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">
                  Linked thread · {sourceSender}
                </span>
              )}
            </span>
            <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--cal-accent-text)]" strokeWidth={1.75} />
          </button>
        )}
        {suggestions.length > 0 && (
          <>
            <p className="mt-1 px-1 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">Maybe related (same people or subject)</p>
            {suggestions.map(thread => {
              const sender = threadSenderLabel(thread);
              return (
                <button
                  key={`${thread.accountId}:${thread.id}`}
                  type="button"
                  onClick={() => onOpen(thread)}
                  title={thread.subject}
                  className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--row-radius)] px-2 py-1.5 text-left transition-colors hover:bg-[var(--hover-row)] ${CAL_FOCUS}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)]">
                      {thread.subject || '(no subject)'}
                    </span>
                    {sender && (
                      <span className="block truncate text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">
                        {sender}
                      </span>
                    )}
                  </span>
                  <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.75} />
                </button>
              );
            })}
          </>
        )}
      </div>
    </section>
  );
}
