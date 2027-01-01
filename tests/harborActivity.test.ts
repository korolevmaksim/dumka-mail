import { describe, expect, it } from 'vitest';
import { describeActivity } from '../renderer/src/lib/mailActivity';
import type { MailActionLog } from '../shared/types';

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
