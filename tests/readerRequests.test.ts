import { describe, expect, it } from 'vitest';
import { amountMentions, dateMentions, deadlineIn, threadFacts, timeMentions } from '../renderer/src/components/reader/facts/mentions';
import { answerableRequests, choicesFor, messageRequests } from '../renderer/src/components/reader/reply/requests';
import { blockText, sentences, type TextNodeLike } from '../renderer/src/components/reader/source/messageText';
import { hasQuote, locateQuote, segmentQuotes } from '../renderer/src/components/reader/source/quoteLocator';
import { scrollTopFor, windowStartFor } from '../renderer/src/components/reader/source/sourceFocus';
import type { MailMessage, MailThread } from '../shared/types';

const ACCOUNT = 'me@example.test';
// A Friday.
const SENT = new Date(2027, 0, 1, 10, 42);

function message(bodyPlain: string, patch: Partial<MailMessage> = {}): MailMessage {
  return {
    id: 'm1', threadId: 't1', accountId: ACCOUNT, senderName: 'Jo Park', senderEmail: 'jo@example.test', subject: 'Plan',
    snippet: '', receivedAt: SENT.toISOString(), labelIds: ['INBOX'], hasAttachments: false, isUnread: false,
    to: [{ name: '', email: ACCOUNT }], cc: [], bcc: [], bodyPlain, attachments: [], ...patch,
  };
}
const thread = { accountId: ACCOUNT, labelIds: ['INBOX'] } as Pick<MailThread, 'accountId' | 'signals' | 'labelIds'>;
const quotes = (text: string) => messageRequests(message(text)).items.map(item => item.quote);

describe('questions of a message', () => {
  it('finds questions and requests word for word, and the deadline in them', () => {
    const found = messageRequests(message(
      'Hi Alex,\n\nLegal cleared the changes. Can you confirm Friday, January 15 by 3 pm today? Noon was too early.\n\nWho will tell the pilot customers?\n\nPlease send me the signed copy.\n\nThanks,\nJo',
    ));
    expect(found.items.map(item => item.quote)).toEqual([
      'Can you confirm Friday, January 15 by 3 pm today?',
      'Who will tell the pilot customers?',
      'Please send me the signed copy.',
    ]);
    expect(found.deadline).toMatchObject({ phrase: 'by 3 pm today', timeStated: true });
    expect(found.deadline?.at).toEqual(new Date(2027, 0, 1, 15, 0));
  });

  it('leaves out pleasantries, boilerplate and quoted mail', () => {
    expect(quotes('Hi Alex,\n\nHow are you? Please find the report attached. Let me know if you have any questions. Any questions?')).toEqual([]);
    expect(quotes('Yes, that works.\n\nOn Thu, Dec 31, 2026 at 9:00 AM Alex <me@example.test> wrote:\n> Could you send the plan?')).toEqual([]);
  });

  it('offers yes and no only where they answer the question', () => {
    expect(choicesFor('Can you join on Monday?').map(choice => choice.id)).toEqual(['yes', 'no', 'needTime']);
    expect(choicesFor('Do you prefer red or blue?').map(choice => choice.id)).toEqual(['needTime']);
    expect(choicesFor('Would you mind waiting?').map(choice => choice.id)).toEqual(['needTime']);
    expect(choicesFor('Who will call them?').map(choice => choice.id)).toEqual(['iWill', 'askWho', 'needTime']);
  });

  it('asks nothing about own, routine, bulk or spam mail', () => {
    const asked = message('Can you join on Monday?');
    expect(answerableRequests(thread, asked, 'reply').items).toHaveLength(1);
    expect(answerableRequests(thread, message(asked.bodyPlain!, { senderEmail: ACCOUNT }), 'reply').items).toEqual([]);
    expect(answerableRequests(thread, asked, 'automated').items).toEqual([]);
    expect(answerableRequests({ ...thread, labelIds: ['SPAM'] }, asked, 'reply').items).toEqual([]);
    expect(answerableRequests({ ...thread, signals: { isBulk: true } as MailThread['signals'] }, asked, 'reply').items).toEqual([]);
  });

  it('keeps a sentence whole across soft wraps and abbreviations', () => {
    expect(sentences('Could you send\nthe file by 3 p.m. today? See No. 4 first.')).toEqual(['Could you send the file by 3 p.m. today?', 'See No. 4 first.']);
  });

  it('reads visible blocks of formatted mail without the quoted part', () => {
    const text = (nodeValue: string): TextNodeLike => ({ nodeType: 3, nodeValue, childNodes: [] });
    const element = (tagName: string, childNodes: TextNodeLike[], attributes: Record<string, string> = {}): TextNodeLike => (
      { nodeType: 1, tagName, childNodes, getAttribute: name => attributes[name] ?? null }
    );
    const body = element('BODY', [
      element('P', [text('Can you '), element('B', [text('join')]), text('?')]),
      element('P', [text('hidden?')], { style: 'display: none' }),
      element('DIV', [text('Old question?')], { class: 'gmail_quote' }),
    ]);
    expect(blockText(body)).toBe('Can you join?');
  });
});

describe('dates, times and amounts', () => {
  it('says what the text leaves open instead of guessing', () => {
    expect(dateMentions('on 03/04/2027', SENT)[0]).toMatchObject({ day: null, notes: ['Day and month order is not stated'] });
    expect(dateMentions('on January 15', SENT)[0]).toMatchObject({ day: new Date(2027, 0, 15), notes: ['Year not stated; read as 2027'] });
    expect(dateMentions('Monday, January 15', SENT)[0].notes.join()).toContain('is not a Monday');
    expect(dateMentions('next Tuesday', SENT)[0].day).toBeNull();
    expect(dateMentions('February 30', SENT)).toEqual([]);
    expect(dateMentions('we may 5 times', SENT)).toEqual([]);
  });

  it('reads times and amounts as written', () => {
    expect(timeMentions('at 3 pm or 15:30')).toMatchObject([{ text: '3 pm', hours: 15, minutes: 0 }, { text: '15:30', hours: 15, minutes: 30 }]);
    expect(amountMentions('It costs $1,200 or 90 EUR.').map(item => item.text)).toEqual(['$1,200', '90 EUR']);
  });

  it('does not turn a named time zone into a local moment', () => {
    expect(deadlineIn('Please reply by 5 pm EST today.', SENT)).toMatchObject({ zoneStated: true });
    expect(deadlineIn('The report by John on Friday is good.', SENT)).toBeNull();
  });

  it('points every fact at its message and sentence, newest first', () => {
    const facts = threadFacts([
      message('Friday at noon works.', { id: 'old' }),
      message('Noon was too early. Let us take January 15 and January 18.', { id: 'new' }),
    ]);
    expect(facts.facts[0]).toMatchObject({ messageId: 'new' });
    expect(facts.facts.at(-1)).toMatchObject({ messageId: 'old', quote: 'Friday at noon works.' });
    expect(facts.severalDays).toBe(true);
  });
});

describe('exact source', () => {
  it('covers the characters on screen, across text nodes and soft wraps', () => {
    expect(locateQuote(['Hi. Can you ', 'join', ' us? Bye'], 'Can you join us?')).toEqual({ startPart: 0, startOffset: 4, endPart: 2, endOffset: 4 });
    expect(segmentQuotes('A. Can you\njoin? B.', ['Can you join?'])).toEqual([
      { text: 'A. ', quote: -1 }, { text: 'Can you\njoin?', quote: 0 }, { text: ' B.', quote: -1 },
    ]);
    expect(hasQuote('Something else', 'Can you join?')).toBe(false);
  });

  it('renders a requested earlier message and leaves the window alone otherwise', () => {
    expect(windowStartFor(7, 2)).toBe(2);
    expect(windowStartFor(7, 9)).toBe(7);
    expect(windowStartFor(7, -1)).toBe(7);
  });

  it('scrolls only when the target is out of view', () => {
    const pane = { scrollTop: 100, top: 50, height: 400 };
    expect(scrollTopFor(pane, { top: 150, height: 20 })).toBe(100);
    expect(scrollTopFor(pane, { top: 950, height: 20 })).toBe(900);
    expect(scrollTopFor(pane, { top: -400, height: 900 })).toBe(0);
  });
});
