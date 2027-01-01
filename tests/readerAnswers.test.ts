import { beforeEach, describe, expect, it } from 'vitest';
import {
  answerKey, answerProgress, buildAnswerReply, clearAnswers, EMPTY_ANSWERS, getAnswers, greeting, protectLastAnswer, setAnswer, updateAnswers,
  type AnswerState,
} from '../renderer/src/components/reader/reply/answers';
import type { MessageRequest } from '../renderer/src/components/reader/reply/requests';

const requests: MessageRequest[] = ['Can you join?', 'Who will call them?'].map((quote, index) => ({ id: String(index), messageId: 'm1', quote, choices: [] }));
const state = (answers: AnswerState['answers'], patch: Partial<AnswerState> = {}): AnswerState => ({ ...EMPTY_ANSWERS, answers, ...patch });
const yes = { kind: 'choice', id: 'yes', text: 'Yes.' } as const;
const skip = { kind: 'skip' } as const;

describe('answer steps', () => {
  it('needs an answer or an explicit skip for every question before the review', () => {
    expect(answerProgress(requests, state({}))).toMatchObject({ step: 'choose', nextId: '0' });
    expect(answerProgress(requests, state({ 0: yes }))).toMatchObject({ step: 'next', nextId: '1' });
    expect(answerProgress(requests, state({ 0: yes, 1: { kind: 'custom', text: '  ' } }))).toMatchObject({ step: 'next', nextId: '1' });
    expect(answerProgress(requests, state({ 0: yes, 1: skip }))).toMatchObject({ step: 'review', answered: 1, skipped: 1 });
    expect(answerProgress(requests, state({ 0: yes, 1: skip }, { reviewing: true })).step).toBe('edit');
    expect(answerProgress(requests, state({ 0: skip, 1: skip })).step).toBe('write');
    expect(answerProgress(requests, state({ 0: yes, 1: yes }, { handedOff: true })).step).toBe('none');
    expect(answerProgress([], EMPTY_ANSWERS).step).toBe('none');
  });
});

describe('answers in memory', () => {
  const key = answerKey('a@example.test', 't1', 'm1');
  beforeEach(() => clearAnswers(key));

  it('belong to one account, conversation and message', () => {
    setAnswer(key, '0', yes);
    expect(getAnswers(key).answers).toEqual({ 0: yes });
    expect(getAnswers(answerKey('b@example.test', 't1', 'm1'))).toBe(EMPTY_ANSWERS);
    expect(getAnswers(answerKey('a@example.test', 't1', 'm2'))).toBe(EMPTY_ANSWERS);
  });

  it('leave the review when one changes', () => {
    setAnswer(key, '0', yes);
    updateAnswers(key, current => ({ ...current, reviewing: true }));
    setAnswer(key, '0', null);
    expect(getAnswers(key)).toMatchObject({ answers: {}, reviewing: false });
  });
});

describe('the reply text', () => {
  it('puts every answer under its question and never mentions skipped ones', () => {
    expect(buildAnswerReply('Jo Park', requests, { 0: yes, 1: skip })).toBe('Hi Jo,\n\n> Can you join?\nYes.');
    expect(buildAnswerReply('Jo Park', requests.slice(0, 1), { 0: yes })).toBe('Hi Jo,\n\nYes.');
    expect(buildAnswerReply('Jo Park', requests, { 0: skip, 1: skip })).toBe('');
  });

  it('greets by name only when it is clearly a person', () => {
    expect(greeting('Jo Park')).toBe('Hi Jo,');
    for (const name of ['', 'jo@example.test', 'Acme Support', 'J. Park']) expect(greeting(name)).toBe('Hello,');
  });

  it('keeps an answer that the signature builder would take for a sign-off', () => {
    const dropsName = (text: string) => text.replace(/\nAlex$/, '');
    expect(protectLastAnswer('Hi Jo,\n\nAlex', dropsName)).toBe('Hi Jo,\n\nAlex\n\nThanks,');
    expect(protectLastAnswer('Hi Jo,\n\nYes.', dropsName)).toBe('Hi Jo,\n\nYes.');
  });
});
