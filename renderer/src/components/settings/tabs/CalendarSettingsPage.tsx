import { useEffect, useId, useMemo, useState } from 'react';
import { CalendarDays, Check, RefreshCw } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { formatDuration } from '../../../../../shared/dateFormat';
import type { CalendarSettings, CalendarWorkspaceView } from '../../../../../shared/types';
import { goToCalendar } from '../../shell/navigation';
import { Button, Tag } from '../../ui';
import { DeleteButton, LinkButton, TextInput, TimeInput } from '../SettingsControls';
import { countLabel, presetOptions } from '../settingsValues';
import { SettingRow, SettingSegmentedRow, SettingSelectRow, SettingToggleRow, SettingsCard, SettingsDisclosure, SettingsGroup } from './SettingsPageParts';

const VIEW_OPTIONS: Array<{ value: CalendarWorkspaceView; label: string }> = [
  { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' },
  { value: 'agenda', label: 'Agenda' }, { value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' },
];
const LINK_OPTIONS: Array<{ value: CalendarSettings['defaultConferenceProvider']; label: string }> = [
  { value: 'googleMeet', label: 'Google Meet' }, { value: 'calendly', label: 'Calendly' },
  { value: 'calCom', label: 'Cal.com' }, { value: 'none', label: 'None' },
];
const WEEK_OPTIONS = [{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }] as const;

function parseZones(text: string): string[] {
  return text.split(',').map(zone => zone.trim()).filter(Boolean).slice(0, 8);
}

function FavoriteZones({ zones, onChange, id, describedBy }: { zones: string[]; onChange: (zones: string[]) => void; id: string; describedBy: string }) {
  const stored = zones.join(', ');
  // Kept as typed, so a trailing comma survives until the next zone is entered.
  const [draft, setDraft] = useState(stored);
  useEffect(() => setDraft(current => (parseZones(current).join(', ') === stored ? current : stored)), [stored]);
  return (
    <TextInput id={id} aria-describedby={describedBy} width="md" spellCheck={false} placeholder="Europe/London, Asia/Tokyo" value={draft}
      onChange={value => { setDraft(value); onChange(parseZones(value)); }} onBlur={() => setDraft(stored)} />
  );
}

export function CalendarPage() {
  const store = useAppStore();
  const calendar = store.settings.calendar;
  const set = <K extends keyof CalendarSettings>(key: K, value: CalendarSettings[K]) => {
    void store.updateSettings(settings => { settings.calendar[key] = value; });
  };
  const [busy, setBusy] = useState<'connect' | 'sync' | null>(null);
  const zonesId = useId();
  const zones = useMemo(() => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []), []);

  const email = store.activeAccount && store.activeAccount.id !== 'unified' ? store.activeAccount.email : store.accounts[0]?.email;
  const enabled = store.googleIntegrationStatus?.calendarEnabled === true;
  const writable = store.calendarLists.filter(item => item.accountId === email && (item.accessRole === 'owner' || item.accessRole === 'writer'));
  const defaultCalendar = writable.find(item => item.id === calendar.defaultCalendarId) ?? writable.find(item => item.primary) ?? writable[0];

  const run = async (kind: 'connect' | 'sync') => {
    setBusy(kind);
    try {
      if (kind === 'connect') await store.authorizeGoogleIntegration('calendar');
      else {
        await store.syncCalendarAgenda();
        emitToast({ type: 'success', message: 'Calendar synced.' });
      }
    } catch (error) {
      console.error('Calendar action failed:', error);
      emitToast({ type: 'error', message: kind === 'connect' ? 'Could not connect Google Calendar.' : 'Could not sync the calendar.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SettingsCard>
        <SettingRow rowKey="calendarAccess" title="Google Calendar" leading={<CalendarDays aria-hidden="true" />}
          badge={enabled ? <Tag tone="success" icon={Check}>Connected</Tag> : undefined}
          description={email || 'Connect a Gmail account first'}
          control={() => (enabled ? (
            <>
              <LinkButton disabled={busy !== null} onClick={() => void run('connect')}>{busy === 'connect' ? 'Refreshing…' : 'Refresh access'}</LinkButton>
              <Button size="sm" icon={RefreshCw} className={busy === 'sync' ? 'st-spin' : undefined} disabled={busy !== null} onClick={() => void run('sync')}>
                {busy === 'sync' ? 'Syncing…' : 'Sync'}
              </Button>
              <Button size="sm" onClick={() => goToCalendar(store)}>Open calendar</Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="ghost" disabled={!email} onClick={() => goToCalendar(store)}>Open calendar</Button>
              <Button size="sm" variant="primary" disabled={!email || busy !== null} onClick={() => void run('connect')}>
                {busy === 'connect' ? 'Connecting…' : 'Connect'}
              </Button>
            </>
          ))} />
      </SettingsCard>

      <SettingsGroup title="View">
        <SettingsCard>
          <SettingSelectRow rowKey="defaultView" title="Calendar view" description="The view the calendar opens with"
            value={calendar.defaultView} options={VIEW_OPTIONS} onChange={value => set('defaultView', value)} />
          <SettingSegmentedRow rowKey="weekStartsOn" title="Week starts on" value={calendar.weekStartsOn === 1 ? '1' : '0'}
            options={WEEK_OPTIONS} onChange={value => set('weekStartsOn', value === '1' ? 1 : 0)} />
          <SettingToggleRow rowKey="showWeekends" title="Show weekends" checked={calendar.showWeekends} onChange={value => set('showWeekends', value)} />
          <SettingRow rowKey="secondaryTimeZone" title="Second time zone" description="Shown next to your own, for example America/New_York" labelForControl
            control={({ controlId, descriptionId }) => (
              <>
                <TextInput id={controlId} aria-describedby={descriptionId} width="md" list={zonesId} spellCheck={false}
                  placeholder="None" value={calendar.secondaryTimeZone} onChange={value => set('secondaryTimeZone', value)} />
                <datalist id={zonesId}>{zones.map(zone => <option key={zone} value={zone} />)}</datalist>
              </>
            )} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="New events">
        <SettingsCard>
          {defaultCalendar && (
            <SettingSelectRow rowKey="defaultCalendarId" title="Default calendar" value={defaultCalendar.id}
              options={writable.map(item => ({ value: item.id, label: item.summary }))} onChange={value => set('defaultCalendarId', value)} />
          )}
          <SettingSelectRow rowKey="defaultMeetingDurationMinutes" title="Default duration" value={calendar.defaultMeetingDurationMinutes}
            options={presetOptions([15, 30, 45, 60, 90, 120, 180], calendar.defaultMeetingDurationMinutes, formatDuration)}
            onChange={value => set('defaultMeetingDurationMinutes', value)} />
          <SettingSelectRow rowKey="defaultReminderMinutes" title="Default reminder" value={calendar.defaultReminderMinutes}
            options={presetOptions([0, 5, 10, 15, 30, 60], calendar.defaultReminderMinutes, value => (value === 0 ? 'At start' : `${formatDuration(value)} before`))}
            onChange={value => set('defaultReminderMinutes', value)} />
          <SettingSelectRow rowKey="defaultConferenceProvider" title="Default meeting link" description="Google Meet is added to new events. Booking links are offered in replies"
            value={calendar.defaultConferenceProvider} options={LINK_OPTIONS} onChange={value => set('defaultConferenceProvider', value)} />
          <SettingSelectRow rowKey="defaultTravelTimeMinutes" title="Travel time" description="Length of the travel block you can add before an event"
            value={calendar.defaultTravelTimeMinutes}
            options={presetOptions([0, 15, 30, 45, 60], calendar.defaultTravelTimeMinutes, value => (value === 0 ? 'Off' : formatDuration(value)))}
            onChange={value => set('defaultTravelTimeMinutes', value)} />
          <SettingToggleRow rowKey="hideNotificationDetails" title="Hide event details in notifications"
            description={calendar.hideNotificationDetails ? 'Notifications show only the time' : 'Notifications show the title and place'}
            checked={calendar.hideNotificationDetails} onChange={value => set('hideNotificationDetails', value)} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Availability" note="Used when Dumka Mail suggests free times.">
        <SettingsCard>
          <SettingRow rowKey="availabilityHours" title="Working hours"
            control={() => (
              <>
                <TimeInput aria-label="Working hours start" placeholder="09:00" value={calendar.availabilityStartTime} onChange={value => set('availabilityStartTime', value)} />
                <span className="st-unit">to</span>
                <TimeInput aria-label="Working hours end" placeholder="17:00" value={calendar.availabilityEndTime} onChange={value => set('availabilityEndTime', value)} />
              </>
            )} />
          <SettingSelectRow rowKey="availabilityLookaheadDays" title="Look ahead" value={calendar.availabilityLookaheadDays}
            options={presetOptions([1, 2, 3, 5, 7, 10, 14], calendar.availabilityLookaheadDays, days => countLabel(days, 'day'))}
            onChange={value => set('availabilityLookaheadDays', value)} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Booking links" note="Inserted from the composer.">
        <SettingsCard>
          <SettingRow rowKey="calendlyUrl" title="Calendly" labelForControl
            control={({ controlId }) => <TextInput id={controlId} width="md" type="url" placeholder="https://calendly.com/you" value={calendar.calendlyUrl} onChange={value => set('calendlyUrl', value)} />} />
          <SettingRow rowKey="calComUrl" title="Cal.com" labelForControl
            control={({ controlId }) => <TextInput id={controlId} width="md" type="url" placeholder="https://cal.com/you" value={calendar.calComUrl} onChange={value => set('calComUrl', value)} />} />
        </SettingsCard>
      </SettingsGroup>

      {calendar.eventTemplates.length > 0 && (
        <SettingsGroup title="Event templates" anchor="eventTemplates">
          <SettingsCard>
            {calendar.eventTemplates.map(template => (
              <SettingRow key={template.id} rowKey={`template-${template.id}`} title={template.name} description={formatDuration(template.durationMinutes)}
                control={() => (
                  <DeleteButton label={`Delete ${template.name}`} onClick={() => {
                    void store.updateSettings(settings => { settings.calendar.eventTemplates = settings.calendar.eventTemplates.filter(item => item.id !== template.id); });
                  }} />
                )} />
            ))}
          </SettingsCard>
        </SettingsGroup>
      )}

      <SettingsDisclosure anchor="calendar-advanced" summary="World clocks, spacing of suggested times" holds={['favoriteTimeZones', 'availabilitySlotStepMinutes']}>
        <SettingsCard>
          <SettingRow rowKey="favoriteTimeZones" title="World clocks" description="Up to 8 time zones, separated by commas" labelForControl
            control={({ controlId, descriptionId }) => (
              <FavoriteZones id={controlId} describedBy={descriptionId} zones={calendar.favoriteTimeZones} onChange={value => set('favoriteTimeZones', value)} />
            )} />
          <SettingSelectRow rowKey="availabilitySlotStepMinutes" title="Spacing of suggested times" description="How far apart the offered start times are"
            value={calendar.availabilitySlotStepMinutes}
            options={presetOptions([15, 30, 45, 60, 90, 120], calendar.availabilitySlotStepMinutes, formatDuration)}
            onChange={value => set('availabilitySlotStepMinutes', value)} />
        </SettingsCard>
      </SettingsDisclosure>
    </>
  );
}
