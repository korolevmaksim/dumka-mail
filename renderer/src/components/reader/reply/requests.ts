// Questions and requests in the newest message, in the sender's own words, with
// the few answers that invent nothing. Found by reading the text on this
// computer; no model is asked.
import type { Decision, MailMessage, MailThread } from '../../../../../shared/types';
import { deadlineIn, type Deadline } from '../facts/mentions';
import { quotableSentences } from '../source/messageText';

export interface AnswerChoice {
  id: string;
  label: string;
  /** Exactly what goes into the reply. */
  text: string;
}

export interface MessageRequest {
  id: string;
  messageId: string;
  /** The sender's sentence, word for word. */
  quote: string;
  choices: AnswerChoice[];
}

export interface MessageRequests {
  items: MessageRequest[];
  /** Further questions in the message that are not listed. */
  more: number;
  /** The first one stated in a request, or in a sentence that says something is needed or due. */
  deadline: Deadline | null;
}

export const REQUEST_LIMIT = 6;
const NONE: MessageRequests = { items: [], more: 0, deadline: null };

const LINK = /(?:https?:\/\/|www\.)\S+/gi;
const QUESTION_END = /[?？؟]["'”’»)\]]*$/;
const PLEASANTRY = /^(?:(?:and|so)\s+)?(?:how are (?:you|things)|how(?:['’]s| is) (?:it going|everything)|how have you been|what['’]s up|need (?:any )?help|make sense|did you know|(?:is|was) this (?:email|message) helpful|(?:having )?trouble (?:viewing|reading))\b/i;
const ANY_QUESTIONS = /^(?:(?:do you )?(?:have|got) )?(?:any )?(?:further |other |more )?(?:questions|concerns)(?: or (?:questions|concerns|comments))?\s*[?]+$/i;
const IMPERATIVE = /^(?:(?:so|then|also|and),?\s+)?(?:please|kindly|(?:can|could|would|will) you(?: please)?|let (?:me|us) know|i need you to|we need you to)\b/i;
const NOT_A_REQUEST = /\b(?:please|kindly)\s+(?:find|note|see (?:the )?attach|see below|be advised|do not (?:reply|respond|hesitate)|don['’]t hesitate|feel free|accept (?:my|our)|ignore|disregard|unsubscribe)\b|\blet (?:me|us) know if you (?:have|need|want|run into)\b|\b(?:feel free|don['’]t hesitate)\b/i;
const YES_NO = /^(?:(?:and|so|also|then|but|or),?\s+)?(?:can|could|would|will|do|does|did|is|are|was|were|has|have|had|should|shall|may|might)\b/i;
/** "Yes" and "no" are ambiguous or wrong answers to these. */
const NOT_YES_NO = /\b(?:or|mind|what|which|who|when|where|how|why)\b/i;
const WHO_WILL = /^(?:(?:and|so|also|then),?\s+)?who\s+(?:will|can|could|should|would|is going to|wants to)\b/i;

const NEEDED = /\b(?:needs?|needed|require[sd]?|due|deadline|respond|reply|confirm|answer)\b/i;

const NEED_TIME: AnswerChoice = { id: 'needTime', label: 'Need time', text: 'I need a little more time before I can answer this.' };

export function choicesFor(sentence: string): AnswerChoice[] {
  const isQuestion = QUESTION_END.test(sentence);
  if (isQuestion && WHO_WILL.test(sentence)) {
    return [
      { id: 'iWill', label: 'I will', text: 'I will.' },
      { id: 'askWho', label: 'Ask who', text: 'Who would you suggest?' },
      NEED_TIME,
    ];
  }
  if (isQuestion && YES_NO.test(sentence) && !NOT_YES_NO.test(sentence)) {
    return [
      { id: 'yes', label: 'Yes', text: 'Yes.' },
      { id: 'no', label: 'No', text: 'No.' },
      NEED_TIME,
    ];
  }
  if (!isQuestion && /\b(?:please|kindly|need you to)\b/i.test(sentence)) {
    return [{ id: 'willDo', label: 'Will do', text: 'Will do.' }, NEED_TIME];
  }
  return [NEED_TIME];
}

function isRequest(sentence: string): boolean {
  const text = sentence.replace(LINK, '').trim();
  if (text.length < 6 || PLEASANTRY.test(text) || ANY_QUESTIONS.test(text) || NOT_A_REQUEST.test(text)) return false;
  return QUESTION_END.test(text) || IMPERATIVE.test(text);
}

export function messageRequests(message: Pick<MailMessage, 'id' | 'receivedAt' | 'bodyPlain' | 'bodyHtml' | 'snippet'>): MessageRequests {
  const sentAt = new Date(message.receivedAt);
  const all = quotableSentences(message);
  const found = [...new Set(all.filter(isRequest))];
  const deadlineOf = (quote: string) => (Number.isNaN(sentAt.getTime()) ? null : deadlineIn(quote, sentAt, message.id));
  const stated = [...found, ...all.filter(sentence => NEEDED.test(sentence))];
  return {
    items: found.slice(0, REQUEST_LIMIT).map((quote, index) => ({
      id: String(index),
      messageId: message.id,
      quote,
      choices: choicesFor(quote),
    })),
    more: Math.max(0, found.length - REQUEST_LIMIT),
    deadline: stated.map(deadlineOf).find(deadline => deadline !== null) ?? null,
  };
}

export function sentByAccount(message: Pick<MailMessage, 'labelIds' | 'senderEmail'>, accountId: string): boolean {
  return message.labelIds.some(label => label.toUpperCase() === 'SENT')
    || message.senderEmail.trim().toLowerCase() === accountId.trim().toLowerCase();
}

const ROUTINE: ReadonlySet<Decision> = new Set(['automated', 'clear', 'unsubscribe']);

/** Requests to answer: only from a person's newest message that is not already answered. */
export function answerableRequests(
  thread: Pick<MailThread, 'accountId' | 'signals' | 'labelIds'>,
  message: MailMessage | null,
  decision: Decision | null,
): MessageRequests {
  if (!message || sentByAccount(message, thread.accountId)) return NONE;
  if (decision && ROUTINE.has(decision)) return NONE;
  if (thread.labelIds.some(label => /^(?:SPAM|TRASH)$/i.test(label))) return NONE;
  const signals = thread.signals;
  if (signals?.isBulk || signals?.isAutoSubmitted) return NONE;
  if (signals?.hasListUnsubscribe && decision !== 'reply' && decision !== 'people') return NONE;
  return messageRequests(message);
}
