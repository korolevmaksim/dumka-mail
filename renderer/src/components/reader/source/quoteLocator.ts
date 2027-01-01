// Finds a quoted sentence inside rendered text. Only letters and digits are
// compared, so soft wraps, `*bold*` marks and typographic quotes do not hide it;
// the position returned still covers the exact characters on screen.

const WORD_CHAR = /[\p{L}\p{N}]/u;

export interface QuotePosition {
  startPart: number;
  startOffset: number;
  endPart: number;
  /** Exclusive. */
  endOffset: number;
}

function fold(value: string): string {
  let out = '';
  for (const char of value) if (WORD_CHAR.test(char)) out += char.toLowerCase();
  return out;
}

export function hasQuote(text: string, quote: string): boolean {
  const needle = fold(quote);
  return needle.length > 0 && fold(text).includes(needle);
}

/** `parts` are consecutive text runs (text nodes); the quote may span several. */
export function locateQuote(parts: readonly string[], quote: string): QuotePosition | null {
  const needle = fold(quote);
  if (!needle) return null;
  let haystack = '';
  const origins: Array<[part: number, offset: number, length: number]> = [];
  parts.forEach((part, partIndex) => {
    let offset = 0;
    for (const char of part) {
      if (WORD_CHAR.test(char)) {
        const folded = char.toLowerCase();
        haystack += folded;
        // Lower-casing may lengthen a letter; each unit points back to it.
        for (let unit = 0; unit < folded.length; unit += 1) origins.push([partIndex, offset, char.length]);
      }
      offset += char.length;
    }
  });
  const index = haystack.indexOf(needle);
  if (index < 0) return null;
  const start = origins[index];
  const end = origins[index + needle.length - 1];
  const tail = parts[end[0]].slice(end[1] + end[2]);
  // Keep the closing punctuation that belongs to the quote ("today?").
  const wanted = /[^\p{L}\p{N}\s]+$/u.exec(quote.trim())?.[0] || '';
  const kept = wanted && tail.startsWith(wanted) ? wanted.length : 0;
  return { startPart: start[0], startOffset: start[1], endPart: end[0], endOffset: end[1] + end[2] + kept };
}

export interface QuoteSegment {
  text: string;
  /** Index into the quotes passed in; -1 for text between them. */
  quote: number;
}

/** Splits plain text around its quotes, in reading order. Quotes that overlap an earlier one stay plain. */
export function segmentQuotes(text: string, quotes: readonly string[]): QuoteSegment[] {
  const found = quotes
    .map((quote, index) => ({ index, at: locateQuote([text], quote) }))
    .filter((entry): entry is { index: number; at: QuotePosition } => entry.at !== null)
    .sort((a, b) => a.at.startOffset - b.at.startOffset);
  const out: QuoteSegment[] = [];
  let cursor = 0;
  for (const { index, at } of found) {
    if (at.startOffset < cursor) continue;
    if (at.startOffset > cursor) out.push({ text: text.slice(cursor, at.startOffset), quote: -1 });
    out.push({ text: text.slice(at.startOffset, at.endOffset), quote: index });
    cursor = at.endOffset;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), quote: -1 });
  return out;
}

/** The quote as a live range in a rendered document; null when its words are not there. */
export function quoteRange(root: HTMLElement, quote: string): Range | null {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = (node as Text).parentElement;
    if (parent && !/^(?:SCRIPT|STYLE|NOSCRIPT)$/i.test(parent.tagName)) nodes.push(node as Text);
  }
  const position = locateQuote(nodes.map(node => node.data), quote);
  if (!position) return null;
  const range = doc.createRange();
  range.setStart(nodes[position.startPart], position.startOffset);
  range.setEnd(nodes[position.endPart], position.endOffset);
  return range;
}
