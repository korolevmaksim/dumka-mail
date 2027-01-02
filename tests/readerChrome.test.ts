import { describe, expect, it } from 'vitest';
import { draftPreview, replyPrompt } from '../renderer/src/lib/replyDockState';
import { isNoReplyAddress, placementDetail, placementSource, primaryAction } from '../renderer/src/lib/threadHeader';
import { initiallyExpanded } from '../renderer/src/lib/threadMessageWindow';
import { SENDER_SECTION_REASON } from '../shared/decision';
import { replySendLabels } from '../shared/sendFlow';

describe('reader chrome', () => {
  it('says who sorted a conversation', () => {
    const placement = { reason: 'Newsletter' };
    expect(placementSource({ source: 'model', reason: 'x' }, placement)).toBe('Sorted by AI');
    expect(placementSource({ source: 'user', reason: '' }, placement)).toBe('Moved by you');
    expect(placementSource({ source: 'user', reason: SENDER_SECTION_REASON }, placement)).toBe(SENDER_SECTION_REASON);
    expect(placementSource({ source: 'rule', reason: 'Newsletter' }, placement)).toBe('Newsletter');
    expect(placementDetail({ source: 'model', reason: 'Newsletter', protected: true }, placement)).toBe('Sorted by AI · Newsletter · Protected from bulk actions');
  });

  it('picks the main action for where the conversation is', () => {
    const now = new Date('2027-01-10T10:00:00Z');
    const of = (labelIds: string[], view: Parameters<typeof primaryAction>[1], reminderAt?: string) => primaryAction({ labelIds, reminderAt }, view, now);
    expect(of(['INBOX'], 'inbox')).toBe('archive');
    expect(of(['SENT'], 'sent')).toBe('moveToInbox');
    expect(of(['SPAM'], 'inbox')).toBe('notSpam');
    expect(of(['TRASH'], 'trash')).toBe('restore');
    expect(of(['Label_1'], 'muted')).toBe('unmute');
    expect(of(['INBOX'], 'later', '2027-01-11T10:00:00Z')).toBe('unsnooze');
  });

  it('recognises addresses nobody reads', () => {
    for (const email of ['noreply@x.test', 'no-reply@x.test', 'comments-noreply@x.test', 'do_not_reply@x.test', 'mailer-daemon@x.test']) expect(isNoReplyAddress(email)).toBe(true);
    for (const email of ['info@x.test', 'nora.reply@x.test', 'hello@noreply.test']) expect(isNoReplyAddress(email)).toBe(false);
  });

  it('opens the newest and recent unread messages', () => {
    const list = [true, false, true, false, false].map((isUnread, index) => ({ id: String(index), isUnread }));
    expect([...initiallyExpanded(list)]).toEqual(['2', '4']);
  });

  it('words the collapsed reply field', () => {
    expect(replyPrompt([])).toBe('Reply…');
    expect(replyPrompt(['Ann', 'Bo'])).toBe('Reply to Ann and Bo…');
    expect(replyPrompt(['Ann', 'Bo', 'Cy'])).toBe('Reply to Ann and 2 others…');
    expect(draftPreview('Sounds good.\n\nAlex Morgan\n\nOn Jan 2, 2027, Jo wrote:\n> Hi', 'Alex Morgan')).toBe('Sounds good.');
  });

  it('offers archiving with a send only inside the inbox', () => {
    expect(replySendLabels('archive', ['INBOX'])).toMatchObject({ primary: 'Send and archive', alternate: 'Send only' });
    expect(replySendLabels('keep', ['INBOX'])).toMatchObject({ primary: 'Send', alternate: 'Send and archive' });
    expect(replySendLabels('archive', ['SENT'])).toMatchObject({ primary: 'Send', alternate: null });
  });
});
