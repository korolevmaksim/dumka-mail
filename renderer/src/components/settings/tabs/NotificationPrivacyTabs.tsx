import { useEffect, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { getAppDefaultAccountSetting } from '../../../../../shared/accountSettings';
import type { MailNotificationSettings, PrivacySettings } from '../../../../../shared/types';
import { NOTIFICATION_OPTIONS } from '../accountCopy';
import { OverridesNote } from '../AccountOverrides';
import { TimeInput } from '../SettingsControls';
import { SettingRow, SettingSelectRow, SettingToggleRow, SettingsCard, SettingsGroup } from './SettingsPageParts';
import { optionFor, privacyCopy, searchUpdatingCopy } from './settingsCopy';

export function NotificationsSection() {
  const store = useAppStore();
  const notifications = store.settings.notifications;
  const on = notifications.desktopNotifications;
  const set = <K extends keyof MailNotificationSettings>(key: K, value: MailNotificationSettings[K]) => {
    void store.updateSettings(settings => { settings.notifications[key] = value; });
  };
  const mode = optionFor(NOTIFICATION_OPTIONS, getAppDefaultAccountSetting(store.settings, 'notifications'), 'people');

  return (
    <SettingsGroup title="Notifications" anchor="notifications">
      <SettingsCard>
        <SettingToggleRow rowKey="desktopNotifications" title="Desktop notifications"
          description={on ? 'Dumka Mail can show notifications on this Mac' : 'No notifications for mail, snoozed conversations or events'}
          checked={on} onChange={value => set('desktopNotifications', value)} />
        <SettingSelectRow rowKey="notificationMode" title="Notify me about" description={<>{mode.summary}<OverridesNote setting="notifications" lead=". " /></>}
          value={mode.value} options={NOTIFICATION_OPTIONS} disabled={!on}
          onChange={value => { void store.updateSettings(settings => { settings.accountDefaults = { ...settings.accountDefaults, notifications: value }; }); }} />
        <SettingToggleRow rowKey="notifyImportantOnly" title="Only important mail" disabled={!on}
          description="Limits new mail notifications to what Gmail marks important or what asks for something"
          checked={notifications.notifyImportantOnly} onChange={value => set('notifyImportantOnly', value)} />
        <SettingToggleRow rowKey="reminderNotifications" title="Snoozed conversations and events" disabled={!on}
          description="When a snoozed conversation comes back or an event is about to start"
          checked={notifications.reminderNotifications} onChange={value => set('reminderNotifications', value)} />
        <SettingToggleRow rowKey="sound" title="Play a sound" disabled={!on}
          checked={notifications.sound} onChange={value => set('sound', value)} />
        <SettingToggleRow rowKey="quietHoursEnabled" title="Quiet hours" disabled={!on}
          description={notifications.quietHoursEnabled
            ? `No notifications between ${notifications.quietHoursStart} and ${notifications.quietHoursEnd}`
            : 'Notifications arrive at any time'}
          checked={notifications.quietHoursEnabled} onChange={value => set('quietHoursEnabled', value)} />
        {notifications.quietHoursEnabled && (
          <SettingRow rowKey="quietHoursRange" title="Quiet from" disabled={!on}
            control={() => (
              <>
                <TimeInput aria-label="Quiet hours start" placeholder="22:00" disabled={!on} value={notifications.quietHoursStart} onChange={value => set('quietHoursStart', value)} />
                <span className="st-unit">to</span>
                <TimeInput aria-label="Quiet hours end" placeholder="08:00" disabled={!on} value={notifications.quietHoursEnd} onChange={value => set('quietHoursEnd', value)} />
              </>
            )} />
        )}
      </SettingsCard>
    </SettingsGroup>
  );
}

export function PrivacyToggle({ name, note }: { name: keyof PrivacySettings; note?: (on: boolean) => string | null }) {
  const store = useAppStore();
  const on = store.settings.privacy[name];
  const copy = privacyCopy(name, on);
  return (
    <SettingToggleRow rowKey={name} title={copy.title} description={note?.(on) ?? copy.description} checked={on}
      onChange={value => { void store.updateSettings(settings => { settings.privacy[name] = value; }); }} />
  );
}

export function BodySearchToggle() {
  const [updating, setUpdating] = useState(false);
  useEffect(() => {
    let mounted = true;
    // An event is newer than the answer to the question asked on opening this page.
    let heardEvent = false;
    window.electronAPI.getSearchIndexStatus()
      .then(status => { if (mounted && !heardEvent) setUpdating(status.updating); })
      .catch(error => console.error('Failed to read the search status:', error));
    const unsubscribe = window.electronAPI.onSearchIndexStatus(status => {
      heardEvent = true;
      setUpdating(status.updating);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);
  return <PrivacyToggle name="includeBodiesInSearchIndex" note={on => (updating ? searchUpdatingCopy(on) : null)} />;
}
