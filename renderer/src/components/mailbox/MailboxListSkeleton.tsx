import type { ListItemMetrics } from '../../lib/inboxListItems';
import './mailbox.css';

/** Bar widths in percent of their column, cycled so the rows do not look like a grid. */
const SENDER_WIDTHS = [32, 44, 26, 38, 30, 46, 35, 24];
const SUBJECT_WIDTHS = [78, 52, 91, 64, 43, 85, 58, 70];
const PREVIEW_WIDTHS = [92, 70, 84, 56, 96, 62, 78, 88];

/** Rows before the second group header in the grouped inbox. */
const FIRST_SECTION_ROWS = 4;
const MAX_ROWS = 40;

type SkeletonItem = { kind: 'header' } | { kind: 'row'; index: number };

/**
 * What the placeholder list holds: enough rows to fill the viewport and no more
 * (they are clipped, never scrolled). The grouped inbox gets two headers.
 */
export function mailboxSkeletonItems(input: {
  sectioned: boolean;
  metrics: ListItemMetrics;
  viewportHeight: number;
}): SkeletonItem[] {
  const { sectioned, metrics } = input;
  const available = input.viewportHeight > 0 ? input.viewportHeight : 600;
  const items: SkeletonItem[] = [];
  let used = 0;
  let rows = 0;
  while (used < available && rows < MAX_ROWS) {
    if (sectioned && (rows === 0 || rows === FIRST_SECTION_ROWS)) {
      items.push({ kind: 'header' });
      used += metrics.sectionHeader;
    }
    items.push({ kind: 'row', index: rows });
    used += Math.max(1, metrics.row);
    rows += 1;
  }
  return items;
}

function Bar({ width }: { width: string }) {
  return <span className="mailbox-skeleton-bar" style={{ width }} />;
}

/**
 * Placeholder rows for a mailbox whose conversations are still being read,
 * indexed or filtered. Rows keep the real rows' heights and columns, so the
 * list does not jump when the conversations replace them.
 */
export function MailboxListSkeleton({ sectioned, metrics, viewportHeight, showAvatars }: {
  sectioned: boolean;
  metrics: ListItemMetrics;
  viewportHeight: number;
  showAvatars: boolean;
}) {
  const items = mailboxSkeletonItems({ sectioned, metrics, viewportHeight });
  return (
    <div data-mailbox-skeleton={sectioned ? 'sections' : 'flat'} role="status" aria-live="polite" aria-busy="true"
      className="mailbox-skeleton ml-skel">
      <span className="sr-only">Loading conversations…</span>
      {items.map((item, position) => {
        if (item.kind === 'header') {
          return (
            <div key={`header-${position}`} aria-hidden="true" style={{ height: metrics.sectionHeader }} className="ml-plain-head">
              <Bar width={position === 0 ? '72px' : '96px'} />
            </div>
          );
        }
        const pick = (widths: number[]) => `${widths[item.index % widths.length]}%`;
        return (
          <div key={`row-${item.index}`} aria-hidden="true" style={{ height: metrics.row }} className="ml-row">
            <span className="ml-lead">
              {showAvatars && <span className="mailbox-skeleton-bar" style={{ width: metrics.avatar, height: metrics.avatar }} />}
            </span>
            <span className="ml-body">
              <span className="ml-l justify-between"><Bar width={pick(SENDER_WIDTHS)} /><Bar width="32px" /></span>
              <span className="ml-l"><Bar width={pick(SUBJECT_WIDTHS)} /></span>
              <span className="ml-l"><Bar width={pick(PREVIEW_WIDTHS)} /></span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
