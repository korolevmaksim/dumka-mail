import { useEffect, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { SETTINGS_BUTTON_CLASS, SETTINGS_SELECT_CLASS } from '../SettingsControls';
import { SettingRow, SettingToggleRow, SettingsCard, SettingsGroup, SettingsPage } from './SettingsPageParts';
import { APP_LANGUAGES, createTranslator } from '../../../../../shared/i18n';
import type { AppLanguage, TranslationKey } from '../../../../../shared/i18n';
import { LOGIN_ITEM_DESCRIPTION, type LoginItemState } from '../../../../../shared/loginItem';

export function GeneralTab() {
  const store = useAppStore();
  const t = createTranslator(store.settings.general.language);
  const [systemDownloadsPath, setSystemDownloadsPath] = useState('');
  const generalToggleItems = [
    { key: 'showBottomShortcutBar', title: 'settings.general.showBottomShortcutBar.title', desc: 'settings.general.showBottomShortcutBar.description' },
    { key: 'showRecentFiles', title: 'settings.general.showRecentFiles.title', desc: 'settings.general.showRecentFiles.description' },
    { key: 'openLinksInBackground', title: 'settings.general.openLinksInBackground.title', desc: 'settings.general.openLinksInBackground.description' },
    { key: 'confirmBeforeQuitting', title: 'settings.general.confirmBeforeQuitting.title', desc: 'settings.general.confirmBeforeQuitting.description' },
    { key: 'keepDraftsAcrossLaunches', title: 'settings.general.keepDraftsAcrossLaunches.title', desc: 'settings.general.keepDraftsAcrossLaunches.description' },
  ] as const;
  const languageLabels: Record<AppLanguage, TranslationKey> = {
    system: 'settings.general.language.system',
    en: 'settings.general.language.english',
    pseudo: 'settings.general.language.pseudo',
  };

  const [loginItem, setLoginItem] = useState<LoginItemState | null>(null);
  useEffect(() => {
    let cancelled = false;
    void window.electronAPI.getLoginItemState().then(state => {
      if (!cancelled) setLoginItem(state);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  const toggleLaunchAtLogin = (enabled: boolean) => {
    void window.electronAPI.setLaunchAtLogin(enabled)
      .then(setLoginItem)
      .catch(error => console.error('Failed to change the login item:', error));
  };

  useEffect(() => {
    let cancelled = false;
    void window.electronAPI.getSystemDownloadsPath().then(path => {
      if (!cancelled) setSystemDownloadsPath(path);
    }).catch(() => {
      if (!cancelled) setSystemDownloadsPath('');
    });
    return () => { cancelled = true; };
  }, []);

  const configuredFolder = store.settings.general.attachmentDownloadFolder?.trim() || '';
  const folderDisplay = configuredFolder || systemDownloadsPath || t('settings.general.attachmentDownloadFolder.systemDownloads');

  return (
    <SettingsPage
      pageKey="general"
      title={t('settings.general.title')}
      description={t('settings.general.description')}
    >
      <SettingsCard>
        <SettingRow
          rowKey="language"
          title={t('settings.general.language.title')}
          description={t('settings.general.language.description')}
          labelForControl
          control={({ controlId, descriptionId }) => (
            <select
              id={controlId}
              aria-describedby={descriptionId}
              value={store.settings.general.language}
              onChange={(e) => {
                const val = e.target.value as AppLanguage;
                store.updateSettings(s => { s.general.language = val; });
              }}
              className={SETTINGS_SELECT_CLASS}
            >
              {APP_LANGUAGES.map(language => (
                <option key={language} value={language}>{t(languageLabels[language])}</option>
              ))}
            </select>
          )}
        />

        <SettingRow
          rowKey="startupBehavior"
          title={t('settings.general.startup.title')}
          description={t('settings.general.startup.description')}
          labelForControl
          control={({ controlId, descriptionId }) => (
            <select
              id={controlId}
              aria-describedby={descriptionId}
              value={store.settings.general.startupBehavior}
              onChange={(e) => {
                const val = e.target.value;
                if (val !== 'today' && val !== 'inbox' && val !== 'lastSelectedAccount' && val !== 'commandPalette') return;
                store.updateSettings(s => { s.general.startupBehavior = val; });
              }}
              className={SETTINGS_SELECT_CLASS}
            >
              <option value="today">{t('settings.general.startup.today')}</option>
              <option value="inbox">{t('settings.general.startup.inbox')}</option>
              <option value="lastSelectedAccount">{t('settings.general.startup.lastSelectedAccount')}</option>
              <option value="commandPalette">{t('settings.general.startup.commandPalette')}</option>
            </select>
          )}
        />

        <SettingRow
          rowKey="defaultSplitInbox"
          title={t('settings.general.defaultSplit.title')}
          description={t('settings.general.defaultSplit.description')}
          labelForControl
          control={({ controlId, descriptionId }) => (
            <select
              id={controlId}
              aria-describedby={descriptionId}
              value={store.settings.general.defaultSplitInbox}
              onChange={(e) => {
                const val = e.target.value;
                store.updateSettings(s => { s.general.defaultSplitInbox = val; });
              }}
              className={SETTINGS_SELECT_CLASS}
            >
              {store.tabCategories.map(c => (
                <option key={c.id} value={c.id}>{c.displayName}</option>
              ))}
            </select>
          )}
        />

        <SettingRow
          rowKey="attachmentDownloadFolder"
          title={t('settings.general.attachmentDownloadFolder.title')}
          description={t('settings.general.attachmentDownloadFolder.description')}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="flex-1 min-w-[200px] px-2.5 py-1.5 bg-[var(--panel-bg)] border border-[var(--border)] rounded-[var(--control-radius)] text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] font-mono truncate"
              title={folderDisplay}
            >
              {folderDisplay}
              {!configuredFolder && (
                <span className="ml-1.5 text-[var(--text-tertiary)] font-sans">
                  ({t('settings.general.attachmentDownloadFolder.systemDownloads')})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                void window.electronAPI.chooseAttachmentDownloadFolder().then(selected => {
                  if (!selected) return;
                  store.updateSettings(s => { s.general.attachmentDownloadFolder = selected; });
                });
              }}
              className={SETTINGS_BUTTON_CLASS}
            >
              {t('settings.general.attachmentDownloadFolder.choose')}
            </button>
            {configuredFolder && (
              <button
                type="button"
                onClick={() => {
                  store.updateSettings(s => { s.general.attachmentDownloadFolder = ''; });
                }}
                className={SETTINGS_BUTTON_CLASS}
              >
                {t('settings.general.attachmentDownloadFolder.reset')}
              </button>
            )}
          </div>
        </SettingRow>

        {generalToggleItems.map(item => (
          <SettingToggleRow
            key={item.key}
            rowKey={item.key}
            title={t(item.title)}
            description={t(item.desc)}
            checked={Boolean(store.settings.general[item.key])}
            onChange={(val) => store.updateSettings(s => { s.general[item.key] = val; })}
          />
        ))}

        <div data-setting="showUnreadBadge">
          <SettingToggleRow
            rowKey="showUnreadBadge"
            title={t('settings.general.showUnreadBadge.title')}
            description={t('settings.general.showUnreadBadge.description')}
            checked={store.settings.general.showUnreadBadge !== false}
            onChange={(val) => store.updateSettings(s => { s.general.showUnreadBadge = val; })}
          />
        </div>

        {/* The switch shows what the system says, not a stored preference. */}
        <div
          data-setting="launchAtLogin"
          data-login-item-state={loginItem ? (loginItem.supported ? (loginItem.needsApproval ? 'needs-approval' : loginItem.enabled ? 'on' : 'off') : 'unsupported') : 'loading'}
        >
          <SettingToggleRow
            rowKey="launchAtLogin"
            title={t('settings.general.launchAtLogin.title')}
            description={loginItem?.note ?? LOGIN_ITEM_DESCRIPTION}
            checked={Boolean(loginItem?.enabled || loginItem?.needsApproval)}
            disabled={!loginItem?.supported}
            onChange={toggleLaunchAtLogin}
          />
        </div>
      </SettingsCard>
    </SettingsPage>
  );
}

export function InboxTab() {
  const store = useAppStore();

  const inboxToggles = [
    { key: 'enableSplitInbox', title: 'Enable Split Inbox Layout', desc: 'Enable multiple system & custom tab categories' },
    { key: 'showUnreadFirst', title: 'Show Unread First', desc: 'Force unread threads to display at top of list' },
    { key: 'autoMarkReadOnOpen', title: 'Auto Mark Read on Open', desc: 'Mark threads read automatically' },
    { key: 'openNextThreadAfterDone', title: 'Open the next conversation after archiving', desc: 'Move on to the next conversation when you archive one' },
    { key: 'archiveOnDoneShortcut', title: 'E archives', desc: 'E takes the conversation out of the inbox' },
    { key: 'enableReminders', title: 'Later and reminders', desc: 'Conversations can be set aside for Later and come back at their time' },
    { key: 'enableFollowUps', title: 'Enable Follow-ups Detection', desc: 'Query sent messages lacking replies' },
    { key: 'showPurchasesSplit', title: 'Include Purchases Split Tab', desc: 'Parse receipt and bill signals' },
    { key: 'showLinkedInSplit', title: 'Include LinkedIn Split Tab', desc: 'Route professional connections separately' },
    { key: 'showAutomationSplit', title: 'Include Automation Split Tab', desc: 'Keep receipts, CI, and bot mail in their own split' },
    { key: 'collapseReadThreads', title: 'Collapse Read Threads', desc: 'Minimize read threads in detail viewer' },
    { key: 'hideEmptySplits', title: 'Hide Empty Splits', desc: 'Only show split tabs that contain threads. Important always stays visible.' },
  ] as const;

  const followUpFields = [
    { key: 'followUpThresholdHours', title: 'Min wait', suffix: 'hours', min: 1, max: 720, hint: 'How long to wait before a sent mail becomes a follow-up' },
    { key: 'followUpMaxAgeDays', title: 'Lookback', suffix: 'days', min: 1, max: 365, hint: 'Ignore sent mail older than this (default 30 days)' },
    { key: 'followUpMaxItems', title: 'Radar limit', suffix: 'items', min: 1, max: 50, hint: 'Max candidates listed at once' },
    { key: 'followUpSnoozeHours', title: 'Later for', suffix: 'hours', min: 1, max: 720, hint: 'How long Later hides a follow-up' },
  ] as const;

  return (
    <SettingsPage
      pageKey="inbox"
      title="Inbox Settings"
      description="Optimize triage logic, split tabs, follow-ups, and markers."
    >
      <SettingsCard>
        {inboxToggles.map(item => (
          <SettingToggleRow
            key={item.key}
            rowKey={item.key}
            title={item.title}
            description={item.desc}
            checked={Boolean(store.settings.inbox[item.key])}
            onChange={(val) => store.updateSettings(s => { s.inbox[item.key] = val; })}
          />
        ))}
      </SettingsCard>

      <SettingsGroup title="Follow-up Radar window">
        <SettingsCard>
          <div className="px-4 py-[max(var(--settings-row-py),10px)] flex flex-col gap-3">
            <p className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] leading-relaxed">
              Only unanswered sent mail older than the min wait and younger than the lookback is shown. Old archaeology stays out of the radar.
            </p>
            <div className="grid grid-cols-2 gap-3">
              {followUpFields.map(item => (
                <label key={item.key} className="flex min-w-0 flex-col gap-1 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]" title={item.hint}>
                  <span className="font-medium">{item.title}</span>
                  <span className="flex items-center gap-1 rounded-[var(--control-radius)] border border-[var(--control-border)] bg-[var(--panel-bg)] px-2 h-[var(--settings-control-h)]">
                    <input
                      type="number"
                      min={item.min}
                      max={item.max}
                      value={Number(store.settings.inbox[item.key]) || item.min}
                      onChange={(event) => {
                        const rawValue = Number(event.target.value);
                        const nextValue = Math.max(item.min, Math.min(item.max, Number.isFinite(rawValue) ? Math.floor(rawValue) : item.min));
                        store.updateSettings(settings => { settings.inbox[item.key] = nextValue; });
                      }}
                      className="min-w-0 flex-1 bg-transparent text-[calc(13px*var(--font-scale))] text-[var(--text-primary)] outline-none"
                    />
                    <span className="shrink-0 text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">{item.suffix}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </SettingsCard>
      </SettingsGroup>
    </SettingsPage>
  );
}
