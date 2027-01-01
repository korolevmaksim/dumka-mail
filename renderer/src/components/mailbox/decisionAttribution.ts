import type { Decision, ThreadDecision, ThreadDecisionSource } from '../../../../shared/types';

export type AttributionBadgeLabel = 'AI' | 'Rule' | 'You';

export interface DecisionAttribution {
  source: ThreadDecisionSource;
  badge: AttributionBadgeLabel;
  /** Short truthful reason to show on the row and in tooltips. */
  reason: string;
  /** True when `decision.reason` itself carried explicit text (e.g. model reason, sender section, security notice). */
  hasExplicitReason: boolean;
  /** Full truthful tooltip combining source, reason and protection state. */
  tooltip: string;
  /** Screen-reader phrase naming both who sorted the conversation and why. */
  srLabel: string;
}

const RULE_FALLBACK_REASON: Record<Decision, string> = {
  people: 'From a person',
  event: 'Calendar invitation',
  read: 'Local rule',
  automated: 'Automated mail',
  clear: 'Bulk or mailing list',
  unsubscribe: 'Mailing list',
  later: 'Local rule',
  reply: 'Local rule',
};

const MODEL_FALLBACK_REASON: Record<Decision, string> = {
  reply: 'Needs a reply',
  read: 'To read',
  event: 'Invitation',
  later: 'Suggested for later',
  clear: 'Routine mail',
  unsubscribe: 'Mailing list',
  people: 'From a person',
  automated: 'Automated mail',
};

export function attributionBadgeLabel(source: ThreadDecisionSource): AttributionBadgeLabel {
  switch (source) {
    case 'model':
      return 'AI';
    case 'user':
      return 'You';
    case 'rule':
      return 'Rule';
  }
}

/**
 * Maps a resolved `ThreadDecision` to truthful Harbor attribution (`Rule`, `AI`, or `You`)
 * and a concise, honest reason. Never claims a rule or manual move came from AI.
 */
export function decisionAttribution(
  decision: Pick<ThreadDecision, 'decision' | 'reason' | 'source' | 'protected'>,
): DecisionAttribution {
  const badge = attributionBadgeLabel(decision.source);
  const explicit = decision.reason.trim();
  const reason = explicit || (
    decision.source === 'user'
      ? 'Moved here by you'
      : decision.source === 'model'
        ? MODEL_FALLBACK_REASON[decision.decision]
        : RULE_FALLBACK_REASON[decision.decision]
  );

  const sourcePhrase = decision.source === 'model'
    ? 'sorted by AI'
    : decision.source === 'user'
      ? 'sorted by you'
      : 'sorted by rule';

  const protectedSuffix = decision.protected ? ' · Protected from bulk actions' : '';

  return {
    source: decision.source,
    badge,
    reason,
    hasExplicitReason: explicit.length > 0,
    tooltip: `${badge} · ${reason}${protectedSuffix}`,
    srLabel: `${sourcePhrase}: ${reason}${decision.protected ? ', protected from bulk actions' : ''}`,
  };
}
