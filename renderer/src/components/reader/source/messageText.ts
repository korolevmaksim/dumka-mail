// What a sender wrote, as sentences that can be quoted word for word. Runs on
// this computer only; nothing here talks to a model.
//
// A message with a real plain-text part is read through `ownAuthoredText`, which
// cuts quoted mail in many languages. An HTML-only message keeps its block
// structure through an inert document, so quoted blocks can be dropped whole.
import { ownAuthoredText, stripSignature } from '../../../../../shared/replyStyle';
import { stripQuotedHistory } from '../../../../../shared/agentPrompts';
import { MAIL_HTML_SCAN_LIMIT } from '../../../../../shared/htmlScan';
import { hasRenderableHtmlBody } from '../../../../../shared/messageBody';
import type { MailMessage } from '../../../../../shared/types';
import { hasQuote } from './quoteLocator';

/** Longer text is cut: requests are near the top, and the scan must stay cheap. */
export const READABLE_TEXT_MAX = 20_000;
const SENTENCE_MAX = 320;

export type MessageTextSource = Pick<MailMessage, 'bodyPlain' | 'bodyHtml' | 'snippet'>;

/** The few DOM members the walk reads, so it can be tested without a browser. */
export interface TextNodeLike {
  nodeType: number;
  nodeValue?: string | null;
  tagName?: string;
  childNodes: ArrayLike<TextNodeLike>;
  getAttribute?: (name: string) => string | null;
}

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE', 'BLOCKQUOTE', 'SVG']);
const BLOCK_TAGS = new Set([
  'P', 'DIV', 'LI', 'UL', 'OL', 'TR', 'TABLE', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'PRE', 'HR', 'DL', 'DT', 'DD',
]);
const QUOTE_CLASS = /(?:^|\s)(?:gmail_quote|gmail_attr|gmail_signature|moz-cite-prefix|moz-signature|yahoo_quoted)(?:\s|$)/i;
/** Outlook puts the quoted message after this element, as siblings. */
const QUOTE_START_ID = /^(?:divRplyFwdMsg|appendonsend|x_divRplyFwdMsg)$/i;
const HIDDEN_STYLE = /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|pt|em|;|$)|mso-hide\s*:\s*all/i;

/** Visible text with one line per block, without quoted mail. */
export function blockText(root: TextNodeLike): string {
  const parts: string[] = [];
  let length = 0;
  let stopped = false;

  const visit = (node: TextNodeLike) => {
    if (stopped || length > READABLE_TEXT_MAX) return;
    if (node.nodeType === 3) {
      const text = (node.nodeValue || '').replace(/[\s\u200b\u200c\u00ad\ufeff]+/g, ' ');
      parts.push(text);
      length += text.length;
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 9) return;
    const tag = (node.tagName || '').toUpperCase();
    if (SKIPPED_TAGS.has(tag)) return;
    const attribute = (name: string) => node.getAttribute?.(name) || '';
    if (QUOTE_START_ID.test(attribute('id'))) {
      stopped = true;
      return;
    }
    if (QUOTE_CLASS.test(attribute('class')) || HIDDEN_STYLE.test(attribute('style')) || node.getAttribute?.('hidden') != null) return;
    if (tag === 'BR') {
      parts.push('\n');
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    if (block) parts.push('\n\n');
    for (let index = 0; index < node.childNodes.length; index += 1) visit(node.childNodes[index]);
    if (block) parts.push('\n\n');
  };

  visit(root);
  return parts.join('').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function htmlBlockText(html: string): string | null {
  if (html.length > MAIL_HTML_SCAN_LIMIT || typeof DOMParser === 'undefined') return null;
  try {
    // An inert document: no scripts run and nothing is fetched.
    return blockText(new DOMParser().parseFromString(html, 'text/html').body as unknown as TextNodeLike);
  } catch {
    return null;
  }
}

export interface ReadableMessage {
  text: string;
  /** Text of the formatted view, when that is what the reader shows and it could be read. */
  shown: string | null;
}

export function readableMessage(message: MessageTextSource): ReadableMessage {
  const html = (message.bodyHtml || '').trim();
  const showsHtml = Boolean(html) && hasRenderableHtmlBody(html, message.bodyPlain);
  const shown = showsHtml ? htmlBlockText(html) : null;
  const authored = ownAuthoredText(message) || (shown ? stripQuotedHistory(shown) : '');
  return { text: stripSignature(authored).slice(0, READABLE_TEXT_MAX), shown };
}

const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|prof|no|approx|inc|ltd|jr|sr|st|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|[a-z])\.$/i;
const SENTENCE_END = /[.!?…。！？؟]+["'”’»)\]]*(?=\s|$)|[。！？]/g;
const LIST_ITEM = /^\s*(?:[-*•–]|\d{1,2}[.)])\s+/;
const GREETING = /^(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\b[^,.!?:\n]{0,40}[,!:]\s*/i;

/** Lines that belong to one paragraph, with soft wraps joined. */
function paragraphs(text: string): string[] {
  const out: string[] = [];
  let current = '';
  const flush = () => {
    const value = current.replace(/\s+/g, ' ').trim();
    if (value) out.push(value);
    current = '';
  };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) {
      flush();
      continue;
    }
    if (LIST_ITEM.test(line)) flush();
    current += `${current ? ' ' : ''}${line.replace(LIST_ITEM, '')}`;
    // "Hi Alex," alone on its line is a greeting, not the start of the sentence below.
    if (/^.{1,40},\s*$/.test(line)) flush();
  }
  flush();
  return out;
}

export function sentences(text: string): string[] {
  const out: string[] = [];
  const push = (value: string) => {
    const sentence = value.trim().replace(GREETING, '').trim();
    if (sentence && sentence.length <= SENTENCE_MAX) out.push(sentence);
  };
  for (const paragraph of paragraphs(text)) {
    let start = 0;
    SENTENCE_END.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = SENTENCE_END.exec(paragraph)) !== null) {
      const end = match.index + match[0].length;
      const next = paragraph.slice(end).trimStart();
      const onlyPeriod = match[0].startsWith('.') && match[0].length === 1;
      // "by 3 p.m. today", "No. 4": the sentence goes on.
      if (onlyPeriod && next && (ABBREVIATION.test(paragraph.slice(start, end)) || /^\p{Ll}/u.test(next))) continue;
      push(paragraph.slice(start, end));
      start = end;
    }
    push(paragraph.slice(start));
  }
  return out;
}

/** Sentences of a message that can be pointed at in what the reader shows. */
export function quotableSentences(message: MessageTextSource): string[] {
  const { text, shown } = readableMessage(message);
  const found = sentences(text);
  // The plain part may say something the formatted view does not; never ask about words that are not on screen.
  return shown === null ? found : found.filter(sentence => hasQuote(shown, sentence));
}

/** The list that directly follows `lead` (a sentence ending in a colon), item by item. */
export function listAfter(message: MessageTextSource, lead: string): string[] {
  if (!/:\s*$/.test(lead)) return [];
  const { text, shown } = readableMessage(message);
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const tail = lead.trim().slice(-24).replace(/\s+/g, ' ');
  const start = lines.findIndex(line => line.replace(/\s+/g, ' ').trim().endsWith(tail));
  if (start < 0) return [];
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) {
      if (items.length > 0) break;
      continue;
    }
    if (!LIST_ITEM.test(line)) break;
    const item = line.replace(LIST_ITEM, '').replace(/\s+/g, ' ').trim();
    if (item && item.length <= SENTENCE_MAX && (shown === null || hasQuote(shown, item))) items.push(item);
  }
  return items;
}
