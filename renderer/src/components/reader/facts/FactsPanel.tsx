// Dates, times and amounts of the conversation, each with the sentence it is in.
import { useId, useState } from 'react';
import { ChevronDown, ScanText } from 'lucide-react';
import { formatDateTime } from '../../../../../shared/dateFormat';
import { previewProps, type SourceHandlers } from '../source/SourceLink';
import type { ThreadFacts } from './mentions';

const PREVIEW = 3;

export function FactsPanel({ found, onSource, onPreview }: SourceHandlers & { found: ThreadFacts }) {
  const { facts, hidden, unread, severalDays } = found;
  const [open, setOpen] = useState(false);
  const id = useId();
  if (facts.length === 0) return null;
  const total = facts.length + hidden;
  const values = [...new Set(facts.flatMap(fact => fact.values))];
  return (
    <section className="reader-fact-group" aria-label="Dates and amounts in this conversation">
      <button type="button" className="reader-fact reader-facts-toggle" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(value => !value)} data-reader-facts-toggle
        title="Found by matching text on this computer. AI is not used, so some may be missed.">
        <ScanText aria-hidden="true" />
        <span className="reader-fact-main">
          <span className="reader-facts-title">{total === 1 ? '1 date or amount' : `${total} dates and amounts`}</span>
          {!open && <span className="ui-meta truncate">{values.slice(0, PREVIEW).join(' · ')}{values.length > PREVIEW && ' …'}</span>}
        </span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="reader-facts" data-reader-facts>
          {severalDays && <p className="reader-uncertain">More than one date is mentioned. Check which one applies.</p>}
          <ul>
            {facts.map(fact => (
              <li key={fact.id}>
                <button type="button" onClick={() => onSource(fact.messageId, fact.quote)} title="Show where this is written"
                  {...previewProps(fact.messageId, fact.quote, onPreview)}>
                  <span className="reader-fact-values"><strong>{fact.values.join(' · ')}</strong><span className="ui-meta">{fact.sender} · {formatDateTime(fact.sentAt)}</span></span>
                  <q>{fact.quote}</q>
                  {fact.notes.length > 0 && <span className="reader-uncertain">Not certain: {fact.notes.join('. ')}.</span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="ui-meta">
            {hidden > 0 && `${hidden} more ${hidden === 1 ? 'sentence is' : 'sentences are'} not listed. `}
            {unread > 0 && `${unread} older ${unread === 1 ? 'message was' : 'messages were'} not checked. `}
            Found by matching text on this computer, without AI.
          </p>
        </div>
      )}
    </section>
  );
}
