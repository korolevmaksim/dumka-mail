// Plain words for per-account settings, sender rules and sender groups.
import { formatDay } from '../../../../shared/dateFormat';
import { INBOX_GROUP_LABELS } from '../../../../shared/inboxGroups';
import { mailRuleMode } from '../../../../shared/mailRules';
import { SENDER_RULE_AUTO_DISABLE_BRING_BACKS, SENDER_RULE_OFFER_THRESHOLD, type SenderRuleStatus } from '../../../../shared/senderRules';
import { senderSectionDescription } from '../../../../shared/senderSections';
import type { AccountNotificationMode, AISettings, AgentAutonomy, ComposeAfterSend, ComposeSignatureSettings, MailRulesSettings, SenderRule, SenderSectionTarget } from '../../../../shared/types';
import { resolveAccountEntry } from './embeddingAccountKeys';
import { countLabel } from './settingsValues';
import type { SettingOption } from './tabs/settingsCopy';

export const AFTER_SEND_OPTIONS: Array<SettingOption<ComposeAfterSend>> = [
  { value: 'archive', label: 'Archive the conversation', summary: 'The conversation leaves the inbox' },
  { value: 'keep', label: 'Keep in inbox', summary: 'The conversation stays in the inbox' },
];

export const NOTIFICATION_OPTIONS: Array<SettingOption<AccountNotificationMode>> = [
  { value: 'people', label: 'People and invitations', summary: 'Mail from people, invitations and security notices' },
  { value: 'all', label: 'All new mail', summary: 'New mail in the inbox, except newsletters and automated mail' },
  { value: 'none', label: 'Nothing', summary: 'No notifications for new mail' },
];

export const AUTONOMY_TITLE = 'Run sender rules automatically';

export function autonomyState(autonomy: AgentAutonomy): string {
  return autonomy === 'prepareAndRules'
    ? `Sender rules you approved archive new mail from ${INBOX_GROUP_LABELS.lowPriority}.`
    : 'Sender rules are paused and archive nothing.';
}

/** `sendingRules`: an active mail rule forwards or replies, so a blanket "nothing is sent" would be untrue. */
export function autonomyPromise(sendingRules = false): string {
  const promise = 'They never archive mail from people, invitations or security notices, and never send, unsubscribe, answer invitations or delete.';
  return sendingRules ? `${promise} One of your mail rules is set to send mail.` : promise;
}

export function autonomyCopy(autonomy: AgentAutonomy, sendingRules = false): string {
  return `${autonomyState(autonomy)} ${autonomyPromise(sendingRules)}`;
}

export function hasActiveSendingRule(mailRules: MailRulesSettings | undefined, accountId?: string): boolean {
  if (!mailRules?.enabled) return false;
  return mailRules.rules.some(rule => {
    const scope = (rule.accountId || 'global').toLowerCase();
    if (accountId && scope !== 'global' && scope !== accountId.toLowerCase()) return false;
    return mailRuleMode(rule) === 'active' && rule.actions.some(action => action.type === 'forward' || action.type === 'autoReply');
  });
}

export function aiAccessCopy(allowed: boolean, relatedSearch = false): string {
  if (allowed) return 'Mail from this account can be sent to your AI provider';
  // Related search has its own switch and provider (`main/agentic.ts`).
  return relatedSearch
    ? 'No summaries, drafts or AI sorting. Related search is still on and sends mail to its own provider'
    : 'Mail from this account is never sent to an AI provider';
}

export function relatedSearchOn(ai: Pick<AISettings, 'semanticSearchEnabled' | 'semanticSearchEnabledByAccount' | 'embeddings' | 'embeddingsByAccount'>, accountId: string): boolean {
  const on = resolveAccountEntry(ai.semanticSearchEnabledByAccount, accountId) ?? ai.semanticSearchEnabled;
  const embeddings = resolveAccountEntry(ai.embeddingsByAccount, accountId) || ai.embeddings;
  return on === true && Boolean(embeddings?.model?.trim());
}

export function sinceLabel(iso: string, now: Date = new Date()): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time) || time === 0) return 'Since an earlier version';
  return `Since ${formatDay(time, now)}`;
}

export const SENDER_RULES_EMPTY = `No sender rules yet. Choose “Always archive this sender” on a conversation in ${INBOX_GROUP_LABELS.lowPriority}, or wait for the offer after you archive ${SENDER_RULE_OFFER_THRESHOLD} of their conversations.`;

export const SENDER_GROUPS_EMPTY = 'No senders yet. Choose a group for a sender from their contact card, or when you move one of their conversations.';

export function senderRulesSummary(rules: readonly SenderRule[], autonomy: AgentAutonomy): string {
  if (rules.length === 0) return 'No sender rules yet';
  if (autonomy !== 'prepareAndRules') return `${countLabel(rules.length, 'rule')} paused`;
  const active = rules.filter(rule => rule.enabled).length;
  const off = rules.length - active;
  return `${countLabel(active, 'sender')} archived on arrival${off > 0 ? `, ${off} off` : ''}`;
}

export const SENDER_RULE_STATUS_LABELS: Record<SenderRuleStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  off: 'Off',
  autoDisabled: `Turned off after you brought mail back ${SENDER_RULE_AUTO_DISABLE_BRING_BACKS} times`,
};

export function senderRuleDetail(rule: SenderRule, confirmations: number, now: Date = new Date()): string {
  const parts = ['Archive on arrival', sinceLabel(rule.createdAt, now)];
  if (confirmations > 0) parts.push(`you archived ${countLabel(confirmations, 'conversation')}`);
  if (rule.bringBacks > 0 && !rule.autoDisabledAt) parts.push(`brought back ${countLabel(rule.bringBacks, 'time')}`);
  return parts.join(' · ');
}

export function senderGroupCopy(target: SenderSectionTarget): string {
  return senderSectionDescription(target);
}

export function senderGroupsSummary(count: number): string {
  return count === 0 ? 'No senders yet' : `${countLabel(count, 'sender')} always sorted your way`;
}

export function signatureSummary(signature: ComposeSignatureSettings | undefined, fallbackPlain: string, fallbackHtml = ''): string {
  const plain = (signature?.signaturePlain ?? fallbackPlain).trim();
  if (plain) return plain.split('\n').map(line => line.trim()).filter(Boolean).join(' · ');
  return (signature?.signatureHtml ?? fallbackHtml).trim() ? 'Formatted signature' : 'No signature';
}
