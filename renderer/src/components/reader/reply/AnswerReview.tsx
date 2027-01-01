// What would go out, before it becomes a draft: every recipient, the text with
// the signature, and what was left out.
import type { Recipient } from '../../../../../shared/types';
import type { AnswerReply } from './useAnswerReply';

export const REVIEW_ID = 'reader-answer-review';

function People({ label, people }: { label: string; people: Recipient[] }) {
  if (people.length === 0) return null;
  return (
    <p className="reader-review-people">
      <strong>{label}</strong>{' '}
      {people.map(person => (person.name && person.name !== person.email ? `${person.name} <${person.email}>` : person.email)).join(', ')}
    </p>
  );
}

export function AnswerReview({ flow }: { flow: AnswerReply }) {
  const { recipients, others, replyAll, alwaysReplyAll, previewText, progress } = flow;
  return (
    <section id={REVIEW_ID} tabIndex={-1} className="reader-review" aria-label="Review your reply" data-reply-review>
      <People label="To" people={recipients.to} />
      <People label="Cc" people={recipients.cc} />
      {others > 0 && (
        alwaysReplyAll
          ? <p className="reader-note">Replies go to everyone because “Default to Reply All” is on.</p>
          : (
            <label className="reader-review-all">
              <input type="checkbox" checked={replyAll} onChange={event => flow.setReplyAll(event.target.checked)} />
              Reply to everyone ({others} more)
            </label>
          )
      )}
      <div className="reader-review-text">{previewText}</div>
      <p className="reader-note">
        {progress.skipped > 0 && `${progress.skipped} skipped ${progress.skipped === 1 ? 'question is' : 'questions are'} not mentioned. `}
        Nothing is sent from here. “Edit draft” opens this text in the editor.
      </p>
      <div className="reader-actions">
        <button type="button" className="reader-choice" onClick={() => flow.setReviewing(false)}>Change answers</button>
        <button type="button" className="reader-skip" onClick={flow.discard}>Clear answers</button>
      </div>
    </section>
  );
}
