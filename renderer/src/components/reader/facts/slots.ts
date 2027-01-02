// Meeting times a sender proposes: "Are you free Wednesday 2:00–3:00pm?",
// "If not, Thursday 11:00 also works". Read against the day the message was
// sent, and only when day and time have one reading.
import { formatEventWhen, formatTime, formatWeekdayDay } from '../../../../../shared/dateFormat';
import { dateMentions, type DateMention } from './mentions';

export interface ProposedSlot {
  id: string;
  messageId: string;
  /** The sentence it is proposed in. */
  quote: string;
  /** The words that name the time, e.g. "Wednesday 2:00–3:00pm". */
  phrase: string;
  start: Date;
  end: Date;
  /** False when only a start was written; `end` is then the usual meeting length. */
  endStated: boolean;
}

const SLOT_LIMIT = 5;
const MAX_SLOT_MINUTES = 8 * 60;
const MAX_AHEAD_DAYS = 120;
const MINUTE = 60_000;

const SHORT_DAYS: Record<string, string> = {
  mon: 'Monday', tue: 'Tuesday', tues: 'Tuesday', wed: 'Wednesday', weds: 'Wednesday', thu: 'Thursday', thur: 'Thursday',
  thurs: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};
const SHORT_DAY = /\b(mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun)\b\.?(?=,?\s+(?:at\s+|@\s*)?(?:\d|noon|midday|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)))/gi;

const PROPOSES = new RegExp([
  String.raw`\b(?:are|will|would|is)\s+(?:you|anyone|everyone|either|any)\b[^?]{0,40}\b(?:free|available|around|open|able)\b`,
  String.raw`\b(?:free|available)\s+(?:on|at|for|this|tomorrow|today|(?:mon|tue|wed|thu|fri|sat|sun))`,
  String.raw`\bavailability\b`,
  String.raw`\b(?:works?|working|suits?|good|convenient|ok|okay|fine|possible)\s+(?:for|on)\s+(?:you|your|everyone|both|us|the)\b`,
  String.raw`\b(?:does|do|would|will|could|can|is|are)\b[^?]{0,80}\b(?:work|suit|fit|be (?:ok|okay|good|possible|convenient))\b`,
  String.raw`\b(?:also|too|either)\s+(?:works?|suits?|is (?:fine|good|ok|okay|possible))\b|\bworks?\s+(?:too|as well|for (?:me|us|them))\b|\b(?:also|either)\s+(?:fine|good|ok|okay)\b`,
  String.raw`\b(?:how|what) about\b`,
  String.raw`\b(?:can|could|shall|should|may)\s+(?:we|i)\b[^?]{0,50}\b(?:meet|talk|chat|call|speak|sync|catch up|connect|do|move|reschedule|shift|push|schedule|book|have|grab|jump|hop|discuss|go over|walk)\b`,
  String.raw`\b(?:can|could|would)\s+you\s+(?:do|make|meet|join|talk|chat|attend|take|cover|host|come|be there)\b`,
  String.raw`\b(?:let['’]?s|let us)\s+(?:meet|talk|chat|sync|catch up|connect|do|schedule|meet up|discuss|aim)\b`,
  String.raw`\b(?:i|we)(?:\s+can|\s+could|['’]m able to|['’]re able to|\s+am able to)\s+(?:do|meet|talk|offer|make|chat|speak|propose|suggest)\b`,
  String.raw`\b(?:i|we)(?:['’]m|['’]re|\s+am|\s+are)\s+(?:free|available|open|around)\b`,
  String.raw`\b(?:propos(?:e|ed|ing|al)|suggest(?:ed|ing)?|offer(?:ing)?|options?|slots?|alternatives?|fallback|fall back|backup|reschedul\w+|move (?:it|this|that|our|the)\b[^?]{0,40}\bto)\b`,
  String.raw`\b(?:any|either|one|some|which) of (?:these|the following|those)\b|\b(?:these|the following|following) (?:times|options|slots|dates)\b`,
  String.raw`\b(?:would you like|do you want|want|fancy|keen|up for|interested)\b[^?]{0,40}\b(?:meet|call|chat|coffee|lunch|dinner|join|talk|sync)\b`,
].join('|'), 'i');

/** Carries a proposal on from the sentence before. */
const CONTINUES = /^(?:if not|otherwise|alternatively|or|else|failing that|as an alternative|another option)\b|\b(?:also|too|either|as well|instead|alternatively|otherwise|fallback|works?|is (?:fine|good|ok|okay|open|free))\b/i;

const NOT_PROPOSED = new RegExp([
  String.raw`\b(?:can['’]?t|cannot|can not|won['’]?t|unable|unavailable|not (?:free|available|able|around|possible)|isn['’]t|aren['’]t|doesn['’]t work|don['’]t work|wouldn['’]t work|won['’]t work|busy|booked|out of (?:the )?office|away|on leave|except|apart from|other than|but not|blocked)\b`,
  String.raw`\b(?:was|were|had|did|met|spoke|talked|discussed|agreed|happened|took place|last (?:week|mon|tue|wed|thu|fri|sat|sun)\w*)\b`,
  String.raw`\b(?:every|each|daily|weekly|recurring|anytime|any time|whenever|between|after|before|until|till|from .{0,20} onwards?|onwards?|or later|or earlier|at the latest|no later|deadline|due)\b`,
  String.raw`\b(?:confirmed|booked|is scheduled|has been (?:scheduled|moved|booked|set)|i['’]ve (?:scheduled|booked|sent|moved)|see you)\b`,
].join('|'), 'i');

const OTHER_ZONE = /^\s*[(,]?\s*(?:(?:UTC|GMT|WET|WEST|CET|CEST|EET|EEST|BST|IST|MSK|EST|EDT|ET|CST|CDT|CT|MST|MDT|MT|PST|PDT|PT|AKST|HST|AEST|AEDT|AWST|NZST|NZDT|JST|KST|SGT|HKT|SAST|BRT|ART|Z)\b|[+-]\d{2}:?\d{2}\b|(?:your|my|our|their|his|her|local|uk|us|eu|london|berlin|paris|new york|eastern|central|pacific|mountain|european|india|indian)\s+time\b|(?:in\s+)?(?:[A-Z][a-z]+\/[A-Za-z_]+))/;
const ZONE_ANYWHERE = /\b(?:UTC|GMT|CES?T|EES?T|BST|[ECMP][SD]T|AEST|AEDT|JST|IST)\b|\b(?:eastern|pacific|central|mountain|uk|london|berlin|new york) time\b|\b(?:my|their|his|her) time\b/;

interface Clock { minutes: number; end: number | null; index: number; length: number; text: string }

const HALF = String.raw`(?:\s?([ap])\.?m\b\.?)`;
const POINT = String.raw`(\d{1,2})(?:[:.]([0-5]\d))?${HALF}?`;
const RANGE = new RegExp(String.raw`(?<![\d:./-])${POINT}\s*(?:-|–|—|to)\s*${POINT}(?![\d:/])`, 'gi');
const SINGLE = new RegExp(String.raw`(?<![\d:./-])(?:(\d{1,2})(?::([0-5]\d))?${HALF}|([01]?\d|2[0-3]):([0-5]\d)(?![\d:]|\s?[ap]\.?m\b)|(noon|midday)\b)`, 'gi');

function twelve(hour: number, minute: number, half: string): number | null {
  if (hour < 1 || hour > 12) return null;
  return ((hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0)) * 60 + minute;
}

/** "2:00" without am/pm may be either half of the day. */
function plain(written: string, hour: number, minute: number): number | null {
  if (hour > 23) return null;
  if (hour >= 1 && hour <= 7 && !written.startsWith('0')) return null;
  return hour * 60 + minute;
}

function trimHalf(text: string): string {
  return text.replace(/([ap]m)\.$/i, '$1');
}

function rangeClock(match: RegExpMatchArray): Clock | null {
  const [written, h1, m1, half1, h2, m2, half2] = match;
  const a = Number(h1);
  const b = Number(h2);
  const am = Number(m1 || 0);
  const bm = Number(m2 || 0);
  let start: number | null;
  let end: number | null;
  if (half1 && half2) {
    start = twelve(a, am, half1);
    end = twelve(b, bm, half2);
  } else if (half2) {
    end = twelve(b, bm, half2);
    start = twelve(a, am, half2);
    // "11–1pm" starts in the morning.
    if (start !== null && end !== null && start >= end) start = twelve(a, am, half2.toLowerCase() === 'p' ? 'a' : 'p');
  } else if (half1) {
    return null;
  } else {
    // "2-3" and "14.10-15.10" are not clock times.
    if (!m1 || !m2 || !written.includes(':')) return null;
    if (b > 23 || a > 23) return null;
    end = plain(h2, b, bm);
    start = end !== null && b >= 12 && b <= 18 && a >= 7 && a < b ? a * 60 + am : plain(h1, a, am);
  }
  if (start === null || end === null || end <= start || end - start > MAX_SLOT_MINUTES) return null;
  const text = trimHalf(written);
  return { minutes: start, end, index: match.index ?? 0, length: text.length, text };
}

function clocksIn(sentence: string): { clocks: Clock[]; unclear: boolean } {
  const clocks: Clock[] = [];
  const taken: Array<[number, number]> = [];
  let unclear = false;
  for (const match of sentence.matchAll(RANGE)) {
    const looksTimed = Boolean(match[3] || match[6] || (match[2] && match[5] && match[0].includes(':')));
    if (!looksTimed) continue;
    taken.push([match.index, match.index + match[0].length]);
    const clock = rangeClock(match);
    if (clock) clocks.push(clock);
    else unclear = true;
  }
  for (const match of sentence.matchAll(SINGLE)) {
    if (taken.some(([from, to]) => match.index >= from && match.index < to)) continue;
    const [written, h12, m12, half, h24, m24, word] = match;
    const minutes = word ? 720 : half ? twelve(Number(h12), Number(m12 || 0), half) : plain(h24, Number(h24), Number(m24));
    if (minutes === null) {
      unclear = true;
      continue;
    }
    const text = trimHalf(written);
    clocks.push({ minutes, end: null, index: match.index, length: text.length, text });
  }
  return { clocks: clocks.sort((x, y) => x.index - y.index), unclear };
}

interface Day { mention: DateMention; index: number; length: number }

/** Dates with short weekdays ("Wed 14:00") spelled out for the shared reader. */
function daysIn(sentence: string, sentAt: Date): Day[] {
  const shifts: Array<{ at: number; grow: number }> = [];
  let expanded = '';
  let cursor = 0;
  for (const match of sentence.matchAll(SHORT_DAY)) {
    // "sat 10:00" in lower case after other words is rare; "sun" and "sat" need a capital.
    if (/^(?:sat|sun)$/.test(match[1])) continue;
    const full = SHORT_DAYS[match[1].toLowerCase()];
    expanded += sentence.slice(cursor, match.index) + full;
    shifts.push({ at: expanded.length - full.length, grow: full.length - match[0].length });
    cursor = match.index + match[0].length;
  }
  expanded += sentence.slice(cursor);
  const back = (index: number) => index - shifts.reduce((sum, shift) => (shift.at < index ? sum + shift.grow : sum), 0);
  return dateMentions(expanded, sentAt).map(mention => {
    const index = back(mention.index);
    return { mention, index, length: back(mention.index + mention.text.length) - index };
  });
}

const DAY_TO_TIME = /^(?:[\s,(@–-]|\bat\b|\bfrom\b|\baround\b)*$/i;
const TIME_TO_DAY = /^(?:[\s,]|\bon\b|\bthis\b)*$/i;
const NEXT_TIME = /^\s*(?:,\s*(?:or|and)?|or|and|\/|;)\s*(?:at\s+)?$/i;
const DEADLINE_BEFORE = /\b(?:by|before|until|till|after|from|since|later than)\s+(?:the\s+)?$/i;

interface Pair { day: Day; clock: Clock; from: number; to: number }

function pairs(sentence: string, days: Day[], clocks: Clock[]): Pair[] {
  const out: Pair[] = [];
  const used = new Set<Day>();
  let previous: Pair | null = null;
  for (const clock of clocks) {
    const clockEnd = clock.index + clock.length;
    const before = days.filter(day => day.index + day.length <= clock.index).at(-1);
    const after = days.find(day => day.index >= clockEnd);
    let pair: Pair | null = null;
    if (before && DAY_TO_TIME.test(sentence.slice(before.index + before.length, clock.index))) {
      pair = { day: before, clock, from: before.index, to: clockEnd };
    } else if (after && TIME_TO_DAY.test(sentence.slice(clockEnd, after.index))) {
      pair = { day: after, clock, from: clock.index, to: after.index + after.length };
    } else if (previous && NEXT_TIME.test(sentence.slice(previous.to, clock.index))) {
      pair = { day: previous.day, clock, from: clock.index, to: clockEnd };
    }
    previous = pair;
    if (!pair) continue;
    used.add(pair.day);
    out.push(pair);
  }
  return out;
}

function at(day: Date, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
}

function slotsIn(sentence: string, sentAt: Date, messageId: string, defaultMinutes: number): ProposedSlot[] {
  if (NOT_PROPOSED.test(sentence) || ZONE_ANYWHERE.test(sentence)) return [];
  const { clocks, unclear } = clocksIn(sentence);
  if (unclear || clocks.length === 0) return [];
  const days = daysIn(sentence, sentAt);
  if (days.length === 0) return [];
  const found = pairs(sentence, days, clocks);
  // A time that belongs to no day, or a day left without its time, leaves the offer unclear.
  if (found.length !== clocks.length || new Set(found.map(pair => pair.day)).size !== days.length) return [];
  const out: ProposedSlot[] = [];
  for (const { day, clock, from, to } of found) {
    const date = day.mention.day;
    if (!date || day.mention.contradicted) return [];
    if (OTHER_ZONE.test(sentence.slice(clock.index + clock.length)) || OTHER_ZONE.test(sentence.slice(to))) return [];
    const lead = sentence.slice(0, from);
    if (DEADLINE_BEFORE.test(lead) && !(clock.end !== null && /\bfrom\s+$/i.test(lead))) continue;
    const start = at(date, clock.minutes);
    const end = clock.end !== null ? at(date, clock.end) : new Date(start.getTime() + defaultMinutes * MINUTE);
    if (start <= sentAt || start.getTime() - sentAt.getTime() > MAX_AHEAD_DAYS * 1440 * MINUTE) continue;
    out.push({
      id: start.toISOString(), messageId, quote: sentence, phrase: sentence.slice(from, to).trim(),
      start, end, endStated: clock.end !== null,
    });
  }
  return out;
}

/** A list line that is little more than a time. */
function bareTime(sentence: string): boolean {
  return sentence.trim().length <= 40;
}

/** `sentences` of one message, in reading order. */
export function proposedSlots(sentences: readonly string[], sentAt: Date, messageId = '', defaultMinutes = 30): ProposedSlot[] {
  if (Number.isNaN(sentAt.getTime())) return [];
  const minutes = Math.max(15, Math.min(240, Math.floor(defaultMinutes) || 30));
  const out = new Map<string, ProposedSlot>();
  let carrying = false;
  sentences.forEach((sentence, index) => {
    const next = sentences[index + 1] || '';
    const proposes = PROPOSES.test(sentence)
      || (carrying && (CONTINUES.test(sentence) || bareTime(sentence)))
      // "Thursday 11:00? Let me know if that works."
      || (bareTime(sentence) && /\b(?:if (?:that|this|it|either|any)|does (?:that|this|either|any)|would (?:that|this|either|any)|works? for you)\b/i.test(next));
    const found = proposes ? slotsIn(sentence, sentAt, messageId, minutes) : [];
    carrying = proposes && (found.length > 0 || /:\s*$/.test(sentence) || /\b(?:these|following|options|slots|times)\b/i.test(sentence));
    for (const slot of found) if (!out.has(slot.id)) out.set(slot.id, slot);
  });
  return Array.from(out.values()).slice(0, SLOT_LIMIT);
}

/** "Wed, Jan 13, 14:00–15:00", or "Thu, Jan 14, 11:00" when no end was written. */
export function slotLabel(slot: ProposedSlot, now: Date = new Date()): string {
  return slot.endStated ? formatEventWhen(slot.start, slot.end, now) : `${formatWeekdayDay(slot.start, now)}, ${formatTime(slot.start)}`;
}

/** The reply that answers one proposed time. The date is spelled out so it cannot be misread later. */
export function slotReply(slot: ProposedSlot, accept: boolean, now: Date = new Date()): string {
  const when = slotLabel(slot, now);
  return accept ? `${when} works for me.` : `Unfortunately ${when} doesn’t work for me.`;
}
