import { getSenderRules, getSenderSections, resolveAccountSetting, type AccountSettingsSource } from '../../../shared/accountSettings';
import { groupLabelForDecision } from '../../../shared/inboxGroups';
import { normalizeSenderEmail, senderRuleStatus, type SenderRuleStatus } from '../../../shared/senderRules';
import { findSenderSection, senderSectionAvailability } from '../../../shared/senderSections';
import type { MailThread, SenderSection } from '../../../shared/types';

const RULE_TEXT: Record<SenderRuleStatus, string> = {
  active: 'Archived on arrival',
  paused: 'Archive rule paused: rules are off for this account',
  off: 'Archive rule is off',
  autoDisabled: 'Archive rule stopped after you brought mail back',
};

export interface SenderSorting {
  text: string;
  /** A standing choice exists for this sender. */
  custom: boolean;
  section: SenderSection | null;
  /** A conversation from this sender that a new choice can be based on. */
  sample: MailThread | null;
}

export function senderSorting(settings: AccountSettingsSource, accountId: string, email: string, threads: readonly MailThread[]): SenderSorting {
  const sender = normalizeSenderEmail(email);
  const account = accountId.trim().toLowerCase();
  const sample = threads.find(thread => thread.accountId.toLowerCase() === account
    && normalizeSenderEmail(thread.senderEmail) === sender && senderSectionAvailability(thread, thread.accountId) === 'available') ?? null;
  const section = findSenderSection(getSenderSections(settings, accountId), sender);
  if (section) return { text: `Always in ${groupLabelForDecision(section.section)}`, custom: true, section, sample };
  const rule = getSenderRules(settings, accountId).find(item => normalizeSenderEmail(item.senderEmail) === sender);
  if (rule) {
    const status = senderRuleStatus(rule, resolveAccountSetting(settings, accountId, 'agentAutonomy').value);
    return { text: RULE_TEXT[status], custom: true, section: null, sample };
  }
  return { text: 'Sorted automatically', custom: false, section: null, sample };
}
