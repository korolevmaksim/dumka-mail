import { useLayoutEffect, useRef } from 'react';

interface MessageTarget {
  accountId: string;
  threadId: string;
  messageId: string;
}

interface Reader {
  accountId: string;
  threadId: string;
  onJump: (messageId: string) => void;
}

let pending: MessageTarget | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;
let reader: Reader | null = null;

function clearPending() {
  pending = null;
  clearTimeout(expiry);
  expiry = undefined;
}

function deliver() {
  if (!pending || reader?.accountId !== pending.accountId || reader.threadId !== pending.threadId) return;
  const { messageId } = pending;
  clearPending();
  reader.onJump(messageId);
}

/** Request before opening the thread. An already mounted reader can jump immediately. */
export function requestMessageJump(target: MessageTarget) {
  clearPending();
  pending = target;
  expiry = setTimeout(clearPending, 10_000);
  deliver();
}

export function registerMessageReader(next: Reader) {
  reader = next;
  deliver();
  return () => {
    if (reader === next) reader = null;
  };
}

/** Mount with the ready conversation, or retain the delivered id until it is ready. */
export function useMessageJump(accountId: string, threadId: string, onJump: (messageId: string) => void) {
  const latest = useRef(onJump);
  useLayoutEffect(() => { latest.current = onJump; });
  useLayoutEffect(() => registerMessageReader({
    accountId, threadId, onJump: messageId => latest.current(messageId),
  }), [accountId, threadId]);
}
