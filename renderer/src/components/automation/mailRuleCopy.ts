// Words and pure helpers for the mail rule editor and its preview.
import { ruleValues } from '../../../../shared/classificationRules';
import { mailRuleMode } from '../../../../shared/mailRules';
import type { MailRuleMonitoringItem } from '../../../../shared/mailRuleSimulator';
import type { Account, MailAutomationRule, MailCategoryRule, MailCategoryRuleField, MailLabelDefinition, MailRuleAction, MailRuleActionType, MailRuleMode, MailRulesSettings } from '../../../../shared/types';

export const ALL_ACCOUNTS = 'global';

export const FIELD_LABELS: Record<MailCategoryRuleField, string> = {
  from: 'Sender',
  senderDomain: 'Sender domain',
  to: 'Recipient',
  cc: 'Cc',
  subject: 'Subject',
  systemSignal: 'Kind of mail',
};

export const OPERATION_LABELS: Record<MailCategoryRule['operation'], string> = {
  contains: 'contains',
  equals: 'is',
  startsWith: 'starts with',
  endsWith: 'ends with',
};

export const OPERATION_OPTIONS = (Object.keys(OPERATION_LABELS) as MailCategoryRule['operation'][])
  .map(value => ({ value, label: OPERATION_LABELS[value].charAt(0).toUpperCase() + OPERATION_LABELS[value].slice(1) }));

/** The signals `ruleMatches` in `shared/categoryEngine.ts` knows. */
export const SIGNAL_LABELS: Record<string, string> = {
  purchase: 'Receipt or purchase',
  automation: 'Automated notification',
  marketing: 'Promotion',
  linkedIn: 'LinkedIn',
  importantCandidate: 'Possibly important',
  unread: 'Unread',
  attachment: 'Has an attachment',
};

export const MODE_LABELS: Record<MailRuleMode, string> = { disabled: 'Off', shadow: 'Test only', active: 'On' };

/** Actions a new rule may take. Forwarding and automatic replies send mail without asking, so they are not offered. */
export type NewRuleAction = Extract<MailRuleActionType, 'archive' | 'applyLabel' | 'moveToLabel'>;
export const NEW_RULE_ACTIONS: ReadonlyArray<{ value: NewRuleAction; label: string }> = [
  { value: 'archive', label: 'Archive' },
  { value: 'applyLabel', label: 'Add label' },
  { value: 'moveToLabel', label: 'Move to label' },
];

export function sendsMail(action: Pick<MailRuleAction, 'type'>): boolean {
  return action.type === 'forward' || action.type === 'autoReply';
}

export function ruleSendsMail(rule: Pick<MailAutomationRule, 'actions'>): boolean {
  return rule.actions.some(sendsMail);
}

export function ruleScope(rule: Pick<MailAutomationRule, 'accountId'>): string {
  const scope = rule.accountId?.trim();
  return !scope || scope.toLowerCase() === ALL_ACCOUNTS ? ALL_ACCOUNTS : scope.toLowerCase();
}

export function scopeName(scope: string, accounts: readonly Account[]): string {
  if (scope === ALL_ACCOUNTS) return 'All accounts';
  return accounts.find(account => account.email.toLowerCase() === scope)?.email ?? scope;
}

export function conditionText(condition: MailCategoryRule): string {
  const values = ruleValues(condition);
  const field = FIELD_LABELS[condition.field] ?? condition.field;
  if (condition.field === 'systemSignal') {
    return `${condition.isNegated ? 'Not: ' : ''}${values.map(value => SIGNAL_LABELS[value] ?? value).join(' or ')}`;
  }
  const operation = OPERATION_LABELS[condition.operation] ?? condition.operation;
  return `${field} ${condition.isNegated ? `not (${operation})` : operation} ${values.map(value => `“${value}”`).join(' or ')}`;
}

/** Older rules were titled with raw field names ("senderDomain startsWith …"). */
export function ruleTitle(rule: MailAutomationRule): string {
  const [only] = rule.conditions;
  if (rule.conditions.length === 1 && only && rule.title === `${only.field} ${only.operation} ${only.value}`) return conditionText(only);
  return rule.title;
}

export function actionText(action: MailRuleAction, scope: string, labels: readonly MailLabelDefinition[]): string {
  const label = () => labels.find(item => item.id === action.labelId && (scope === ALL_ACCOUNTS || item.accountId.toLowerCase() === scope))?.name || action.labelId || '';
  switch (action.type) {
    case 'archive': return 'Archive';
    case 'applyLabel': return `Add label ${label()}`.trim();
    case 'moveToLabel': return `Move to ${label() || 'label'}`;
    case 'forward': return `Forward to ${action.forwardTo || 'nobody'}`;
    case 'autoReply': return 'Reply automatically';
    default: return String(action.type);
  }
}

export function createRuleId(title: string, existing: readonly Pick<MailAutomationRule, 'id'>[]): string {
  const base = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'mail-rule';
  const taken = new Set(existing.map(rule => rule.id));
  let candidate = base;
  for (let suffix = 2; taken.has(candidate); suffix += 1) candidate = `${base}-${suffix}`;
  return candidate;
}

export interface NewRuleInput {
  scope: string;
  field: MailCategoryRuleField;
  operation: MailCategoryRule['operation'];
  value: string;
  action: NewRuleAction;
  labelId: string;
  conditionId: string;
}

/** A new rule always starts in test mode. Null while something is missing. */
export function buildNewRule(input: NewRuleInput, existing: readonly MailAutomationRule[]): MailAutomationRule | null {
  const value = input.value.trim();
  if (!value || !NEW_RULE_ACTIONS.some(option => option.value === input.action)) return null;
  if (input.action !== 'archive' && (!input.labelId || input.scope === ALL_ACCOUNTS)) return null;
  const condition: MailCategoryRule = {
    id: input.conditionId,
    field: input.field,
    operation: input.field === 'systemSignal' ? 'equals' : input.operation,
    value,
    isNegated: false,
    accountId: input.scope,
  };
  const title = conditionText(condition);
  return {
    id: createRuleId(title, existing),
    title,
    isEnabled: false,
    mode: 'shadow',
    accountId: input.scope,
    matchMode: 'all',
    conditions: [condition],
    actions: [input.action === 'archive' ? { id: 'archive', type: 'archive' } : { id: input.action, type: input.action, labelId: input.labelId }],
  };
}

/**
 * Adds a rule. Mail rules are switched on with it only when that would not
 * wake up other rules that were paused while switched on.
 */
export function withNewRule(settings: MailRulesSettings, rule: MailAutomationRule): MailRulesSettings {
  const wouldWake = settings.rules.some(existing => mailRuleMode(existing) === 'active');
  return { enabled: settings.enabled || !wouldWake, rules: [...settings.rules, rule] };
}

export function monitoringText(item: MailRuleMonitoringItem | undefined): string {
  if (!item) return '';
  const parts: string[] = [];
  if (item.shadowMatchCount) parts.push(`${item.shadowMatchCount} matched in test`);
  if (item.appliedCount) parts.push(`applied ${item.appliedCount} ${item.appliedCount === 1 ? 'time' : 'times'}`);
  if (item.pendingCount) parts.push(`${item.pendingCount} pending`);
  if (item.failedCount) parts.push(`${item.failedCount} failed`);
  return parts.join(' · ');
}

export function warningText(warning: string): string {
  switch (warning) {
    case 'Action is incomplete.': return 'A rule is missing something it needs.';
    case 'Send-like actions are preview-only in this simulator.': return 'A rule sends mail. This preview sends nothing, but the rule does when it is on.';
    case 'Referenced label is missing.': return 'A rule uses a label that no longer exists.';
    case 'Action type is not supported by the simulator.': return 'A rule has an action that cannot be previewed.';
    default: return warning;
  }
}
