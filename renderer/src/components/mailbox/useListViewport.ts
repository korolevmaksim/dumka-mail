// Scroll position, focus following and group jumps of the virtualized list.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INBOX_GROUP_KEY, groupOfKey } from '../../../../shared/inboxGroups';
import type { Decision } from '../../../../shared/types';
import {
  itemIndexForThread, listItemHeight, resolveCurrentSection, sectionJumpDestination, sectionJumpTargets,
  type ListItemMetrics, type MailboxListItem, type SectionJumpAnchor,
} from '../../lib/inboxListItems';
import { registerSectionJump } from '../../lib/sectionJumpBridge';
import { buildItemOffsets, calculateVariableVirtualWindow, scrollTopForItem } from '../../lib/virtualList';

export function useListViewport({ items, metrics, targetThreadId, focusedThreadId, hasOpened, grouped, reviewOpen, focus }: {
  items: MailboxListItem[];
  metrics: ListItemMetrics;
  targetThreadId: string | null;
  focusedThreadId: string | null;
  hasOpened: boolean;
  grouped: boolean;
  reviewOpen: boolean;
  focus: (threadId: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 0 });
  const heights = useMemo(() => items.map(item => listItemHeight(item, metrics)), [items, metrics]);
  const offsets = useMemo(() => buildItemOffsets(heights), [heights]);

  const syncViewport = useCallback((element: HTMLDivElement) => {
    setViewport(prev => {
      const next = { scrollTop: element.scrollTop, height: element.clientHeight };
      return Math.abs(prev.scrollTop - next.scrollTop) < 1 && Math.abs(prev.height - next.height) < 1 ? prev : next;
    });
  }, []);

  const scrollTo = useCallback((top: number) => {
    const element = listRef.current;
    if (!element) return 0;
    element.scrollTop = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight));
    const scrollTop = element.scrollTop;
    setViewport(prev => ({ ...prev, scrollTop }));
    return scrollTop;
  }, []);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    syncViewport(element);
    const observer = new ResizeObserver(() => syncViewport(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [syncViewport]);

  // Keep the focused / opened row in view, only when that row changes. Layout
  // is read through a ref so a list update never snaps the list back while the
  // user scrolls. A target that is not laid out yet stays pending.
  const layoutRef = useRef({ items, offsets, margin: metrics.sectionHeader, viewportHeight: viewport.height });
  layoutRef.current = { items, offsets, margin: metrics.sectionHeader, viewportHeight: viewport.height };
  const pendingRef = useRef<string | null>(null);
  // A jump places the list itself; the focus change it causes must not scroll again.
  const jumpFocusedRef = useRef<string | null>(null);
  useEffect(() => {
    pendingRef.current = jumpFocusedRef.current === targetThreadId ? null : targetThreadId;
    jumpFocusedRef.current = null;
  }, [targetThreadId]);
  const layoutReady = items.length > 0 && viewport.height > 0;
  useEffect(() => {
    const target = pendingRef.current;
    const element = listRef.current;
    if (!target || !layoutReady || !element) return;
    const layout = layoutRef.current;
    const itemIndex = itemIndexForThread(layout.items, target);
    if (itemIndex === -1) return;
    pendingRef.current = null;
    const next = scrollTopForItem({
      index: layout.offsets, itemIndex, viewportHeight: layout.viewportHeight,
      currentScrollTop: element.scrollTop, marginPx: layout.margin,
    });
    if (Math.abs(element.scrollTop - next) >= 1) scrollTo(next);
  }, [targetThreadId, layoutReady, items, scrollTo]);

  // Opening a group for review brings its header to the top.
  const wasOpen = useRef(reviewOpen);
  useEffect(() => {
    const opened = reviewOpen && !wasOpen.current;
    wasOpen.current = reviewOpen;
    if (!opened) return;
    const layout = layoutRef.current;
    const index = layout.items.findIndex(item => item.kind === 'sectionHeader' && item.group === 'lowPriority');
    if (index !== -1) scrollTo(layout.offsets.offsets[index] ?? 0);
  }, [reviewOpen, scrollTo]);

  // --- Group jump (`[` / `]`, the command palette) ---
  const targets = useMemo(() => (grouped ? sectionJumpTargets(items) : []), [items, grouped]);
  const [anchor, setAnchor] = useState<SectionJumpAnchor | null>(null);
  const targetItemIndex = useMemo(() => (targets.length > 0 ? itemIndexForThread(items, targetThreadId) : -1), [items, targets.length, targetThreadId]);
  const current = resolveCurrentSection({
    targets, offsets, scrollTop: viewport.scrollTop, viewportHeight: viewport.height,
    headerHeight: metrics.sectionHeader, targetItemIndex, targetThreadId, anchor,
  });
  // A jump counts only until the list scrolls or the keyboard moves.
  const anchorExpired = Boolean(anchor) && !current.anchored;
  useEffect(() => { if (anchorExpired) setAnchor(null); }, [anchorExpired]);

  const jumpTo = (decision: Decision): boolean => {
    const key = INBOX_GROUP_KEY[groupOfKey(decision)];
    const target = targets.find(candidate => candidate.decision === key);
    // A hidden list (the reader replaces it in a narrow window) has no viewport to move.
    if (!listRef.current || !target || viewport.height <= 0) return false;
    const scrollTop = scrollTo(offsets.offsets[target.index] ?? 0);
    // With a conversation open the list only scrolls.
    const focusMoves = !hasOpened && Boolean(target.firstThreadId);
    if (focusMoves && target.firstThreadId) {
      if (focusedThreadId !== target.firstThreadId) jumpFocusedRef.current = target.firstThreadId;
      focus(target.firstThreadId);
    }
    setAnchor({ decision: key, scrollTop, threadId: focusMoves ? target.firstThreadId : targetThreadId });
    return true;
  };
  const jumpBy = (delta: 1 | -1): boolean => {
    if (targets.length === 0 || viewport.height <= 0) return false;
    const destination = sectionJumpDestination(targets, current.decision, delta, current.atStart);
    // At the first / last group the key is handled and nothing moves.
    return destination ? jumpTo(destination.decision) : true;
  };
  const jumpRef = useRef({ jumpTo, jumpBy });
  jumpRef.current = { jumpTo, jumpBy };
  const hasTargets = targets.length > 0;
  useEffect(() => {
    if (!hasTargets) return;
    return registerSectionJump({ jumpTo: decision => jumpRef.current.jumpTo(decision), jumpBy: delta => jumpRef.current.jumpBy(delta) });
  }, [hasTargets]);

  const virtualWindow = useMemo(() => calculateVariableVirtualWindow({
    index: offsets, viewportHeight: viewport.height || 600, scrollTop: viewport.scrollTop, overscan: 8,
  }), [offsets, viewport.height, viewport.scrollTop]);

  return { listRef, viewport, syncViewport, heights, virtualWindow };
}
