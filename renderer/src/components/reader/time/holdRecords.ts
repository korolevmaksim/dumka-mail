// The holds made from the reader, one per conversation, remembered across
// restarts so the exact event can still be removed.
import { useSyncExternalStore } from 'react';
import type { HoldRecord } from './timePlan';

const STORAGE_KEY = 'dumka.reader.timeHolds';
const LIMIT = 50;

let records: HoldRecord[] | null = null;
const listeners = new Set<() => void>();

const FIELDS = ['accountId', 'threadId', 'calendarId', 'eventId', 'startAt', 'endAt'] as const;

export function parseHoldRecords(value: unknown): HoldRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is HoldRecord => Boolean(entry) && typeof entry === 'object'
    && (!('etag' in entry) || entry.etag === undefined || typeof entry.etag === 'string')
    && FIELDS.every(field => typeof (entry as Record<string, unknown>)[field] === 'string')).slice(-LIMIT);
}

function load(): HoldRecord[] {
  if (records) return records;
  try {
    records = parseHoldRecords(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '[]'));
  } catch {
    records = [];
  }
  return records;
}

function store(next: HoldRecord[]): void {
  records = next.slice(-LIMIT);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.warn('Could not remember the time hold:', error);
  }
  listeners.forEach(listener => listener());
}

export function getHoldRecord(accountId: string, threadId: string): HoldRecord | null {
  return load().find(record => record.accountId === accountId && record.threadId === threadId) ?? null;
}

export function saveHoldRecord(record: HoldRecord): void {
  store([...load().filter(entry => entry.accountId !== record.accountId || entry.threadId !== record.threadId), record]);
}

/** Forgets this hold only: a newer one of the same conversation stays. */
export function forgetHoldRecord(record: HoldRecord): void {
  store(load().filter(entry => entry.accountId !== record.accountId || entry.threadId !== record.threadId || entry.eventId !== record.eventId));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useHoldRecord(accountId: string, threadId: string): HoldRecord | null {
  const read = () => getHoldRecord(accountId, threadId);
  return useSyncExternalStore(subscribe, read, read);
}
