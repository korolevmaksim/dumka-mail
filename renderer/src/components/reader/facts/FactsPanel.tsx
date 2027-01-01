// Dates, times and amounts of the conversation, each with the sentence it is in.
import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { formatDateTime } from '../../../../../shared/dateFormat';
import type { MailMessage } from '../../../../../shared/types';
import { threadFacts } from './mentions';

interface FactsPanelProps {
  id: string;
  messages: readonly MailMessage[];
  onSource: (messageId: string, quote: string) => void;
}

export function FactsPanel({ id, messages, onSource }: FactsPanelProps) {
  const { facts, hidden, unread, severalDays } = useMemo(() => threadFacts(messages), [messages]);
  return (
    <section id={id} className="reader-facts" aria-label="Facts in this conversation" data-reader-facts>
      {facts.length === 0 && <p className="reader-note">No dates, times or amounts were found in {messages.length === 1 ? 'this message' : 'these messages'}.</p>}
      {severalDays && <p className="reader-uncertain">More than one date is mentioned. Check which one applies.</p>}
      {facts.length > 0 && (
        <ul>
          {facts.map(fact => (
            <li key={fact.id}>
              <button type="button" onClick={() => onSource(fact.messageId, fact.quote)} title="Show where this is written">
                <span>
                  <strong>{fact.values.join(' · ')}</strong>
                  <q>{fact.quote}</q>
                  <small>{fact.sender} · {formatDateTime(fact.sentAt)}</small>
                  {fact.notes.length > 0 && <small className="reader-uncertain">Not certain: {fact.notes.join('. ')}.</small>}
                </span>
                <ArrowRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(hidden > 0 || unread > 0) && (
        <p className="reader-note">
          {hidden > 0 && `${hidden} more ${hidden === 1 ? 'sentence is' : 'sentences are'} not listed. `}
          {unread > 0 && `${unread} older ${unread === 1 ? 'message was' : 'messages were'} not checked.`}
        </p>
      )}
    </section>
  );
}
