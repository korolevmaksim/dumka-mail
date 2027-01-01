// Everything Dumka adds under the newest message: the stated deadline, the
// questions to answer, the facts behind them and why the conversation is here.
import { useEffect, useId, useState } from 'react';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import type { MailMessage, MailThread, ThreadDecision } from '../../../../shared/types';
import { HarborWave } from '../mailbox/HarborWave';
import { decisionAttribution } from '../mailbox/decisionAttribution';
import { FactsPanel } from './facts/FactsPanel';
import { AnswerReview } from './reply/AnswerReview';
import { QuestionsPanel } from './reply/QuestionsPanel';
import type { MessageRequest } from './reply/requests';
import type { AnswerReply } from './reply/useAnswerReply';
import { TimePlanner } from './time/TimePlanner';

interface AssistPanelProps {
  thread: MailThread;
  messages: readonly MailMessage[];
  flow: AnswerReply;
  decision: ThreadDecision | null;
  currentQuestion: string | null;
  planning: boolean;
  onPlanningChange: (open: boolean) => void;
  onQuestionSource: (request: MessageRequest) => void;
  onSource: (messageId: string, quote: string) => void;
  /** Opens "Move to another section"; absent where sections do not apply. */
  onMove?: () => void;
}

export function AssistPanel({
  thread, messages, flow, decision, currentQuestion, planning, onPlanningChange, onQuestionSource, onSource, onMove,
}: AssistPanelProps) {
  const factsId = useId();
  const [factsOpen, setFactsOpen] = useState(false);
  const [explained, setExplained] = useState(false);
  const count = flow.requests.items.length + flow.requests.more;
  const attribution = decision ? decisionAttribution(decision) : null;
  useEffect(() => {
    setFactsOpen(false);
    setExplained(false);
  }, [thread.accountId, thread.id]);

  const factsToggle = (
    <button
      type="button"
      className="reader-link"
      aria-expanded={factsOpen}
      aria-controls={factsOpen ? factsId : undefined}
      onClick={() => setFactsOpen(open => !open)}
      data-reader-facts-toggle
    >
      Check facts <ChevronDown aria-hidden="true" />
    </button>
  );
  const facts = factsOpen && <FactsPanel id={factsId} messages={messages} onSource={onSource} />;
  const reason = attribution && (onMove ? (
    <button type="button" className="reader-quiet" onClick={onMove} title={`${attribution.tooltip}. Move to another section`} data-reader-decision>
      {attribution.badge} · {attribution.reason} <ChevronDown aria-hidden="true" />
    </button>
  ) : (
    <span className="reader-quiet" title={attribution.tooltip} data-reader-decision>{attribution.badge} · {attribution.reason}</span>
  ));

  return (
    <div className="reader-assist print-hidden">
      <TimePlanner
        thread={thread}
        messageId={flow.message?.id ?? null}
        deadline={flow.requests.deadline}
        open={planning}
        onOpenChange={onPlanningChange}
        onSource={onSource}
      />
      {count > 0 && (
        <section aria-label="Questions in this message">
          <div className="reader-assist-head">
            <HarborWave className="reader-wave" />
            <h2>Dumka <span aria-hidden="true">·</span> {count} {count === 1 ? 'question' : 'questions'}</h2>
            {factsToggle}
            <button
              type="button"
              className="reader-icon"
              aria-expanded={explained}
              aria-label="How questions and facts are found"
              title="How questions and facts are found"
              onClick={() => setExplained(open => !open)}
            >
              <ShieldCheck aria-hidden="true" />
            </button>
          </div>
          {explained && (
            <p className="reader-explained">
              Questions, dates and amounts are found by matching text on this computer. No model is used and nothing is sent, so some may be missed.
              Open the source to check the original wording.
            </p>
          )}
          {facts}
          <QuestionsPanel flow={flow} currentId={currentQuestion} onSource={onQuestionSource} />
          {flow.state.reviewing && !flow.locked && flow.previewText && <AnswerReview flow={flow} />}
        </section>
      )}
      <div className="reader-foot">
        {reason}
        {count === 0 && factsToggle}
      </div>
      {count === 0 && facts}
    </div>
  );
}
