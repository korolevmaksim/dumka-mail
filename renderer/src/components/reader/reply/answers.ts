// Ready-made replies offered above the reply field. Choosing one only fills
// the editor; nothing is sent from here.
import { formatWeekdayDay } from '../../../../../shared/dateFormat';
import type { MessageRequests } from './requests';

const NOT_A_PERSON = /\b(?:team|support|sales|info|billing|service|services|office|hr|admin|notifications?|no-?reply|inc|ltd|llc|gmbh|group|bank|club)\b/i;

/** "John" only when the name clearly is a person's. */
export function firstName(name: string | null | undefined): string | null {
  const clean = (name || '').trim();
  const words = clean.split(/\s+/);
  const plain = words.length >= 2 && words.length <= 3 && words.every(word => /^\p{Lu}[\p{L}'’.-]*$/u.test(word));
  return plain && words[0].length > 1 && !words[0].endsWith('.') && !NOT_A_PERSON.test(clean) ? words[0] : null;
}

/** "Hi John," only when the sender's name clearly is one; "Hello," otherwise. */
export function greeting(senderName: string): string {
  const first = firstName(senderName);
  return first ? `Hi ${first},` : 'Hello,';
}

export function replyWith(name: string, text: string): string {
  return `${greeting(name)}\n\n${text}`;
}

export const FOLLOW_UP_TEXT = 'Just following up on this. Is there any update?';

export interface QuickReply {
  id: string;
  label: string;
  /** The whole text that goes into the editor. */
  body: string;
  /** The sentence it answers. */
  quote: string;
}

const QUICK_REPLY_LIMIT = 3;

/**
 * At most three replies to the first request that has a specific answer. When
 * the message asks several things, the answer sits under its question so a
 * bare "Yes." cannot be misread. Proposed times are answered where they are listed.
 */
export function quickReplies(senderName: string, requests: MessageRequests, now: Date = new Date()): QuickReply[] {
  const slotQuotes = new Set(requests.slots.map(slot => slot.quote));
  const open = requests.items.filter(request => !slotQuotes.has(request.quote));
  const several = requests.items.length + requests.more > 1;
  const make = (id: string, label: string, text: string, quote: string, attach: boolean): QuickReply => ({
    id, label, quote, body: replyWith(senderName, attach && several ? `> ${quote}\n${text}` : text),
  });

  if (requests.slots.length > 0 && open.length === 0) {
    const quote = requests.slots[0].quote;
    return [requests.slots.length > 1
      ? make('none', requests.slots.length === 2 ? 'Neither works' : 'None of these work', 'Unfortunately none of these times work for me. Could you suggest another time?', quote, false)
      : make('none', 'Suggest another time', 'Unfortunately that time doesn’t work for me. Could you suggest another one?', quote, false)];
  }

  const target = open.find(request => request.choices.some(choice => choice.id !== 'needTime')) ?? open[0];
  if (!target) return [];
  const { deadline } = requests;
  const due = deadline && deadline.quote === target.quote && !deadline.zoneStated && deadline.at > now ? deadline : null;
  return target.choices.slice(0, QUICK_REPLY_LIMIT).map(choice => {
    if (choice.id === 'willDo' && due) {
      const day = formatWeekdayDay(due.at, now);
      return make(choice.id, `Will do by ${day}`, `Will do. I’ll take care of it by ${day}.`, target.quote, true);
    }
    // Asking for time needs no question above it.
    return make(choice.id, choice.label, choice.text, target.quote, choice.id !== 'needTime');
  });
}
