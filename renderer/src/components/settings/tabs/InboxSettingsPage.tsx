import { useAppStore } from '../../../stores/AppStore';
import type { InboxSettings } from '../../../../../shared/types';
import { NumberInput } from '../SettingsControls';
import { countLabel, hoursLabel, presetOptions } from '../settingsValues';
import { GeneralToggleRow } from './GeneralToggleRow';
import { LabelsSection } from './LabelsSection';
import { NotificationsSection } from './NotificationPrivacyTabs';
import { INBOX_ORDER_OPTIONS, optionFor } from './settingsCopy';
import { SettingRow, SettingSegmentedRow, SettingSelectRow, SettingToggleRow, SettingsCard, SettingsGroup } from './SettingsPageParts';

const WAIT_PRESETS = [12, 24, 48, 72, 120, 168, 336];
const LOOKBACK_PRESETS = [7, 14, 30, 60, 90, 180, 365];

export function InboxPage() {
  const store = useAppStore();
  const inbox = store.settings.inbox;
  const set = <K extends keyof InboxSettings>(key: K, value: InboxSettings[K]) => {
    void store.updateSettings(settings => { settings.inbox[key] = value; });
  };
  const order = optionFor(INBOX_ORDER_OPTIONS, store.settings.appearance.inboxOrder, 'priority');
  const waiting = Boolean(inbox.enableFollowUps);

  return (
    <>
      <SettingsGroup title="Inbox">
        <SettingsCard>
          <SettingSegmentedRow rowKey="inboxOrder" title="Order" description={order.summary} value={order.value} options={INBOX_ORDER_OPTIONS}
            onChange={value => { void store.updateSettings(settings => { settings.appearance.inboxOrder = value; }); }} />
          <GeneralToggleRow name="showRecentFiles" />
          <SettingToggleRow rowKey="autoMarkReadOnOpen" title="Mark as read when opened"
            checked={inbox.autoMarkReadOnOpen} onChange={value => set('autoMarkReadOnOpen', value)} />
          <SettingToggleRow rowKey="openNextThreadAfterDone" title="Open the next conversation after archiving"
            checked={inbox.openNextThreadAfterDone} onChange={value => set('openNextThreadAfterDone', value)} />
          <SettingToggleRow rowKey="collapseReadThreads" title="Collapse earlier read messages"
            description={inbox.collapseReadThreads ? 'A conversation opens with only its unread or latest messages' : 'A conversation opens with its latest three messages'}
            checked={inbox.collapseReadThreads} onChange={value => set('collapseReadThreads', value)} />
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Waiting for a reply" anchor="waiting">
        <SettingsCard>
          <SettingToggleRow rowKey="enableFollowUps" title="Track unanswered questions"
            description={waiting ? 'Sent mail where you asked something appears in Waiting' : 'Only conversations you asked to be reminded about appear in Waiting'}
            checked={waiting} onChange={value => set('enableFollowUps', value)} />
          <SettingSelectRow rowKey="followUpThresholdHours" title="Show after" description="How long to give people to reply"
            disabled={!waiting} value={inbox.followUpThresholdHours}
            options={presetOptions(WAIT_PRESETS, inbox.followUpThresholdHours, hoursLabel)}
            onChange={value => set('followUpThresholdHours', value)} />
          <SettingSelectRow rowKey="followUpMaxAgeDays" title="Stop showing after" description="Older sent mail is left out"
            disabled={!waiting} value={inbox.followUpMaxAgeDays}
            options={presetOptions(LOOKBACK_PRESETS, inbox.followUpMaxAgeDays, days => countLabel(days, 'day'))}
            onChange={value => set('followUpMaxAgeDays', value)} />
          <SettingRow rowKey="followUpMaxItems" title="Most conversations tracked" description="How many unanswered questions Waiting lists at once"
            labelForControl disabled={!waiting}
            control={({ controlId, descriptionId }) => (
              <NumberInput id={controlId} aria-describedby={descriptionId} min={1} max={50} disabled={!waiting}
                value={inbox.followUpMaxItems || 12} onChange={value => set('followUpMaxItems', value)} />
            )} />
          <SettingToggleRow rowKey="dailyBriefing" title="Show follow-ups in Calendar"
            description="After you answer important mail and hear nothing back, Calendar reminds you. Worked out on this Mac"
            checked={store.settings.ai.dailyBriefing.enabled}
            onChange={value => { void store.updateSettings(settings => { settings.ai.dailyBriefing.enabled = value; }); }} />
        </SettingsCard>
      </SettingsGroup>

      <NotificationsSection />
      <LabelsSection />
    </>
  );
}
