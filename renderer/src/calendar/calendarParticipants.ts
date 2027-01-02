import type { CalendarAttendeeResponse, CalendarEvent } from '../../../shared/types';

export interface CalendarEventParticipant {
  email: string;
  displayName: string | null;
  responseStatus: CalendarAttendeeResponse | null;
  optional: boolean;
  isOrganizer: boolean;
  isSelf: boolean;
}

function normalizedEmail(email: string): string {
  return email.trim().toLocaleLowerCase();
}

export function calendarParticipantDisplayName(participant: Pick<CalendarEventParticipant, 'displayName' | 'email'>): string {
  return participant.displayName?.trim() || participant.email;
}

function calendarParticipantCompactName(participant: CalendarEventParticipant): string {
  const displayName = participant.displayName?.trim();
  if (displayName) return displayName.split(/\s+/)[0] || displayName;
  return participant.email.split('@')[0] || participant.email;
}

export function calendarEventParticipants(event: CalendarEvent): CalendarEventParticipant[] {
  const organizerEmail = event.organizerEmail?.trim() || null;
  const organizerKey = organizerEmail ? normalizedEmail(organizerEmail) : null;
  const selfKey = normalizedEmail(event.accountId);
  const participants = new Map<string, CalendarEventParticipant>();

  if (organizerEmail && organizerKey) {
    participants.set(organizerKey, {
      email: organizerEmail,
      displayName: null,
      responseStatus: null,
      optional: false,
      isOrganizer: true,
      isSelf: organizerKey === selfKey,
    });
  }

  for (const attendee of event.attendees) {
    const email = attendee.email.trim();
    const key = normalizedEmail(email);
    if (!key) continue;
    const existing = participants.get(key);
    participants.set(key, {
      email,
      displayName: attendee.displayName?.trim() || existing?.displayName || null,
      responseStatus: attendee.responseStatus || existing?.responseStatus || null,
      optional: attendee.optional === true,
      isOrganizer: existing?.isOrganizer === true || key === organizerKey,
      isSelf: key === selfKey,
    });
  }

  return [...participants.values()];
}

/** Google names a secondary or subscribed calendar as the organizer of its own events. */
function isCalendarAddress(email: string): boolean {
  return /@(?:group|resource|group\.v|import)\.calendar\.google\.com$/i.test(email.trim());
}

/**
 * The people to list for an event. Empty for a solo event: nobody but the
 * person themselves, or a single organizer and no guests.
 */
export function calendarEventGuests(event: CalendarEvent): CalendarEventParticipant[] {
  const participants = calendarEventParticipants(event);
  if (participants.length <= 1 || participants.every(participant => participant.isSelf)) return [];
  const people = participants.filter(participant => !isCalendarAddress(participant.email));
  return people.some(participant => !participant.isSelf) ? people : [];
}

/** Everyone except the person themselves. */
export function calendarOtherParticipants(event: CalendarEvent): CalendarEventParticipant[] {
  return calendarEventGuests(event).filter(participant => !participant.isSelf);
}

export function calendarParticipantPreview(event: CalendarEvent): string | null {
  if (event.attendees.length === 0) return null;
  const others = calendarOtherParticipants(event);
  const lead = others[0];
  if (!lead) return null;
  const remainingCount = others.length - 1;
  return `${calendarParticipantCompactName(lead)}${remainingCount > 0 ? ` +${remainingCount}` : ''}`;
}

export function calendarParticipantsAccessibleLabel(event: CalendarEvent): string | null {
  const participants = calendarEventGuests(event);
  if (participants.length === 0) return null;
  const names = participants.map(participant => calendarParticipantDisplayName(participant)).join(', ');
  return `${participants.length} participants: ${names}`;
}
