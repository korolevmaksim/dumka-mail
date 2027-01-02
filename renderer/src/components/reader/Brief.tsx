// What matters in the conversation, above its messages: the AI summary, a
// deadline, what is asked, proposed times and extracted facts. Absent when
// there is nothing to add.
import { useMemo, type ReactNode } from 'react';
import { ListChecks } from 'lucide-react';
import { formatDateTime } from '../../../../shared/dateFormat';
import type { Decision, MailMessage, MailThread } from '../../../../shared/types';
import { FactsPanel } from './facts/FactsPanel';
import { threadFacts, type ThreadFacts } from './facts/mentions';
import type { QuickReplyFlow } from './reply/useQuickReply';
import { SourceLink, type SourceHandlers } from './source/SourceLink';
import { useHoldRecord } from './time/holdRecords';
import { ProposedSlots } from './time/ProposedSlots';
import { TimePlanner } from './time/TimePlanner';

export const BRIEF_ID = 'reader-brief';
const NO_FACTS: ThreadFacts = { facts: [], hidden: 0, unread: 0, severalDays: false };
const ASKS_SHOWN = 4;

interface BriefProps extends SourceHandlers {
  thread: MailThread;
  messages: readonly MailMessage[];
  decision: Decision;
  flow: QuickReplyFlow;
  summary?: ReactNode;
  planning: boolean;
  onPlanningChange: (open: boolean) => void;
}

export function Brief({ thread, messages, decision, flow, summary, planning, onPlanningChange, onSource, onPreview }: BriefProps) {
  const { requests, slots, message } = flow;
  const held = useHoldRecord(thread.accountId, thread.id);
  const messageId = message?.id ?? null;
  const { deadline } = requests;

  const asks = useMemo(() => {
    if (requests.listed.length > 1) return requests.listed;
    const shown = new Set([deadline?.quote, ...slots.map(slot => slot.quote)]);
    const open = requests.items.map(item => item.quote).filter(quote => !shown.has(quote));
    // One question is plain from the message itself.
    return open.length > 1 ? open : [];
  }, [deadline, requests, slots]);

  const noisy = decision === 'clear' || decision === 'unsubscribe' || Boolean(thread.signals?.isBulk || thread.signals?.hasCalendarInvite)
    || thread.labelIds.some(label => /^(?:SPAM|TRASH)$/i.test(label));
  const facts = useMemo(() => {
    if (noisy) return NO_FACTS;
    const found = threadFacts(messages);
    const shown = new Set([deadline?.quote, ...slots.map(slot => slot.quote)]);
    const rest = found.facts.filter(fact => fact.messageId !== messageId || !shown.has(fact.quote));
    return { ...found, facts: rest, severalDays: new Set(rest.flatMap(fact => fact.days)).size > 1 };
  }, [deadline, messageId, messages, noisy, slots]);

  const hasTime = Boolean(deadline || held || planning);
  const hasFacts = Boolean(message) && (hasTime || slots.length > 0 || asks.length > 0 || facts.facts.length > 0);
  if (!summary && !hasFacts) return null;
  const source = { onSource, onPreview };
  const more = Math.max(0, asks.length - ASKS_SHOWN) + (requests.listed.length > 1 ? 0 : requests.more);

  return (
    <section id={BRIEF_ID} tabIndex={-1} className="reader-brief print-hidden" data-ai={summary ? '' : undefined}
      aria-label="At a glance" data-email-search-skip="">
      {summary}
      {hasFacts && messageId && (
        <div className="reader-brief-facts">
          {hasTime && (
            <TimePlanner thread={thread} messageId={messageId} deadline={deadline} open={planning} onOpenChange={onPlanningChange} {...source} />
          )}
          {asks.length > 0 && (
            <div className="reader-fact reader-fact-top" role="group" aria-label="Asked in this message" data-reader-questions>
              <ListChecks aria-hidden="true" />
              <div className="reader-asks">
                {asks.slice(0, ASKS_SHOWN).map(quote => (
                  <SourceLink key={quote} messageId={messageId} quote={quote} {...source} className="ui-chip reader-ask" title={quote}>
                    <span className="truncate">{quote}</span>
                  </SourceLink>
                ))}
                {more > 0 && <span className="ui-meta">+{more} more</span>}
              </div>
            </div>
          )}
          {slots.length > 0 && (
            <ProposedSlots thread={thread} slots={slots} {...source}
              onAnswer={flow.unsafe || flow.scheduled ? undefined : text => { onPreview?.(messageId, null); flow.answer(text); }} />
          )}
          <FactsPanel found={facts} {...source} />
          {flow.scheduled?.sendAt && (hasTime || slots.length > 0 || asks.length > 0) && (
            <p className="ui-meta reader-brief-note">A reply is already scheduled for {formatDateTime(flow.scheduled.sendAt)}.</p>
          )}
        </div>
      )}
    </section>
  );
}
