import { describe, expect, it } from 'vitest';
import { proposedSlots, slotLabel, slotReply } from '../renderer/src/components/reader/facts/slots';
import { messageRequests } from '../renderer/src/components/reader/reply/requests';
import { sentences } from '../renderer/src/components/reader/source/messageText';
import { indexSummarySources, summarySource } from '../renderer/src/components/reader/source/summarySource';
import { dayStrip, daysAround, inviteDateBlock, inviteRepeat, inviteWhen, ownEvents, slotAvailability } from '../renderer/src/components/reader/time/slotAvailability';
import type { CalendarEvent, CalendarInvite, CalendarListEntry } from '../shared/types';

// Monday, January 11, 2027.
const SENT = new Date(2027, 0, 11, 10, 0);
const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute);
const requests = (bodyPlain: string) => messageRequests({ id: 'm1', receivedAt: SENT.toISOString(), bodyPlain, snippet: '' });
const due = (text: string) => requests(text).deadline?.at ?? null;
const slots = (text: string) => proposedSlots(sentences(text), SENT, 'm1', 30);
const starts = (text: string) => slots(text).map(slot => slot.start);

describe('deadlines for the reader', () => {
  it('ignores what the sender or somebody else owes', () => {
    for (const text of [
      'I need to confirm with our CISO by end of day tomorrow.',
      'I need to book the car by tonight if we go to the lake.',
      'We have to submit the report by Friday.',
      'I’ll send you the numbers by Wednesday.',
      'We will confirm the venue by Friday.',
      'They need to reply by Thursday.',
      'Our deadline is Friday.',
      'You don’t need to reply by Friday.',
      'The report was due Friday.',
      'Can you check this? I have to answer them before Friday.',
    ]) expect(due(text), text).toBeNull();
  });

  it('recognises what is asked of the reader', () => {
    const found = requests('Alex,\n\nI’m assembling the board deck and still need three things from you by Wednesday 5pm:\n\n1. Pilot conversion for Q3\n2. Net revenue retention\n3. One slide on risk\n\nA rough draft is fine.');
    expect(found.deadline?.at).toEqual(at(13, 17));
    expect(found.items).toHaveLength(1);
    expect(found.listed).toEqual(['Pilot conversion for Q3', 'Net revenue retention', 'One slide on risk']);
    expect(due('Could you let me know by tomorrow so I can confirm with our CISO?')).toEqual(at(12, 23, 59));
    expect(due('We need your approval by Thursday.')).toEqual(at(14, 23, 59));
    expect(due('I need this by Friday.')).toEqual(at(15, 23, 59));
    expect(due('The signed form is due on January 20.')).toEqual(at(20, 23, 59));
    expect(due('Deadline: January 20')).toEqual(at(20, 23, 59));
    expect(due('I’ll draft it by Tuesday, but please review it by Thursday.')).toEqual(at(14, 23, 59));
  });
});

describe('proposed meeting times', () => {
  it('reads ranges, alternatives and short weekdays from the day it was sent', () => {
    const found = slots('We’d like you on the design round. Are you free Wednesday 2:00–3:00pm? If not, Thursday 11:00 also works for the panel.');
    expect(found.map(slot => [slot.start, slot.end, slot.endStated])).toEqual([
      [at(13, 14), at(13, 15), true],
      [at(14, 11), at(14, 11, 30), false],
    ]);
    expect(found[0].phrase).toBe('Wednesday 2:00–3:00pm');
    expect(starts('Are you free Wed 14:00?')).toEqual([at(13, 14)]);
    expect(starts('Does 3pm on Friday work for you?')).toEqual([at(15, 15)]);
    expect(starts('How about tomorrow at 10:30?')).toEqual([at(12, 10, 30)]);
    expect(starts('Could we move the kickoff to Thursday 21 January at 10:00?')).toEqual([at(21, 10)]);
    expect(slots('Can you do Thursday 11-1pm?')[0]).toMatchObject({ start: at(14, 11), end: at(14, 13) });
  });

  it('reads several offers and lists', () => {
    expect(starts('Would Tuesday at 10am or 2pm work?')).toEqual([at(12, 10), at(12, 14)]);
    expect(starts('I’m available at these times:\n\n- Tuesday 10:00–10:30\n- Friday 15:00–15:30')).toEqual([at(12, 10), at(15, 15)]);
  });

  it('offers nothing that is ambiguous or not an offer', () => {
    for (const text of [
      'Are you free next Wednesday at 2pm?',
      'Are you free Monday at 2pm?',
      'Are you free Wednesday at 2:30?',
      'Are you free Wednesday at 2pm EST?',
      'Are you free Wednesday at 2pm your time?',
      'Are you free Friday, January 13 at 2pm?',
      'Are you free on 03/04/2027 at 2pm?',
      'Are you free Wednesday after 2pm?',
      'I’m not available Wednesday at 2pm.',
      'We met on Wednesday at 2pm.',
      'The release goes out Thursday 11:00.',
      'Please send it by Thursday 11:00.',
      'Production deploys are frozen from Friday 18:00 to Monday 09:00.',
      'Are you free Wednesday or Thursday at 2pm?',
    ]) expect(starts(text), text).toEqual([]);
  });

  it('writes the answer with the full date', () => {
    const [slot] = slots('Are you free Wednesday 2–3pm?');
    expect(slotLabel(slot, SENT)).toBe('Wed, Jan 13, 14:00–15:00');
    expect(slotReply(slot, true, SENT)).toBe('Wed, Jan 13, 14:00–15:00 works for me.');
    expect(slotReply(slot, false, SENT)).toContain('doesn’t work for me');
  });
});

describe('availability', () => {
  const event = (id: string, from: Date, to: Date, patch: Partial<CalendarEvent> = {}): CalendarEvent => ({
    id, accountId: 'me@x.test', calendarId: 'primary', summary: id, startAt: from.toISOString(), endAt: to.toISOString(),
    isAllDay: false, attendees: [], updatedAt: '', ...patch,
  });
  const loaded = daysAround([{ start: at(13, 14), end: at(13, 15) }]);

  it('says nothing outside what was loaded', () => {
    expect(slotAvailability([], null, at(13, 14), at(13, 15)).status).toBe('unknown');
    expect(slotAvailability([], loaded, at(14, 14), at(14, 15)).status).toBe('unknown');
  });

  it('counts only events that take time', () => {
    const ignored = [
      event('free', at(13, 14), at(13, 15), { transparency: 'transparent' }),
      event('no', at(13, 14), at(13, 15), { selfResponseStatus: 'declined' }),
    ];
    expect(slotAvailability(ignored, loaded, at(13, 14), at(13, 15)).status).toBe('free');
    expect(slotAvailability([...ignored, event('Sync', at(13, 14, 30), at(13, 16))], loaded, at(13, 14), at(13, 15)))
      .toMatchObject({ status: 'busy', event: { id: 'Sync' }, more: 0 });
  });

  it('leaves out other accounts and subscribed calendars', () => {
    const calendar = (id: string, patch: Partial<CalendarListEntry>) => ({ id, accountId: 'me@x.test', primary: false, selected: true, accessRole: 'owner', ...patch }) as CalendarListEntry;
    const events = [event('a', at(13, 9), at(13, 10), { calendarId: 'mine' }), event('b', at(13, 9), at(13, 10), { calendarId: 'holidays' }), event('c', at(13, 9), at(13, 10), { accountId: 'o@x.test' })];
    expect(ownEvents(events, [calendar('mine', { primary: true }), calendar('holidays', { accessRole: 'reader' })], 'me@x.test').map(e => e.id)).toEqual(['a']);
  });

  it('draws the hours around an invitation', () => {
    const invite: CalendarInvite = { uid: 'u', summary: 'Review', startAt: at(14, 15).toISOString(), endAt: at(14, 16).toISOString(), isAllDay: false, attendees: [] };
    const strip = dayStrip(invite, [event('Sync', at(14, 15, 30), at(14, 20)), event('Early', at(14, 8), at(14, 9))]);
    expect(strip?.ticks).toHaveLength(4);
    expect(strip?.event).toMatchObject({ left: 25, width: 25 });
    expect(strip?.others).toMatchObject([{ title: 'Sync', left: 37.5, width: 62.5 }]);
    expect(inviteDateBlock(invite)).toEqual({ month: 'Jan', day: '14' });
    expect(inviteRepeat(['RRULE:FREQ=WEEKLY;INTERVAL=2'])).toBe('Every 2 weeks');
    const allDay = { ...invite, isAllDay: true, startDate: '2027-01-14', endDate: '2027-01-15' };
    expect(dayStrip(allDay, [])).toBeNull();
    expect(inviteWhen(allDay, SENT)).toBe('Thu, Jan 14 · All day');
  });
});

describe('source of a summary bullet', () => {
  const index = indexSummarySources([
    ['Yuki Tanaka', 'Kicking off the feedback round for onboarding. Figma link is in the doc.'],
    ['Ben Carter', 'Step 2 asks for too much. Can we defer the workspace name?'],
    ['Nora Petrov', 'The plan picker must show annual pricing with the VAT note.'],
    ['Yuki Tanaka', 'I moved workspace name to after the first success moment.'],
    ['Inès Moreau', 'QA passed on Chrome, Safari and Firefox. Shipping with the Thursday release train.'],
  ].map(([senderName, bodyPlain], i) => ({ id: `m${i}`, senderName, senderEmail: 'x@x.test', bodyPlain, snippet: '' })));

  it('finds the message a bullet draws on', () => {
    expect(summarySource('QA passed on Chrome, Safari and Firefox; ships with Thursday’s release.', index)).toBe('m4');
    expect(summarySource('Finance requires annual pricing and a VAT note in the plan picker.', index)).toBe('m2');
    expect(summarySource('Workspace name moved after the first success moment.', index)).toBe('m3');
  });

  it('gives no link when unsure', () => {
    expect(summarySource('The discussion is going well overall.', index)).toBeNull();
    expect(summarySource('Workspace name.', index)).toBeNull();
    expect(summarySource('Ben Carter replied.', index)).toBeNull();
    expect(summarySource('La discussion avance bien.', index)).toBeNull();
  });
});
