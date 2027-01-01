// The questions of the newest message in the sender's words, with the few
// answers that invent nothing.
import { useEffect, useRef, useState } from 'react';
import { Check, CornerUpLeft } from 'lucide-react';
import { formatDateTime } from '../../../../../shared/dateFormat';
import type { Answer } from './answers';
import type { MessageRequest } from './requests';
import type { AnswerReply } from './useAnswerReply';

export function questionElementId(requestId: string): string {
  return `reader-question-${requestId}`;
}

interface QuestionRowProps {
  request: MessageRequest;
  answer: Answer | undefined;
  current: boolean;
  locked: boolean;
  onAnswer: (answer: Answer | null) => void;
  onSource: () => void;
}

function QuestionRow({ request, answer, current, locked, onAnswer, onSource }: QuestionRowProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [focusInput, setFocusInput] = useState(false);
  const writing = answer?.kind === 'custom';
  useEffect(() => {
    if (!writing || !focusInput) return;
    input.current?.focus();
    setFocusInput(false);
  }, [focusInput, writing]);

  return (
    <li id={questionElementId(request.id)} tabIndex={-1} className="reader-question" data-current={current ? '' : undefined} data-reader-question>
      <button type="button" className="reader-question-text" onClick={onSource} title="Show where this is written">
        <span>{request.quote}</span>
        <CornerUpLeft aria-hidden="true" />
      </button>
      {!locked && (
        <div className="reader-actions" role="group" aria-label={`Answer: ${request.quote}`}>
          {request.choices.map(choice => {
            const pressed = answer?.kind === 'choice' && answer.id === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                className="reader-choice"
                aria-pressed={pressed}
                title={`Writes “${choice.text}”`}
                onClick={() => onAnswer(pressed ? null : { kind: 'choice', id: choice.id, text: choice.text })}
              >
                {pressed && <Check aria-hidden="true" />}{choice.label}
              </button>
            );
          })}
          <button
            type="button"
            className="reader-choice"
            aria-pressed={writing}
            onClick={() => {
              if (!writing) setFocusInput(true);
              // Start from the chosen answer, so changing a word does not mean retyping it.
              onAnswer(writing ? null : { kind: 'custom', text: answer?.kind === 'choice' ? answer.text : '' });
            }}
          >
            Write
          </button>
          <button
            type="button"
            className="reader-skip"
            aria-pressed={answer?.kind === 'skip'}
            onClick={() => onAnswer(answer?.kind === 'skip' ? null : { kind: 'skip' })}
          >
            {answer?.kind === 'skip' ? 'Skipped' : 'Skip'}
          </button>
        </div>
      )}
      {!locked && writing && (
        <textarea
          ref={input}
          className="reader-answer"
          rows={2}
          aria-label={`Your answer to: ${request.quote}`}
          placeholder="Your answer"
          value={answer.text}
          onChange={event => onAnswer({ kind: 'custom', text: event.target.value })}
        />
      )}
    </li>
  );
}

interface QuestionsPanelProps {
  flow: AnswerReply;
  currentId: string | null;
  onSource: (request: MessageRequest) => void;
}

export function QuestionsPanel({ flow, currentId, onSource }: QuestionsPanelProps) {
  const { requests, state, locked, unsafe, draftOpen, savedDraft, scheduled } = flow;
  const notice = unsafe
    ? 'This message has a safety warning, so quick answers are off. Check the sender before you reply.'
    : draftOpen
      ? 'Your reply is open below.'
      : savedDraft
        ? 'You already have a draft for this conversation. Resume it to continue.'
        : null;
  return (
    <div data-reader-questions>
      <ul className="reader-questions">
        {requests.items.map(request => (
          <QuestionRow
            key={request.id}
            request={request}
            answer={state.answers[request.id]}
            current={currentId === request.id}
            locked={locked || state.handedOff}
            onAnswer={answer => flow.answer(request.id, answer)}
            onSource={() => onSource(request)}
          />
        ))}
      </ul>
      {requests.more > 0 && (
        <p className="reader-note">{requests.more} more {requests.more === 1 ? 'question' : 'questions'} in the message {requests.more === 1 ? 'is' : 'are'} not listed here.</p>
      )}
      {scheduled?.sendAt && (
        <p className="reader-note">A reply is already scheduled for {formatDateTime(scheduled.sendAt)}.</p>
      )}
      {notice && <p className="reader-note" role="status">{notice}</p>}
      {!notice && state.handedOff && (
        <p className="reader-note" role="status">
          These answers already went into a reply.{' '}
          <button type="button" className="reader-link" onClick={flow.reopen}>Answer again</button>
        </p>
      )}
    </div>
  );
}
