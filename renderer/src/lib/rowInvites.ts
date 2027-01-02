// When an unanswered invitation starts, for the rows of the inbox. Read from
// the calendar data already stored with the message: nothing is fetched.
import { useEffect, useState } from 'react';
import { calendarInvitesFromMessage, isCalendarInviteAttachment } from '../../../shared/calendar';
import type { DecisionEntry } from '../../../shared/decision';
import { threadEntryKey } from '../../../shared/inboxSections';
import { threadNeedsInviteAnswer } from '../../../shared/inviteRsvp';
import type { CalendarEvent, CalendarInvite, MailMessage, MailThread } from '../../../shared/types';

export interface RowInvite {
  uid: string;
  startAt: string;
  endAt: string;
  isAllDay: boolean;
  startDate?: string | null;
}

const MAX_INVITES = 12;
/** Per conversation and last message; null when its data is not stored here. */
const cache = new Map<string, RowInvite | null>();

const cacheKey = (thread: MailThread) => `${threadEntryKey(thread)}:${thread.signals?.lastMessageId || thread.lastMessageAt}`;

/** The invitation an answer would go to: the same choice `loadThreadInvite` makes. */
export function inviteOfMessages(messages: readonly MailMessage[]): RowInvite | null {
  const newestFirst = [...messages].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const message = newestFirst.find(candidate => candidate.attachments.some(isCalendarInviteAttachment));
  if (!message) return null;
  const invites: CalendarInvite[] = calendarInvitesFromMessage(message);
  const invite = invites.find(entry => (entry.method || '').toUpperCase() === 'REQUEST') || invites[0];
  if (!invite || !Number.isFinite(Date.parse(invite.startAt))) return null;
  return { uid: invite.uid, startAt: invite.startAt, endAt: invite.endAt, isAllDay: invite.isAllDay, startDate: invite.startDate };
}

/**
 * The start to show. Null for an event that is over, and when the calendar
 * holds the same event at another time: then the row cannot be sure.
 */
export function shownInviteStart(invite: RowInvite | null | undefined, accountId: string, events: readonly CalendarEvent[], now: number = Date.now()): Date | null {
  if (!invite) return null;
  const start = Date.parse(invite.startAt);
  const end = Date.parse(invite.endAt);
  if ((Number.isFinite(end) ? end : start) < now) return null;
  const same = events.filter(event => event.iCalUID === invite.uid && event.accountId.toLowerCase() === accountId.toLowerCase());
  if (same.length > 0 && !same.some(event => event.status !== 'cancelled'
    && (invite.isAllDay ? event.startDate === invite.startDate : Date.parse(event.startAt) === start))) return null;
  if (invite.isAllDay && invite.startDate) {
    const [year, month, day] = invite.startDate.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(start);
}

/** Stored invitations of the first unanswered ones among `entries`, by thread key. */
export function useRowInvites(entries: readonly DecisionEntry[]): ReadonlyMap<string, RowInvite> {
  const [known, setKnown] = useState<ReadonlyMap<string, RowInvite>>(() => new Map());
  useEffect(() => {
    const threads = entries.map(entry => entry.thread).filter(threadNeedsInviteAnswer).slice(0, MAX_INVITES);
    let active = true;
    const publish = () => {
      if (!active) return;
      const next = new Map<string, RowInvite>();
      for (const thread of threads) {
        const invite = cache.get(cacheKey(thread));
        if (invite) next.set(threadEntryKey(thread), invite);
      }
      setKnown(previous => (previous.size === 0 && next.size === 0 ? previous : next));
    };
    publish();
    const missing = threads.filter(thread => !cache.has(cacheKey(thread)));
    if (missing.length > 0) {
      void (async () => {
        for (const thread of missing) {
          if (!active) return;
          try {
            cache.set(cacheKey(thread), inviteOfMessages(await window.electronAPI.listMessagesForThread(thread.accountId, thread.id)));
          } catch (error) {
            console.error('Could not read the invitation time:', error);
          }
        }
        publish();
      })();
    }
    return () => { active = false; };
  }, [entries]);
  return known;
}
