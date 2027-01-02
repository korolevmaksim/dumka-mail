// Whose deadline a sentence states. Only one the reader has to meet counts:
// "I need to confirm with our CISO by tomorrow" is the sender's own.
import { deadlineIn, type Deadline } from './mentions';

const ADVERBS = String.raw`(?:(?:still|also|just|really|urgently|now|only|do|will|would|['’]ll|['’]d)\s+)*`;

/** The sender wants something from the reader. */
const ASKED_OF_READER = new RegExp([
  String.raw`\b(?:i|we)\s*${ADVERBS}(?:need|require|would like|['’]d like|want|expect)\s+(?:you\s+to|your\b|to\s+(?:get|have|receive|hear)\b[^.?!]{0,60}\b(?:from you|your)\b|[^.?!]{0,60}?\bfrom you\b)`,
  String.raw`\bneed(?:ed|s)?\s+(?:[^.?!]{0,50}?\s)?from you\b`,
  String.raw`\b(?:need|needs|needed|require[sd]?|awaiting|waiting (?:for|on)|expecting|looking for)\s+your\b`,
  String.raw`\b(?:i|we)\s*${ADVERBS}(?:need|require)\s+(?:it|this|that|these|those|them|everything)\s+(?:back\s+)?(?:by|before|no later than)\b`,
  String.raw`\b(?:i|we)\s*${ADVERBS}(?:need|require)\s+(?:an?|the|some)?\s*(?:answer|response|reply|decision|confirmation|approval|sign-?off|feedback|go-ahead)\b`,
  String.raw`\byou\s*${ADVERBS}(?:need|have|['’]ve got|got)\s+to\b`,
  String.raw`\byou\s+(?:must|should|are (?:required|asked|expected|requested) to)\b`,
  String.raw`\b(?:can|could|would|will)\s+you\b`,
  String.raw`\b(?:is it|would it be) possible (?:for you )?to\b`,
  String.raw`\b(?:please|kindly|pls)\b`,
  String.raw`\b(?:let (?:me|us) know|get back to (?:me|us)|hear (?:back )?from you|your (?:response|reply|answer|input|feedback|approval|confirmation|sign-?off|submission))\b`,
  String.raw`\b(?:i|we)(?:\s+would|['’]d)\s+(?:appreciate|love|like)\s+(?:it\s+)?(?:if you|you to|your|to (?:get|have|receive|hear))\b`,
].join('|'), 'i');

/** An instruction that opens the clause: "Reply by Friday". */
const BARE_IMPERATIVE = /^(?:(?:so|then|also|and|just),?\s+)?(?:reply|respond|confirm|send|submit|sign|approve|review|return|complete|provide|share|fill (?:in|out)|pay|rsvp|answer|get back)\b/i;

/** Something is due, without saying for whom. */
const IMPERSONAL = /\b(?:due|deadline|required|needed|needs? to be|must be|has to be|have to be|should be (?:sent|submitted|signed|done|ready|returned|completed|confirmed|approved)|(?:responses?|replies|answers?|submissions?|feedback|comments|input|applications?|entries) (?:are |is )?(?:due|needed|required|requested|expected))\b/i;

/** The sender or somebody else owes it. */
const OTHERS_OWN = new RegExp([
  String.raw`\b(?:i|we|he|she|they)(?:\s+(?:still|also|just|really|now|probably|then|first|definitely|all))*\s*(?:need(?:s)? to|ha(?:ve|s) to|must|should|will|['’]ll|['’]m going to|['’]re going to|am going to|are going to|is going to|plan(?:s)? to|intend(?:s)? to|hope(?:s)? to|aim(?:s)? to|promise(?:s)? to|expect(?:s)? to|(?:am|are|is|['’]m|['’]re|['’]s) (?:planning|hoping|aiming|trying|supposed|expected|required|due|going) to|(?:am|are|is|['’]m|['’]re|['’]s) due|can|could|may|might|owe)\b`,
  String.raw`\b(?:my|our|his|her|their)\s+(?:own\s+)?(?:deadline|due date)\b`,
  String.raw`\b(?:i|we|he|she|they)\s+(?:still\s+|also\s+)?(?:need|needs|require|requires|want|wants)\b`,
  String.raw`\b(?:is|are|was|were)\s+due\s+to\s+(?:arrive|deliver|ship|land|start|launch)\b`,
].join('|'), 'i');

const NOT_OWED = /\b(?:no need|don['’]t need|do not need|doesn['’]t need|need not|needn['’]t|not (?:due|required|needed)|no (?:rush|deadline)|was due|were due|had to|due to (?:the|a|an|illness|weather)|(?:i|we) (?:sent|replied|confirmed|submitted|answered))\b/i;

const CLAUSE_BREAK = /(?:;|\s[—–]\s|,?\s+(?:so that|so|because|since|but|as soon as|in order (?:that|to))\s+|,\s+(?:and|which|while|otherwise|then)\s+|\s+and\s+(?=(?:i|we|you|he|she|they|please)\b))/gi;

interface Clause { text: string; start: number }

function clauses(sentence: string): Clause[] {
  const out: Clause[] = [];
  let start = 0;
  for (const match of sentence.matchAll(CLAUSE_BREAK)) {
    out.push({ text: sentence.slice(start, match.index), start });
    start = match.index + match[0].length;
  }
  out.push({ text: sentence.slice(start), start });
  return out;
}

/** True when the words ask the reader for something. */
export function asksReader(text: string): boolean {
  return ASKED_OF_READER.test(text) || BARE_IMPERATIVE.test(text.trim());
}

function owedByReader(sentence: string, deadline: Deadline, isRequest: boolean): boolean {
  const parts = clauses(sentence);
  const position = Math.max(0, parts.findIndex((part, index) => deadline.index >= part.start && (index === parts.length - 1 || deadline.index < parts[index + 1].start)));
  const clause = parts[position].text.trim();
  if (NOT_OWED.test(clause)) return false;
  if (asksReader(clause)) return true;
  if (OTHERS_OWN.test(clause)) return false;
  // "By Friday, please send…" and "Please check the file, and send it by Friday".
  const rest = parts.filter((_, index) => index !== position).map(part => part.text);
  const leading = deadline.index - parts[position].start <= 2 && position === 0;
  if (leading && rest[0] !== undefined) {
    if (asksReader(rest[0])) return true;
    if (OTHERS_OWN.test(rest[0])) return false;
  }
  if (isRequest && (position === 0 || !rest.some(part => OTHERS_OWN.test(part)))) return true;
  if (isRequest && /^(?:can|could|would|will|please|kindly)\b/i.test(clause)) return true;
  return IMPERSONAL.test(clause);
}

/** The deadline this sentence sets for its reader, if any. */
export function readerDeadlineIn(sentence: string, sentAt: Date, messageId: string, isRequest: boolean): Deadline | null {
  let offset = 0;
  while (offset < sentence.length) {
    const found = deadlineIn(sentence.slice(offset), sentAt, messageId);
    if (!found) return null;
    const deadline = { ...found, index: found.index + offset, quote: sentence };
    if (owedByReader(sentence, deadline, isRequest)) return deadline;
    offset = deadline.index + deadline.phrase.length;
  }
  return null;
}
