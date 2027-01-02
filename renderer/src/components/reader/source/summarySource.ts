// Which message a summary bullet most likely comes from, by the words they
// share. Computed on this computer; a weak or tied match gives no link.
import { messageExcerpt, SUMMARY_EXCERPT_MAX, SUMMARY_MAX_MESSAGES } from '../../../../../shared/agentPrompts';
import type { MailMessage } from '../../../../../shared/types';

const STOP = new Set(`a an and are as at be been but by can could did do does for from had has have he her his i if in into is it its
me my no not of on or our she so than that the their them then there they this to up us was we were what when which who will with would
you your about after all also any been before being both each just more most now only other over some such these those through very
asks asked asking says said wants wanted needs needed noted notes mentioned mentions shared shares suggests suggested replied
reply replies thread conversation email message messages team still yet new one two`.split(/\s+/));

const MIN_SHARED = 2;
const MIN_COVERAGE = 0.34;
const MIN_LEAD = 1.25;

function stem(word: string): string {
  if (/\d/.test(word) || word.length <= 4) return word;
  const cut = word.replace(/(?:ing|ed|es|s|ly)$/, '');
  return (cut.length >= 3 ? cut : word).slice(0, 7);
}

export function summaryTerms(text: string): Set<string> {
  const terms = new Set<string>();
  for (const match of text.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{N}_]*/gu)) {
    const word = match[0];
    if (STOP.has(word) || (word.length < 2 && !/\d/.test(word))) continue;
    terms.add(stem(word));
  }
  return terms;
}

export interface SummarySourceIndex {
  messages: Array<{ id: string; terms: Set<string>; sender: Set<string> }>;
  /** In how many messages each term occurs. */
  spread: Map<string, number>;
}

type SourceMessage = Pick<MailMessage, 'id' | 'senderName' | 'senderEmail' | 'bodyPlain' | 'bodyHtml' | 'snippet'>;

/** Indexes the same messages and excerpts the summary was written from. `messages` are oldest first. */
export function indexSummarySources(messages: readonly SourceMessage[]): SummarySourceIndex {
  const spread = new Map<string, number>();
  const indexed = messages.slice(-SUMMARY_MAX_MESSAGES).map(message => {
    const terms = summaryTerms(messageExcerpt(message, SUMMARY_EXCERPT_MAX));
    for (const term of terms) spread.set(term, (spread.get(term) || 0) + 1);
    return { id: message.id, terms, sender: summaryTerms(message.senderName || message.senderEmail.split('@')[0]) };
  });
  return { messages: indexed, spread };
}

/** The id of the one message this bullet clearly draws on, or null. */
export function summarySource(bullet: string, index: SummarySourceIndex): string | null {
  const total = index.messages.length;
  if (total < 2) return null;
  const terms = Array.from(summaryTerms(bullet));
  const senders = new Set(index.messages.flatMap(message => Array.from(message.sender)));
  // Words no message has (paraphrase, another language) still count against confidence.
  const weight = (term: string) => {
    const seen = index.spread.get(term) || 0;
    const rarity = Math.log(1 + total / Math.max(1, seen));
    return /\d/.test(term) ? rarity * 1.5 : rarity;
  };
  const content = terms.filter(term => index.spread.has(term) || !senders.has(term));
  const possible = content.reduce((sum, term) => sum + weight(term), 0);
  if (possible === 0) return null;

  const scored = index.messages.map(message => {
    const shared = content.filter(term => message.terms.has(term));
    const overlap = shared.reduce((sum, term) => sum + weight(term), 0);
    // Naming the sender helps to choose between messages, but proves nothing alone.
    const named = terms.some(term => message.sender.has(term));
    return { id: message.id, shared: shared.length, overlap, score: overlap * (named ? 1.3 : 1) };
  }).sort((a, b) => b.score - a.score);

  const [best, second] = scored;
  if (best.shared < MIN_SHARED || best.overlap / possible < MIN_COVERAGE) return null;
  if (second.score > 0 && best.score < second.score * MIN_LEAD) return null;
  return best.id;
}
