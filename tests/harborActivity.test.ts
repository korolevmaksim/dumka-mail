import { describe, expect, it } from 'vitest';
import { activityKey, activityOwner, activitySubject, describeActivity, describePermissions, isNotableActivity, type ActivitySources } from '../renderer/src/lib/mailActivity';
import type { Draft, MailActionLog, MailThread } from '../shared/types';

const now = Date.parse('2026-03-01T10:00:00Z');
const sendAt = new Date(now + 60000).toISOString();
const action: MailActionLog = {
  id: 'm', accountId: 'me@example.com', createdAt: new Date(now).toISOString(),
  status: 'pending_sync', kind: 'send', scheduledAt: sendAt, payloadJson: JSON.stringify({ sendAt }),
};

describe('activity and sync status', () => {
  it('distinguishes scheduled and undo windows from unsent changes', () => {
    expect(describeActivity(action, now)).toMatchObject({ status: 'Scheduled', waiting: false, date: sendAt });
    expect(describeActivity({ ...action, payloadJson: JSON.stringify({ sendAt, undoSend: true }) }, now))
      .toMatchObject({ status: 'Undo window', waiting: false });
    expect(describeActivity(action, now + 60000)).toMatchObject({ status: 'Waiting for Gmail', waiting: true });
    expect(describeActivity({ ...action, status: 'failed' }, now)).toMatchObject({ status: 'Stopped', waiting: false });
    expect(describeActivity({ ...action, payloadJson: 'invalid' }, now).waiting).toBe(true);
  });

  it('does not imply an archive completed, or attribute rule changes to the model', () => {
    const rule: MailActionLog = { ...action, kind: 'markDone',
      payloadJson: JSON.stringify({ auto: true, provenance: { origin: 'senderRule' } }) };
    expect(describeActivity(rule, now)).toMatchObject({ actor: 'Sender rule', waiting: true });
    expect(describeActivity(rule, now).title).not.toBe('Archived');
    expect(describeActivity({ ...rule, status: 'completed' }, now)).toMatchObject({ title: 'Archived', waiting: false });
  });
});

describe('activity page', () => {
  const entry = (over: Partial<MailActionLog>, payload: object = {}): MailActionLog => ({
    id: 'x', accountId: 'me@example.com', threadId: 't', kind: 'markDone', status: 'completed',
    createdAt: new Date(now).toISOString(), payloadJson: JSON.stringify(payload), ...over,
  });
  const thread = { id: 't', accountId: 'me@example.com', subject: 'Roof repair', labelIds: ['INBOX'], lastMessageAt: '2026-02-01T00:00:00Z' } as MailThread;
  const sources: ActivitySources = { threads: new Map([[activityKey('me@example.com', 't'), thread]]), drafts: [], events: [], labels: [] };

  it('uses plain words', () => {
    expect(describeActivity(entry({ kind: 'muteThread' }), now).title).toBe('Muted');
    expect(describeActivity(entry({ kind: 'setReminder' }), now).title).toBe('Snoozed');
    expect(describeActivity(entry({ kind: 'moveToTrash', status: 'failed' }), now).title).toBe('Move to Trash');
  });

  it('separates automatic actions from the person\'s own', () => {
    expect(activityOwner(entry({}, { auto: true, provenance: { origin: 'senderRule' } }))).toBe('auto');
    expect(activityOwner(entry({}, { source: 'mailRule', ruleTitle: 'Bills' }))).toBe('auto');
    expect(describeActivity(entry({}, { source: 'mailRule', ruleTitle: 'Bills' }), now).actor).toBe('Rule “Bills”');
    expect(activityOwner(entry({}, { provenance: { origin: 'aiAssistant' } }))).toBe('you');
    expect(isNotableActivity(entry({ kind: 'markRead' }, { auto: true }))).toBe(false);
    expect(isNotableActivity(entry({ kind: 'markRead', status: 'failed' }, { auto: true }))).toBe(true);
  });

  it('resolves the subject from the conversation or the payload', () => {
    expect(activitySubject(entry({}), sources)).toMatchObject({ subject: 'Roof repair', thread });
    expect(activitySubject(entry({ kind: 'createCalendarEvent', threadId: null }, { summary: 'Lunch' }), sources).subject).toBe('Lunch');
    expect(activitySubject(entry({ accountId: 'other@example.com' }), sources).subject).toBe('');
    expect(activitySubject(entry({ kind: 'setReminder' }, { reminderAt: new Date(2026, 2, 3, 9).toISOString() }), sources, new Date(now)).detail).toBe('until Mar 3, 09:00');
  });

  it('does not credit a new message to the conversation that was open', () => {
    expect(activitySubject(entry({ kind: 'send' }), sources)).toMatchObject({ subject: '', thread: null });
    const draft = { id: 'd', subject: 'Hello', to: [{ name: 'Ann', email: 'a@x.test' }], threadId: null } as unknown as Draft;
    expect(activitySubject(entry({ kind: 'send', draftId: 'd' }), { ...sources, drafts: [draft] })).toMatchObject({ subject: 'Hello', detail: 'to Ann', thread: null });
  });

  it('describes permissions per account', () => {
    const rule = { id: 'r', senderEmail: 'n@x.test', action: 'archive', enabled: true, createdAt: '', confirmations: 3, bringBacks: 0 };
    const settings = (o: object) => ({ accountOverrides: { 'me@example.com': o } }) as never;
    const say = (o: object, hasAI = true, drafts = false) => describePermissions(settings(o), 'me@example.com', { hasAI, drafts });
    expect(say({ modelMayReadMail: false, backgroundSorting: true, agentAutonomy: 'prepare' })).toBe('AI has no access. Sorted on this Mac. No automatic archiving.');
    expect(say({ modelMayReadMail: true, backgroundSorting: false, agentAutonomy: 'prepareAndRules', senderRules: [rule] })).toBe('AI reads mail only when you ask. 1 rule active.');
    expect(say({ modelMayReadMail: true, backgroundSorting: true }, true, true)).toContain('prepares drafts');
    expect(say({ modelMayReadMail: true, backgroundSorting: true }, false)).toContain('not set up');
  });
});
