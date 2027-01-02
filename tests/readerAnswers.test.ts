import { describe, expect, it } from 'vitest';
import { firstName, greeting, quickReplies } from '../renderer/src/components/reader/reply/answers';
import { messageRequests } from '../renderer/src/components/reader/reply/requests';

// Monday.
const SENT = new Date(2027, 0, 11, 10);
const replies = (bodyPlain: string) => quickReplies('Jo Park', messageRequests({ id: 'm1', receivedAt: SENT.toISOString(), bodyPlain, snippet: '' }), SENT);

describe('quick replies', () => {
  it('answer the one question directly', () => {
    const found = replies('Can you join us for lunch?');
    expect(found.map(reply => reply.id)).toEqual(['yes', 'no', 'needTime']);
    expect(found[0].body).toBe('Hi Jo,\n\nYes, that works for me.');
  });

  it('put the answer under its question when several are asked', () => {
    const found = replies('What changed?\n\nCan you join us for lunch?');
    expect(found[0].body).toBe('Hi Jo,\n\n> Can you join us for lunch?\nYes, that works for me.');
    expect(found.at(-1)?.body).not.toContain('>');
  });

  it('name the deadline of a request', () => {
    expect(replies('Please send the numbers by Wednesday.')[0]).toMatchObject({ label: 'Will do by Wed, Jan 13' });
  });

  it('leave proposed times to their own buttons', () => {
    expect(replies('Are you free Wednesday at 2pm or Thursday at 3pm?').map(reply => reply.label)).toEqual(['Neither works']);
  });

  it('offer nothing when nothing is asked', () => {
    expect(replies('The launch is done.')).toEqual([]);
  });

  it('greet by name only when it is clearly a person', () => {
    expect(greeting('Jo Park')).toBe('Hi Jo,');
    expect(firstName('Jo Park')).toBe('Jo');
    for (const name of ['', 'jo@example.test', 'Acme Support', 'J. Park']) expect(greeting(name)).toBe('Hello,');
  });
});
