import { describe, expect, it } from 'vitest';
import {
  ALL_ACCOUNTS, NEW_RULE_ACTIONS, actionText, buildNewRule, conditionText, ruleSendsMail, ruleTitle, warningText, withNewRule, type NewRuleInput,
} from '../renderer/src/components/automation/mailRuleCopy';
import { autonomyCopy, hasActiveSendingRule, senderGroupCopy, senderRulesSummary, sinceLabel, signatureSummary } from '../renderer/src/components/settings/accountCopy';
import { clampNumber, hoursLabel, normalizeClock, presetOptions } from '../renderer/src/components/settings/settingsValues';
import { wrappedTabIndex } from '../renderer/src/components/settings/useSettingsFocus';
import { reasoningFields } from '../renderer/src/components/settings/aiCredentials';
import { INBOX_GROUP_LABELS, groupLabelForDecision } from '../shared/inboxGroups';
import { simulateMailRule } from '../shared/mailRuleSimulator';
import type { MailAutomationRule, SenderRule, SenderSectionTarget } from '../shared/types';

const input: NewRuleInput = { scope: ALL_ACCOUNTS, field: 'from', operation: 'contains', value: ' news@example.com ', action: 'archive', labelId: '', conditionId: 'c1' };
const forward: MailAutomationRule = {
  id: 'f', title: 'Forward', isEnabled: true, mode: 'active', accountId: 'a@example.com', matchMode: 'all',
  conditions: [{ id: 'c', field: 'subject', operation: 'contains', value: 'x', isNegated: false }],
  actions: [{ id: 'forward', type: 'forward', forwardTo: 'b@example.com' }],
};

describe('mail rule editor', () => {
  it('creates rules in test mode', () => {
    const rule = buildNewRule(input, []);
    expect(rule).toMatchObject({ mode: 'shadow', isEnabled: false, title: 'Sender contains “news@example.com”' });
    expect(buildNewRule(input, rule ? [rule] : [])?.id).toBe(`${rule?.id}-2`);
  });

  it('offers no action that sends mail', () => {
    expect(NEW_RULE_ACTIONS.map(option => option.value)).toEqual(['archive', 'applyLabel', 'moveToLabel']);
    expect(buildNewRule({ ...input, action: 'forward' as NewRuleInput['action'], scope: 'a@example.com', labelId: 'L' }, [])).toBeNull();
  });

  it('needs a value, and an account and label for label actions', () => {
    expect(buildNewRule({ ...input, value: ' ' }, [])).toBeNull();
    expect(buildNewRule({ ...input, action: 'applyLabel', labelId: 'L1' }, [])).toBeNull();
    expect(buildNewRule({ ...input, scope: 'a@example.com', action: 'applyLabel' }, [])).toBeNull();
    expect(buildNewRule({ ...input, scope: 'a@example.com', action: 'moveToLabel', labelId: 'L1' }, [])?.actions[0]).toEqual({ id: 'moveToLabel', type: 'moveToLabel', labelId: 'L1' });
  });

  it('does not wake paused rules by adding a new one', () => {
    const rule = buildNewRule(input, []);
    if (!rule) throw new Error('rule expected');
    expect(withNewRule({ enabled: false, rules: [] }, rule).enabled).toBe(true);
    expect(withNewRule({ enabled: false, rules: [forward] }, rule).enabled).toBe(false);
    expect(withNewRule({ enabled: true, rules: [forward] }, rule).enabled).toBe(true);
  });

  it('describes rules in plain words', () => {
    const old: MailAutomationRule = { ...forward, title: 'senderDomain startsWith acme', conditions: [{ id: 'c', field: 'senderDomain', operation: 'startsWith', value: 'acme', isNegated: false }] };
    expect(ruleTitle(old)).toBe('Sender domain starts with “acme”');
    expect(ruleTitle(forward)).toBe('Forward');
    expect(conditionText({ id: 'c', field: 'systemSignal', operation: 'equals', value: 'purchase', isNegated: false })).toBe('Receipt or purchase');
    expect(actionText(forward.actions[0], ALL_ACCOUNTS, [])).toBe('Forward to b@example.com');
    expect(ruleSendsMail(forward)).toBe(true);
  });

  it('rewrites the warnings the simulator produces', () => {
    const thread = { id: 't', accountId: 'a@example.com', subject: 'x', senderEmail: 's@example.com', senderNames: [], labelIds: [], lastMessageAt: '' } as unknown as Parameters<typeof simulateMailRule>[0]['threads'][number];
    const rule: MailAutomationRule = { ...forward, actions: [...forward.actions, { id: 'l', type: 'applyLabel', labelId: 'gone' }, { id: 'm', type: 'applyLabel' }] };
    const { warnings } = simulateMailRule({ rule, threads: [thread] });
    expect(warnings).toHaveLength(3);
    for (const warning of warnings) expect(warningText(warning)).not.toBe(warning);
  });
});

describe('account copy', () => {
  const rule: SenderRule = { id: 'r', senderEmail: 's@example.com', action: 'archive', enabled: true, createdAt: '2026-11-12T10:00:00', confirmations: 3, bringBacks: 0 };

  it('describes the autonomy state that is chosen', () => {
    expect(autonomyCopy('prepare')).toMatch(/^Sender rules are paused/);
    expect(autonomyCopy('prepareAndRules')).toMatch(/^Sender rules you approved archive/);
    expect(autonomyCopy('prepare')).not.toMatch(/agent|prepare/i);
  });

  it('mentions mail rules that send', () => {
    expect(hasActiveSendingRule({ enabled: true, rules: [forward] }, 'a@example.com')).toBe(true);
    expect(hasActiveSendingRule({ enabled: true, rules: [forward] }, 'other@example.com')).toBe(false);
    expect(hasActiveSendingRule({ enabled: false, rules: [forward] })).toBe(false);
    expect(hasActiveSendingRule({ enabled: true, rules: [{ ...forward, mode: 'shadow' }] })).toBe(false);
    expect(autonomyCopy('prepare', true)).toContain('mail rules is set to send mail');
  });

  it('names sender groups with the inbox group names', () => {
    for (const target of ['people', 'read', 'later', 'automated', 'clear'] as SenderSectionTarget[]) {
      expect(senderGroupCopy(target)).toContain(groupLabelForDecision(target));
      expect(senderGroupCopy(target)).not.toMatch(/Later|Clear|Automated|section/);
    }
    expect(senderGroupCopy('clear')).toBe(`Always in ${INBOX_GROUP_LABELS.lowPriority}`);
  });

  it('summarises rules, dates and signatures', () => {
    expect(senderRulesSummary([rule], 'prepare')).toBe('1 rule paused');
    expect(senderRulesSummary([rule, { ...rule, id: 'o', enabled: false }], 'prepareAndRules')).toBe('1 sender archived on arrival, 1 off');
    expect(sinceLabel(rule.createdAt, new Date('2026-12-01'))).toBe('Since Nov 12');
    expect(sinceLabel('')).toBe('Since an earlier version');
    expect(signatureSummary(undefined, 'Alex\n\nNorthwind')).toBe('Alex · Northwind');
    expect(signatureSummary(undefined, '', '<b>x</b>')).toBe('Formatted signature');
  });
});

describe('settings values', () => {
  it('reads 24-hour times', () => {
    expect(normalizeClock('9:05')).toBe('09:05');
    expect(normalizeClock('2230')).toBe('22:30');
    expect(normalizeClock('8')).toBe('08:00');
    expect(normalizeClock('24:00')).toBeNull();
    expect(normalizeClock('10pm')).toBeNull();
  });

  it('clamps numbers and keeps custom presets', () => {
    expect(clampNumber('99', 1, 50, 12)).toBe(50);
    expect(clampNumber('', 1, 50, 12)).toBe(12);
    expect(presetOptions([1, 3], 2, String).map(option => option.value)).toEqual([1, 2, 3]);
    expect([hoursLabel(12), hoursLabel(48), hoursLabel(168)]).toEqual(['12 hours', '2 days', '1 week']);
  });

  it('wraps Tab at both ends only', () => {
    expect(wrappedTabIndex(2, 3, false)).toBe(0);
    expect(wrappedTabIndex(0, 3, true)).toBe(2);
    expect(wrappedTabIndex(1, 3, false)).toBeNull();
    expect(wrappedTabIndex(-1, 3, false)).toBe(0);
    expect(wrappedTabIndex(0, 0, false)).toBeNull();
  });

  it('shows the second reasoning choice only when it applies', () => {
    expect(reasoningFields('deepSeek', {})).toHaveLength(1);
    expect(reasoningFields('deepSeek', { DEEPSEEK_THINKING: 'enabled' })).toHaveLength(2);
  });
});
