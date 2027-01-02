import { describe, expect, it } from 'vitest';
import { describeMailSync, plainSyncText } from '../renderer/src/components/layout/MailSyncStatus';

const idle = {
  syncHealth: 'ready', syncStatusText: 'Ready', backfillProgress: 'All mail indexed',
  olderMailIndexing: false, fetchingInbox: false,
} as const;
const progress = 'Indexing older mail, 210 threads';
const loading = {
  ...idle, syncHealth: 'indexing', syncStatusText: progress, backfillProgress: progress, olderMailIndexing: true,
} as const;

describe('toolbar sync activity', () => {
  it('keeps progress in the details once and gives searches a single partial-results warning', () => {
    expect(describeMailSync(loading, false, 0)).toMatchObject({ label: 'Indexing mail', detail: progress });
    const search = describeMailSync(loading, true, 0);
    expect(search?.label).toBe('Partial results');
    expect(search?.detail.match(/210 threads/g)).toHaveLength(1);
    expect(describeMailSync(idle, true, 0)).toBeNull();
  });

  it('prioritizes connection problems and pending writes over background work', () => {
    expect(describeMailSync(idle, false, 1)).toMatchObject({ label: '1 pending', warning: true });
    expect(describeMailSync({ ...loading, syncHealth: 'paused' }, true, 0)?.label).toBe('Indexing paused');
    expect(describeMailSync({ ...loading, syncHealth: 'failed' }, true, 2)?.label).toBe('Sync failed');
    expect(describeMailSync({ ...loading, syncHealth: 'reconnect' }, true, 1)?.detail).toContain('waiting for Gmail');
  });
});

it('words sync progress plainly', () => {
  expect(plainSyncText('Indexing older mail, 1,210 threads')).toBe('Indexing older mail, 1,210 conversations');
  expect(plainSyncText('Gmail Reconciliation...')).toBe('Checking Gmail for changes…');
});
