// Which conversations a batch action touches. Thread ids are unique only
// within one account, so callers that know the account pass it along.

export interface BatchTarget {
  accountId: string;
  id: string;
}

export interface BatchScope {
  /** One entry per conversation acted on; `accountId` is null for an id that is not loaded. */
  targets: Array<{ id: string; accountId: string | null }>;
  includes: (thread: BatchTarget) => boolean;
}

const keyOf = (thread: BatchTarget) => `${thread.accountId}\u0000${thread.id}`;

/**
 * With `scoped`, exactly those conversations of those accounts. Without it,
 * bare ids keep their meaning: the first loaded conversation with that id.
 */
export function batchScope(threadIds: readonly string[], loaded: readonly BatchTarget[], scoped?: readonly BatchTarget[]): BatchScope {
  if (scoped) {
    const unique = new Map(scoped.map(target => [keyOf(target), { id: target.id, accountId: target.accountId }]));
    return { targets: Array.from(unique.values()), includes: thread => unique.has(keyOf(thread)) };
  }
  const ids = new Set(threadIds);
  return {
    targets: threadIds.map(id => ({ id, accountId: loaded.find(thread => thread.id === id)?.accountId ?? null })),
    includes: thread => ids.has(thread.id),
  };
}
