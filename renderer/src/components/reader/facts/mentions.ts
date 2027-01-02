// Dates, times and amounts exactly as they are written in a message, plus what
// the text leaves open (time zone, year, which day "today" is). Nothing is
// inferred beyond the calendar: an uncertain reading is always said to be one.
import { formatFullDateTime, formatWeekdayDay } from '../../../../../shared/dateFormat';
import type { MailMessage } from '../../../../../shared/types';
import { quotableSentences } from '../source/messageText';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_NAMES = WEEKDAYS.map(day => day[0].toUpperCase() + day.slice(1));
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const WEEKDAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|satur|sun)day';
const DAY = '(?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?';
const YEAR = '(?:,?\\s+(20\\d{2}))?';

const DATE = new RegExp([
  `\\b(?:(${WEEKDAY}),?\\s+)?(?:the\\s+)?(?:(${MONTH})\\s+(${DAY})|(${DAY})\\s+(?:of\\s+)?(${MONTH}))\\b${YEAR}`,
  '\\b(20\\d{2})-(\\d{2})-(\\d{2})\\b',
  '\\b(\\d{1,2}[/.]\\d{1,2}[/.](?:20)?\\d{2})\\b',
  `\\b(today|tonight|tomorrow|(?:next\\s+|this\\s+)?${WEEKDAY})\\b`,
].join('|'), 'gi');
const TIME = /\b(?:(1[0-2]|0?[1-9])(?::([0-5]\d))?\s?([ap])\.?m\b\.?|([01]?\d|2[0-3]):([0-5]\d)(?!\s?[ap]\.?m)|(noon|midday|midnight)\b)/gi;
const TIME_ZONE = /^\s*\(?(?:UTC|GMT|CET|CEST|EET|EEST|BST|MSK|EST|EDT|ET|CST|CDT|CT|MST|MDT|MT|PST|PDT|PT|Z)\b(?:[+-]\d{1,2})?/;
const AMOUNT = /(?:(?:US|CA|AU)?[$€£¥₽₴]\s?\d(?:[\d\s,.]*\d)?(?:\s?(?:k|m|million|thousand)\b)?|\b(?:USD|EUR|GBP|PLN|CHF|UAH)\s?\d(?:[\d\s,.]*\d)?|\b\d(?:[\d,.]*\d)?\s?(?:USD|EUR|GBP|PLN|CHF|UAH|euros?|dollars?|pounds?)\b)/gi;

export interface DateMention {
  kind: 'date';
  text: string;
  index: number;
  /** Local midnight of the day it is read as; null when the order of day and month is unclear. */
  day: Date | null;
  /** Only a weekday is written; `day` is the next one and holds only for something still to come. */
  weekdayOnly: boolean;
  /** The weekday written does not fall on the date written. */
  contradicted?: boolean;
  notes: string[];
}

export interface TimeMention {
  kind: 'time';
  text: string;
  index: number;
  hours: number;
  minutes: number;
  zoneStated: boolean;
}

function monthIndex(value: string): number {
  return MONTHS.findIndex(month => month.startsWith(value.toLowerCase().replace('.', '').slice(0, 3)));
}

function weekdayIndex(value: string): number {
  return WEEKDAYS.findIndex(day => day.startsWith(value.toLowerCase().replace(/^(?:next|this)\s+/, '').slice(0, 3)));
}

function startOfDay(date: Date, addDays = 0): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + addDays);
}

/** A calendar date, or null when that day does not exist (February 30). */
function calendarDay(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  return date.getMonth() === month && date.getDate() === day ? date : null;
}

/** The year that puts a date without one closest to the day it was written. */
function nearestYear(month: number, day: number, sent: Date): Date | null {
  return [-1, 0, 1]
    .map(offset => calendarDay(sent.getFullYear() + offset, month, day))
    .filter((date): date is Date => date !== null)
    .sort((a, b) => Math.abs(a.getTime() - sent.getTime()) - Math.abs(b.getTime() - sent.getTime()))[0] ?? null;
}

export function dateMentions(sentence: string, sentAt: Date): DateMention[] {
  const out: DateMention[] = [];
  for (const match of sentence.matchAll(DATE)) {
    const [text, weekday, monthA, dayA, dayB, monthB, year, isoYear, isoMonth, isoDay, numeric, relative] = match;
    const notes: string[] = [];
    let day: Date | null = null;
    let weekdayOnly = false;
    let contradicted = false;
    if (numeric) {
      const [first, second, last] = numeric.split(/[/.]/).map(Number);
      const fullYear = last < 100 ? 2000 + last : last;
      if (first > 12) day = calendarDay(fullYear, second - 1, first);
      else if (second > 12) day = calendarDay(fullYear, first - 1, second);
      else notes.push('Day and month order is not stated');
      if (!day && notes.length === 0) continue;
    } else if (isoYear) {
      day = calendarDay(Number(isoYear), Number(isoMonth) - 1, Number(isoDay));
      if (!day) continue;
    } else if (relative) {
      const word = relative.toLowerCase();
      if (word === 'today' || word === 'tonight') day = startOfDay(sentAt);
      else if (word === 'tomorrow') day = startOfDay(sentAt, 1);
      else {
        const ahead = (weekdayIndex(word) - sentAt.getDay() + 7) % 7;
        weekdayOnly = true;
        if (word.startsWith('next')) notes.push('“Next” can mean this week or the one after');
        else if (ahead === 0) notes.push(`Sent on a ${WEEKDAY_NAMES[sentAt.getDay()]}; it may mean that day or a week later`);
        else day = startOfDay(sentAt, ahead);
      }
      if (day) notes.push(`Read as ${formatWeekdayDay(day)}, from the day it was sent`);
    } else {
      const month = monthIndex(monthA || monthB);
      const number = Number.parseInt(dayA || dayB, 10);
      // "may 5" can be a verb and a number; a month is written with a capital.
      if (/^may$/.test(monthA || monthB)) continue;
      day = year ? calendarDay(Number(year), month, number) : nearestYear(month, number, sentAt);
      if (!day) continue;
      if (!year) notes.push(`Year not stated; read as ${day.getFullYear()}`);
      if (weekday && weekdayIndex(weekday) !== day.getDay()) {
        contradicted = true;
        notes.push(`${formatWeekdayDay(day)}, ${day.getFullYear()} is not a ${weekday}`);
      }
    }
    out.push({ kind: 'date', text, index: match.index, day, weekdayOnly, notes, ...(contradicted ? { contradicted } : {}) });
  }
  return out;
}

export function timeMentions(sentence: string): TimeMention[] {
  return Array.from(sentence.matchAll(TIME), match => {
    const [written, hour12, minute12, half, hour24, minute24, word] = match;
    // "3 pm." ends a sentence, "3 p.m." does not.
    const text = written.replace(/([ap]m)\.$/i, '$1');
    const end = match.index + written.length;
    const base = { kind: 'time' as const, text, index: match.index, zoneStated: TIME_ZONE.test(sentence.slice(end)) };
    if (word) return { ...base, hours: word.toLowerCase() === 'midnight' ? 0 : 12, minutes: 0 };
    if (hour24 !== undefined) return { ...base, hours: Number(hour24), minutes: Number(minute24) };
    const hours = (Number(hour12) % 12) + (half.toLowerCase() === 'p' ? 12 : 0);
    return { ...base, hours, minutes: Number(minute12 || 0) };
  });
}

export function amountMentions(sentence: string): Array<{ text: string; index: number }> {
  return Array.from(sentence.matchAll(AMOUNT), match => ({ text: match[0].trim(), index: match.index }));
}

export interface Deadline {
  /** Where `phrase` starts in `quote`. */
  index: number;
  /** As written, e.g. "by 3 pm today". */
  phrase: string;
  quote: string;
  messageId: string;
  /** The moment it is read as; end of the day when no time is given. */
  at: Date;
  timeStated: boolean;
  /** Another time zone is named, so `at` is not a moment to plan against. */
  zoneStated: boolean;
  notes: string[];
}

const DEADLINE_LEAD = /\b(?:by|before|no later than|not later than|until|due(?:\s+date)?(?:\s+(?:by|on|is))?|deadline(?:\s+(?:is|for [\w ]{1,30} is))?)(?::\s*|\s+)/gi;

export function deadlineIn(sentence: string, sentAt: Date, messageId = ''): Deadline | null {
  for (const lead of sentence.matchAll(DEADLINE_LEAD)) {
    const from = lead.index + lead[0].length;
    const rest = sentence.slice(from, from + 60);
    const date = dateMentions(rest, sentAt)[0];
    const time = timeMentions(rest)[0];
    // Only what directly follows "by": "by John on Friday" sets no deadline.
    const close = (index: number, after: number) => /^(?:[\s,]|\b(?:on|at|the|end|of|day|close|business|eod|UTC|GMT|CES?T|EES?T|BST|MSK|[ECMP][SD]?T)\b)*$/i.test(rest.slice(after, index));
    const first = [date, time].filter((entry): entry is DateMention | TimeMention => Boolean(entry)).sort((a, b) => a.index - b.index)[0];
    if (!first || !close(first.index, 0)) continue;
    const second = first === date ? time : date;
    const joined = second && close(second.index, first.index + first.text.length) ? second : undefined;
    const usedDate = first === date || joined === date ? date : undefined;
    const usedTime = first === time || joined === time ? time : undefined;
    if (usedDate && !usedDate.day) continue;
    const day = usedDate?.day ?? startOfDay(sentAt);
    const at = new Date(day);
    if (usedTime) at.setHours(usedTime.hours, usedTime.minutes, 0, 0);
    else if (!/^before/i.test(lead[0])) at.setHours(23, 59, 0, 0);
    // "before midnight" is the end of that day, not its start.
    if (usedTime?.text.toLowerCase() === 'midnight') at.setDate(at.getDate() + 1);
    const last = joined ?? first;
    const notes = [
      ...(usedDate?.notes ?? ['Day not stated; read as the day it was sent']),
      ...(usedTime ? (usedTime.zoneStated ? ['Given in the sender’s time zone and not converted to yours'] : ['Time zone not stated; read as yours']) : ['Time of day not stated']),
    ];
    return {
      index: lead.index,
      phrase: sentence.slice(lead.index, from + last.index + last.text.length).replace(/[,\s]+$/, ''),
      quote: sentence,
      messageId,
      at,
      timeStated: Boolean(usedTime),
      zoneStated: Boolean(usedTime?.zoneStated),
      notes,
    };
  }
  return null;
}

export interface MessageFact {
  id: string;
  messageId: string;
  sender: string;
  sentAt: string;
  /** Values as written, in order. */
  values: string[];
  quote: string;
  notes: string[];
  days: number[];
}

export interface ThreadFacts {
  facts: MessageFact[];
  /** Facts beyond the limit; they are said to exist, never dropped silently. */
  hidden: number;
  /** Messages older than the ones read. */
  unread: number;
  /** More than one calendar day is named, so the reader should not assume one. */
  severalDays: boolean;
}

const FACT_MESSAGES = 12;
const FACT_LIMIT = 12;

type FactMessage = Pick<MailMessage, 'id' | 'senderName' | 'senderEmail' | 'receivedAt' | 'bodyPlain' | 'bodyHtml' | 'snippet'>;

/** Newest message first. `messages` are oldest first, as the reader holds them. */
export function threadFacts(messages: readonly FactMessage[]): ThreadFacts {
  const recent = messages.slice(-FACT_MESSAGES).reverse();
  const facts: MessageFact[] = [];
  for (const message of recent) {
    const sentAt = new Date(message.receivedAt);
    if (Number.isNaN(sentAt.getTime())) continue;
    quotableSentences(message).forEach((quote, index) => {
      const dates = dateMentions(quote, sentAt);
      const times = timeMentions(quote);
      const amounts = amountMentions(quote);
      const mentions = [...dates, ...times, ...amounts].sort((a, b) => a.index - b.index);
      if (mentions.length === 0) return;
      facts.push({
        id: `${message.id}:${index}`,
        messageId: message.id,
        sender: message.senderName || message.senderEmail,
        sentAt: message.receivedAt,
        values: [...new Set(mentions.map(mention => mention.text))],
        quote,
        notes: [...new Set([
          // A weekday in a statement may be past or still to come.
          ...dates.flatMap(date => (date.weekdayOnly ? [`Only the weekday is given; sent ${formatWeekdayDay(sentAt)}`] : date.notes)),
          ...(times.some(time => !time.zoneStated) ? ['Time zone not stated'] : []),
        ])],
        days: dates.flatMap(date => (date.day && !date.weekdayOnly ? [date.day.getTime()] : [])),
      });
    });
  }
  return {
    facts: facts.slice(0, FACT_LIMIT),
    hidden: Math.max(0, facts.length - FACT_LIMIT),
    unread: Math.max(0, messages.length - FACT_MESSAGES),
    severalDays: new Set(facts.flatMap(fact => fact.days)).size > 1,
  };
}

/** How a deadline was read, with every assumption behind it. */
export function deadlineDetail(deadline: Deadline): string {
  const when = deadline.zoneStated ? [] : [deadline.timeStated ? formatFullDateTime(deadline.at) : formatWeekdayDay(deadline.at)];
  return [...when, ...deadline.notes].join('. ');
}
