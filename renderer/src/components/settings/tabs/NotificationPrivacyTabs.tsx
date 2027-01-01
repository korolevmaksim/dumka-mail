import { useEffect, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { SETTINGS_INPUT_CLASS } from '../SettingsControls';
import { SettingToggleRow, SettingsCard, SettingsPage } from './SettingsPageParts';
import { PRIVACY_KEYS, privacyCopy, searchUpdatingCopy } from './settingsCopy';

export function NotificationsTab() {
  const store = useAppStore();

  const notificationToggles = [
    { key: 'desktopNotifications', title: 'Enable Desktop Notifications', desc: 'Display OS system alert cards' },
    { key: 'sound', title: 'Play notification sound', desc: 'Audible chime upon receiving incoming messages' },
    { key: 'notifyImportantOnly', title: 'Notify Important Only', desc: 'Filter alerts for Primary inbox category only' },
    { key: 'reminderNotifications', title: 'Later and reminder notifications', desc: 'A notification when a conversation comes back from Later or a reminder is due' },
    { key: 'quietHoursEnabled', title: 'Enable Quiet Hours', desc: 'Suppress notifications during specified timeframe' },
  ] as const;

  return (
    <SettingsPage
      pageKey="notifications"
      title="Mail Notifications"
      description="Tune desktop notifications, alerts, sound triggers, and quiet hours."
    >
      <SettingsCard>
        {notificationToggles.map(item => (
          <SettingToggleRow
            key={item.key}
            rowKey={item.key}
            title={item.title}
            description={item.desc}
            checked={Boolean(store.settings.notifications[item.key])}
            onChange={(val) => store.updateSettings(s => { s.notifications[item.key] = val; })}
          />
        ))}

        {store.settings.notifications.quietHoursEnabled && (
          <div className="px-4 py-[max(var(--settings-row-py),10px)]">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] font-semibold">Quiet Hours Start:</span>
                <input
                  type="text"
                  placeholder="22:00"
                  className={SETTINGS_INPUT_CLASS}
                  value={store.settings.notifications.quietHoursStart}
                  onChange={(e) => {
                    const val = e.target.value;
                    store.updateSettings(s => { s.notifications.quietHoursStart = val; });
                  }}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] font-semibold">Quiet Hours End:</span>
                <input
                  type="text"
                  placeholder="08:00"
                  className={SETTINGS_INPUT_CLASS}
                  value={store.settings.notifications.quietHoursEnd}
                  onChange={(e) => {
                    const val = e.target.value;
                    store.updateSettings(s => { s.notifications.quietHoursEnd = val; });
                  }}
                />
              </label>
            </div>
          </div>
        )}
      </SettingsCard>
    </SettingsPage>
  );
}

export function PrivacyTab() {
  const store = useAppStore();
  const [searchUpdating, setSearchUpdating] = useState(false);

  useEffect(() => {
    let mounted = true;
    // An event is newer than the answer to the question asked on opening this page.
    let heardEvent = false;
    void window.electronAPI.getSearchIndexStatus()
      .then(status => { if (mounted && !heardEvent) setSearchUpdating(status.updating); })
      .catch(() => undefined);
    const unsubscribe = window.electronAPI.onSearchIndexStatus(status => {
      heardEvent = true;
      setSearchUpdating(status.updating);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return (
    <SettingsPage
      pageKey="privacy"
      title="Privacy and data"
      description="What Dumka Mail keeps on this Mac and what it lets out. Your mail is stored on this Mac so it opens fast and works offline."
    >
      <SettingsCard>
        {PRIVACY_KEYS.map(key => {
          const on = store.settings.privacy[key];
          const copy = privacyCopy(key, on);
          return (
            <SettingToggleRow
              key={key}
              rowKey={key}
              title={copy.title}
              description={key === 'includeBodiesInSearchIndex' && searchUpdating ? searchUpdatingCopy(on) : copy.description}
              checked={on}
              onChange={value => store.updateSettings(settings => { settings.privacy[key] = value; })}
            />
          );
        })}
      </SettingsCard>
    </SettingsPage>
  );
}
