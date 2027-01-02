// Rows for settings an account inherits from the app and may change for itself.
import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import {
  clearAccountOverride,
  resolveAccountSetting,
  setAccountOverride,
  type AccountSettingKey,
  type AccountSettingSource,
  type AccountSettingValues,
} from '../../../../shared/accountSettings';
import { backgroundProvider, defaultBackgroundProvider, effectiveBackgroundModel, seedBackgroundProvider } from '../../lib/backgroundModel';
import { IconButton } from '../ui';
import { AFTER_SEND_OPTIONS, AUTONOMY_TITLE, NOTIFICATION_OPTIONS, aiAccessCopy, autonomyCopy, autonomyState, hasActiveSendingRule, relatedSearchOn } from './accountCopy';
import { SettingSourceBadge } from './SettingsControls';
import { countLabel } from './settingsValues';
import { SettingSelectRow, SettingToggleRow } from './tabs/SettingsPageParts';
import { optionFor } from './tabs/settingsCopy';

export function useAccountOverrides(accountId: string) {
  const store = useAppStore();
  const set = <K extends AccountSettingKey>(key: K, value: AccountSettingValues[K]) => {
    void store.updateSettings(settings => {
      settings.accountOverrides = setAccountOverride(settings, accountId, key, value).accountOverrides;
      // The background provider is always explicit once anything runs unattended.
      if (key === 'backgroundSorting' && value === true) seedBackgroundProvider(settings, defaultBackgroundProvider(store.aiProviderDesc, store.customEnv));
    });
  };
  const reset = (key: AccountSettingKey) => {
    void store.updateSettings(settings => { settings.accountOverrides = clearAccountOverride(settings, accountId, key).accountOverrides; });
  };
  return { store, set, reset };
}

export function overrideProps(source: AccountSettingSource, title: string, onReset: () => void): { badge: ReactNode; before: ReactNode } {
  return {
    badge: <SettingSourceBadge source={source} />,
    before: source === 'account' ? <IconButton icon={RotateCcw} size="sm" label={`Reset to default: ${title}`} onClick={onReset} /> : null,
  };
}

/** Says which accounts ignore an app default, so changing it is never silently ineffective. */
export function OverridesNote({ setting, lead = ' ' }: { setting: AccountSettingKey; lead?: string }) {
  const store = useAppStore();
  const own = store.accounts.filter(account => account.id !== 'unified' && resolveAccountSetting(store.settings, account.email, setting).source === 'account');
  if (own.length === 0) return null;
  return <>{lead}{own.length === 1 ? `${own[0].email} has its own setting.` : `${countLabel(own.length, 'account')} have their own setting.`}</>;
}

interface Props { accountId: string; title?: string; rowKey?: string }

export function AccountAfterSendRow({ accountId, title = 'After sending a reply', rowKey = 'afterSend' }: Props) {
  const { store, set, reset } = useAccountOverrides(accountId);
  const { value, source } = resolveAccountSetting(store.settings, accountId, 'afterSend');
  return (
    <SettingSelectRow rowKey={rowKey} title={title} description={optionFor(AFTER_SEND_OPTIONS, value, 'archive').summary}
      value={value} options={AFTER_SEND_OPTIONS} onChange={next => set('afterSend', next)}
      {...overrideProps(source, title, () => reset('afterSend'))} />
  );
}

export function AccountNotificationsRow({ accountId, title = 'Notifications', rowKey = 'notifications' }: Props) {
  const { store, set, reset } = useAccountOverrides(accountId);
  const { value, source } = resolveAccountSetting(store.settings, accountId, 'notifications');
  const summary = optionFor(NOTIFICATION_OPTIONS, value, 'people').summary;
  return (
    <SettingSelectRow rowKey={rowKey} title={title}
      description={store.settings.notifications.desktopNotifications ? summary : `${summary}. Desktop notifications are off for all accounts`}
      value={value} options={NOTIFICATION_OPTIONS} onChange={next => set('notifications', next)}
      {...overrideProps(source, title, () => reset('notifications'))} />
  );
}

export function AccountAutonomyRow({ accountId, title = AUTONOMY_TITLE, rowKey = 'agentAutonomy', brief = false, plain = false }: Props & { brief?: boolean; plain?: boolean }) {
  const { store, set, reset } = useAccountOverrides(accountId);
  const { value, source } = resolveAccountSetting(store.settings, accountId, 'agentAutonomy');
  // Agreeing to a sender rule stores this per account, so the Rules page shows it without the override marks.
  return (
    <SettingToggleRow rowKey={rowKey} title={title} description={brief ? autonomyState(value) : autonomyCopy(value, hasActiveSendingRule(store.settings.mailRules, accountId))}
      checked={value === 'prepareAndRules'} onChange={next => set('agentAutonomy', next ? 'prepareAndRules' : 'prepare')}
      {...(plain ? {} : overrideProps(source, title, () => reset('agentAutonomy')))} />
  );
}

export function AccountAccessRow({ accountId, title = 'AI access', rowKey = 'modelMayReadMail' }: Props) {
  const { store, set, reset } = useAccountOverrides(accountId);
  const { value, source } = resolveAccountSetting(store.settings, accountId, 'modelMayReadMail');
  return (
    <SettingToggleRow rowKey={rowKey} title={title} description={aiAccessCopy(value, relatedSearchOn(store.settings.ai, accountId))}
      checked={value} onChange={next => set('modelMayReadMail', next)}
      {...overrideProps(source, title, () => reset('modelMayReadMail'))} />
  );
}

export function AccountSortingRow({ accountId, title = 'Sort new mail automatically', rowKey = 'backgroundSorting' }: Props) {
  const { store, set, reset } = useAccountOverrides(accountId);
  const { value, source } = resolveAccountSetting(store.settings, accountId, 'backgroundSorting');
  const allowed = resolveAccountSetting(store.settings, accountId, 'modelMayReadMail').value;
  const model = effectiveBackgroundModel(store.settings, backgroundProvider(store.settings, store.aiProviderDesc, store.customEnv), store.customEnv);
  const decisions = store.settings.ai.sortingEngine === 'openAIDecisions';
  const inUse = decisions ? store.settings.ai.decisionsModel?.trim() : model;
  const description = !allowed
    ? 'Has no effect while AI access is off'
    : !value
      ? 'Mail is sorted by rules on this Mac, and AI runs only when you ask'
      : inUse ? `AI sorts new mail using ${inUse}` : 'No model is chosen yet. Choose one in AI assistant';
  return (
    <SettingToggleRow rowKey={rowKey} title={title} description={description} checked={value}
      onChange={next => set('backgroundSorting', next)}
      {...overrideProps(source, title, () => reset('backgroundSorting'))} />
  );
}
