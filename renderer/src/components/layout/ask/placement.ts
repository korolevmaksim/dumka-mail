/** Where the floating Ask Dumka panel opens. All boxes are in window coordinates. */
export interface Box { left: number; top: number; right: number; bottom: number }

export interface AskPlacement { x: number; y: number; width: number; height: number }

const GAP = 12;
/** Below this the panel is not usable, so it may cover the reply instead. */
const MIN_HEIGHT_ABOVE_REPLY = 320;

/**
 * Beside the open conversation when there is room (over the list), so the
 * message and its reply stay readable. When the conversation fills the
 * window, above the reply if that leaves a usable height.
 */
export function placeAskPanel({ frame, top, reader, reply, size }: {
  frame: Box;
  /** Top of the workspace below the window's bar. */
  top: number;
  reader: Box | null;
  reply: Box | null;
  size: { width: number; height: number };
}): AskPlacement {
  const width = Math.min(size.width, frame.right - frame.left - GAP * 2);
  const y = top + GAP;
  const height = Math.min(size.height, frame.bottom - y - GAP);
  const beside = reader ? reader.left - width - GAP : Number.NEGATIVE_INFINITY;
  if (beside >= frame.left + GAP) return { x: beside, y, width, height };
  const x = frame.right - width - GAP * 2;
  const aboveReply = reader && reply ? reply.top - y - GAP : 0;
  return { x: Math.max(frame.left + GAP, x), y, width, height: aboveReply >= MIN_HEIGHT_ABOVE_REPLY ? Math.min(height, aboveReply) : height };
}
