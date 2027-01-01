import type { SnippetTemplate } from '../../../../shared/types';
import { availabilitySlotsHtml, findAvailabilitySlots, findAvailabilitySlotsFromBusyIntervals, freeBusyWarningMessage, type CalendarAvailabilitySlot } from '../../../../shared/calendarAvailability';
import { createSnippetTemplateId, renderDefaultSnippetHtml, renderSnippetTemplateHtml } from '../../../../shared/snippets';
import { escapeHtml } from '../../../../shared/draftHtml';
import { normalizeLinkUrl } from '../../lib/linkUrl';
import { emitToast } from '../../lib/toastBus';
import type { useAppStore } from '../../stores/AppStore';
import { sameDraft } from './composeAI';
import type { DraftEditorProps } from './DraftBody';

type Store = Pick<ReturnType<typeof useAppStore>,
  'settings' | 'getActiveDraft' | 'updateSettings' | 'googleIntegrationStatus' | 'authorizeGoogleIntegration'
  | 'syncCalendarAgenda' | 'queryCalendarFreeBusy'>;

export function composeActions(store: Store, { draft, editorRef }: DraftEditorProps, close: () => void) {
  const { settings, getActiveDraft } = store;
  const { calendar, snippets, compose, profile } = settings;
  const accountId = draft.accountId;
  const valid = () => sameDraft(draft, getActiveDraft()) && editorRef.current !== null;

  async function ensureCalendar() {
    const status = store.googleIntegrationStatus?.accountId === accountId
      ? store.googleIntegrationStatus
      : await window.electronAPI.getGoogleIntegrationStatus(accountId);
    if (!valid()) return false;
    if (!status.calendarEnabled) await store.authorizeGoogleIntegration('calendar', accountId);
    return valid();
  }

  function insertSnippet(template?: SnippetTemplate) {
    const current = getActiveDraft();
    if (!sameDraft(draft, current)) return;
    const signed = current.bodyHtml?.includes('gmail_signature');
    const html = template
      ? renderSnippetTemplateHtml(signed ? { ...template, includeSignature: false } : template, snippets, compose, profile, accountId)
      : renderDefaultSnippetHtml(signed ? { ...snippets, includeSignature: false } : snippets, compose, profile, accountId);
    if (!html) {
      emitToast({ type: 'info', message: template ? 'Snippet template is empty.' : 'No default snippet configured.' });
      return;
    }
    editorRef.current?.insertHtml(html);
    close();
  }

  async function saveSnippet() {
    const current = getActiveDraft();
    if (!sameDraft(draft, current)) return;
    const body = current.bodyPlain.trim();
    if (!body) {
      emitToast({ type: 'warning', message: 'Write a body before saving a snippet.' });
      return;
    }
    const title = current.subject.trim() || 'New snippet';
    try {
      await store.updateSettings(s => {
        s.snippets.enabled = true;
        const id = createSnippetTemplateId(title, s.snippets.templates);
        s.snippets.templates = [...s.snippets.templates, {
          id, title, trigger: '', body, includeSignature: s.snippets.includeSignature,
        }];
      });
      close();
      emitToast({ type: 'success', message: 'Saved as a snippet template.' });
    } catch {
      emitToast({ type: 'error', message: 'Could not save the snippet.' });
    }
  }

  async function insertSchedulingLink(provider: 'calendly' | 'calCom' | 'googleMeet') {
    if (!valid()) return;
    try {
      let url: string | null | undefined;
      if (provider === 'googleMeet') {
        const source = getActiveDraft();
        if (!source || !(await ensureCalendar()) || source !== getActiveDraft()) return;
        // The store shortcut appends to whichever draft is active after the
        // network call. Insert once through the originating editor instead.
        const event = await window.electronAPI.createGoogleMeetDraftEvent(accountId, {
          summary: source.subject || 'Meeting',
          attendees: [...source.to, ...source.cc].map(person => person.email).filter(Boolean),
          durationMinutes: calendar.defaultMeetingDurationMinutes,
        });
        void store.syncCalendarAgenda(accountId).catch(() => {
          emitToast({ type: 'warning', message: 'The meeting was created. Calendar refresh failed.' });
        });
        url = event.conferenceUrl || event.htmlLink;
        if (!url || !valid()) {
          emitToast({ type: 'warning', message: 'The meeting was created. Its link was not added to the draft.' });
          return;
        }
      } else {
        url = provider === 'calendly' ? calendar.calendlyUrl : calendar.calComUrl;
      }
      const normalized = normalizeLinkUrl(url);
      const name = provider === 'googleMeet' ? 'Google Meet' : provider === 'calendly' ? 'Calendly' : 'Cal.com';
      if (!normalized || !/^https?:/.test(normalized)) {
        emitToast({ type: 'warning', message: `Add a valid ${name} URL in Calendar settings.` });
        return;
      }
      const link = escapeHtml(normalized);
      const intro = provider === 'googleMeet' ? 'Google Meet' : 'Book a time';
      editorRef.current?.insertHtml(`<p>${intro}: <a href="${link}" target="_blank" rel="noreferrer">${link}</a></p>`);
      close();
      emitToast({ type: 'success', message: `${name} link inserted.` });
    } catch (error) {
      console.error('Scheduling link insert failed:', error);
      emitToast({ type: 'error', message: 'Could not insert scheduling link.' });
    }
  }

  const insertAvailability = async () => {
    if (!valid()) return;
    try {
      const source = getActiveDraft();
      if (!source || !(await ensureCalendar()) || source !== getActiveDraft()) return;
      const attendeeEmails = [...source.to, ...source.cc]
        .map(recipient => recipient.email.trim())
        .filter(Boolean);
      const now = new Date();
      let slots: CalendarAvailabilitySlot[];
      let intro = 'A few times that work for me:';

      if (attendeeEmails.length > 0) {
        const rangeEnd = new Date(now);
        rangeEnd.setDate(rangeEnd.getDate() + Math.max(1, Math.floor(calendar.availabilityLookaheadDays || 5)));
        const result = await store.queryCalendarFreeBusy({
          timeMin: now.toISOString(),
          timeMax: rangeEnd.toISOString(),
          attendees: attendeeEmails,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }, draft.accountId);
        if (!valid()) return;
        const warning = freeBusyWarningMessage(result, attendeeEmails);
        intro = warning
          ? 'A few times that work for my calendar:'
          : 'A few shared times that look open:';
        slots = findAvailabilitySlotsFromBusyIntervals(result.busy, calendar, now, 5);
        if (warning) {
          emitToast({ type: 'warning', message: `${warning} Inserted your availability only.` });
        }
      } else {
        const events = await store.syncCalendarAgenda(draft.accountId);
        if (!valid()) return;
        slots = findAvailabilitySlots(events, calendar, now, 3);
      }

      if (slots.length === 0) {
        emitToast({ type: 'warning', message: 'No availability found in your configured window.' });
        return;
      }
      editorRef.current?.insertHtml(availabilitySlotsHtml(slots, intro));
      close();
      emitToast({ type: 'success', message: attendeeEmails.length > 0 ? 'Proposed times inserted.' : 'Availability inserted.' });
    } catch (error) {
      console.error('Availability insert failed:', error);
      emitToast({ type: 'error', message: 'Could not insert availability.' });
    }
  };

  return { insertSnippet, saveSnippet, insertSchedulingLink, insertAvailability };
}
