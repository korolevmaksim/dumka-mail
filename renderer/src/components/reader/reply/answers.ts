// Answers chosen for the questions of one message. Kept in memory per account,
// conversation and message, so moving between conversations loses nothing, and
// never written anywhere: the reply becomes a draft only on "Edit draft".
import { useCallback, useSyncExternalStore } from 'react';
import type { MessageRequest } from './requests';

export type Answer = { kind: 'skip' } | { kind: 'choice'; id: string; text: string } | { kind: 'custom'; text: string };

export interface AnswerState {
  answers: Readonly<Record<string, Answer>>;
  reviewing: boolean;
  /** null: follow the account's reply setting. */
  replyAll: boolean | null;
  /** The answers already became a draft; a second reply needs an explicit restart. */
  handedOff: boolean;
}

export const EMPTY_ANSWERS: AnswerState = { answers: {}, reviewing: false, replyAll: null, handedOff: false };

const LIMIT = 100;
const states = new Map<string, AnswerState>();
const listeners = new Set<() => void>();

export function answerKey(accountId: string, threadId: string, messageId: string): string {
  return `${accountId}\u0000${threadId}\u0000${messageId}`;
}

export function getAnswers(key: string): AnswerState {
  return states.get(key) ?? EMPTY_ANSWERS;
}

export function updateAnswers(key: string, change: (state: AnswerState) => AnswerState): void {
  const next = change(getAnswers(key));
  states.delete(key);
  if (next !== EMPTY_ANSWERS) states.set(key, next);
  while (states.size > LIMIT) {
    const oldest = states.keys().next().value;
    if (oldest === undefined) break;
    states.delete(oldest);
  }
  listeners.forEach(listener => listener());
}

/** Any change of an answer leaves the review: what was reviewed is no longer what would be written. */
export function setAnswer(key: string, requestId: string, answer: Answer | null): void {
  updateAnswers(key, state => {
    const answers = { ...state.answers };
    if (answer) answers[requestId] = answer;
    else delete answers[requestId];
    return { ...state, answers, reviewing: false };
  });
}

export function clearAnswers(key: string): void {
  updateAnswers(key, () => EMPTY_ANSWERS);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAnswers(key: string): AnswerState {
  const read = useCallback(() => getAnswers(key), [key]);
  return useSyncExternalStore(subscribe, read, read);
}

export function answerText(answer: Answer | undefined): string {
  return !answer || answer.kind === 'skip' ? '' : answer.text.trim();
}

export type AnswerStep = 'none' | 'choose' | 'next' | 'review' | 'edit' | 'write';

export interface AnswerProgress {
  step: AnswerStep;
  /** Answered with words of the reply (skipped ones are not). */
  answered: number;
  skipped: number;
  /** The first question without an answer or a skip. */
  nextId: string | null;
}

export function answerProgress(requests: readonly MessageRequest[], state: AnswerState): AnswerProgress {
  const isSkipped = (id: string) => state.answers[id]?.kind === 'skip';
  const open = requests.filter(request => !isSkipped(request.id) && !answerText(state.answers[request.id]));
  const skipped = requests.filter(request => isSkipped(request.id)).length;
  const answered = requests.length - open.length - skipped;
  const step: AnswerStep = requests.length === 0 || state.handedOff
    ? 'none'
    : open.length > 0
      ? (answered + skipped > 0 ? 'next' : 'choose')
      : answered === 0 ? 'write' : state.reviewing ? 'edit' : 'review';
  return { step, answered, skipped, nextId: open[0]?.id ?? null };
}

const NOT_A_PERSON = /\b(?:team|support|sales|info|billing|service|services|office|hr|admin|notifications?|no-?reply|inc|ltd|llc|gmbh|group|bank|club)\b/i;

/** "Hi John," only when the sender's name clearly is one; "Hello," otherwise. */
export function greeting(senderName: string): string {
  const words = senderName.trim().split(/\s+/);
  const plain = words.length >= 2 && words.length <= 3 && words.every(word => /^\p{Lu}[\p{L}'’.-]*$/u.test(word));
  return plain && words[0].length > 1 && !words[0].endsWith('.') && !NOT_A_PERSON.test(senderName) ? `Hi ${words[0]},` : 'Hello,';
}

/**
 * The reply body. With several questions in the message each answer sits under
 * the question it belongs to, so a bare "Yes." cannot be misread.
 */
export function buildAnswerReply(senderName: string, requests: readonly MessageRequest[], answers: AnswerState['answers']): string {
  const answered = requests.filter(request => answerText(answers[request.id]));
  if (answered.length === 0) return '';
  const parts = answered.map(request => (
    requests.length > 1 ? `> ${request.quote}\n${answerText(answers[request.id])}` : answerText(answers[request.id])
  ));
  return [greeting(senderName), ...parts].join('\n\n');
}

/**
 * Text handed to the draft builder. The builder removes a last line that equals
 * the person's own name (a doubled sign-off); an answer that is just that name
 * must survive it, so a closing line is put below it.
 */
export function protectLastAnswer(reply: string, preview: (text: string) => string): string {
  const last = reply.trimEnd().split('\n').pop()?.trim() || '';
  return !last || preview(reply).includes(last) ? reply : `${reply.trimEnd()}\n\nThanks,`;
}
