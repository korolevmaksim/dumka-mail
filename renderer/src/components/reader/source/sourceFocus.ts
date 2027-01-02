// "Show me where that is written": one request at a time, from a question, a
// fact, the time strip or the attachment shelf, to a message in this conversation.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

export interface SourceFocus {
  messageId: string;
  /** The exact words, or null for the message as a whole. */
  quote: string | null;
  /** Distinguishes two requests for the same place. */
  nonce: number;
}

export const READER_PANE_ID = 'thread-reader-pane';
const TOP_MARGIN = 16;
/** Mail is measured again after it renders (see SafeHtmlRenderer), which moves everything below it. */
const SETTLE_MS = [60, 160, 400, 1100];

/** First message that has to be rendered so the requested one is among them. */
export function windowStartFor(visibleStart: number, focusIndex: number): number {
  return focusIndex < 0 ? visibleStart : Math.min(visibleStart, focusIndex);
}

/** Scroll position that shows the target: untouched when it is already comfortably in view. */
export function scrollTopFor(pane: { scrollTop: number; top: number; height: number }, target: { top: number; height: number }): number {
  const offset = target.top - pane.top;
  const fits = offset >= TOP_MARGIN && offset + Math.min(target.height, pane.height / 2) <= pane.height - TOP_MARGIN;
  return fits ? pane.scrollTop : Math.max(0, pane.scrollTop + offset - (target.height > pane.height / 2 ? TOP_MARGIN : pane.height / 4));
}

export function scrollPaneTo(element: Element): void {
  const pane = document.getElementById(READER_PANE_ID);
  if (!pane) return;
  const paneBox = pane.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  pane.scrollTop = scrollTopFor({ scrollTop: pane.scrollTop, top: paneBox.top, height: paneBox.height }, box);
}

/** Start at the newest message when what is above it pushes it out of view. */
export function useOpenAtNewest(key: string, ready: boolean, list: RefObject<HTMLElement | null>, skip: boolean): void {
  const opened = useRef('');
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!ready || opened.current === key) return;
    opened.current = key;
    const cards = () => list.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [];
    if (skip || cards().length < 2) return;
    stopRef.current = settleWhileLoading(() => {
      const pane = document.getElementById(READER_PANE_ID);
      const newest = Array.from(cards()).at(-1);
      if (!pane || !newest) return;
      const offset = newest.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
      pane.scrollTop = offset > pane.clientHeight * 0.55 ? offset - TOP_MARGIN : 0;
    });
  }, [key, list, ready, skip]);
  useEffect(() => () => stopRef.current?.(), []);
}

/** Repeats a scroll while mail is measured; the person's own scrolling always wins. */
function settleWhileLoading(settle: () => void): () => void {
  const events = ['wheel', 'pointerdown', 'keydown'] as const;
  settle();
  const timers = SETTLE_MS.map(delay => setTimeout(settle, delay));
  const stop = () => {
    timers.forEach(clearTimeout);
    events.forEach(type => window.removeEventListener(type, stop, true));
  };
  events.forEach(type => window.addEventListener(type, stop, { capture: true, passive: true }));
  return stop;
}

interface FocusOptions {
  focus: SourceFocus | null;
  ready: boolean;
  index: number;
  list: RefObject<HTMLElement | null>;
  onMissing?: () => void;
}

/** Brings the requested message into view once, and keeps it there while the mail around it settles. */
export function useFocusedMessage({ focus, ready, index, list, onMissing }: FocusOptions): void {
  const handled = useRef(0);
  const stopRef = useRef<(() => void) | null>(null);
  const missing = useRef(onMissing);
  useLayoutEffect(() => { missing.current = onMissing; });

  useEffect(() => {
    if (!focus || !ready || handled.current === focus.nonce) return;
    handled.current = focus.nonce;
    if (index < 0) {
      missing.current?.();
      return;
    }
    const card = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [])
      .find(element => element.dataset.messageId === focus.messageId);
    const settle = () => {
      const element = card();
      if (element) scrollPaneTo(element.querySelector('[data-quote-current]') ?? element);
    };
    card()?.focus({ preventScroll: true });
    stopRef.current?.();
    stopRef.current = settleWhileLoading(settle);
  }, [focus, index, list, ready]);

  useEffect(() => () => stopRef.current?.(), []);
}
