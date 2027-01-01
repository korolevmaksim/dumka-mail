import { useAppStore } from '../../../stores/AppStore';
import { Plus } from 'lucide-react';
import { SettingsAccountAvatar } from '../../AccountAvatar';
import { SETTINGS_BUTTON_CLASS, SETTINGS_DANGER_BUTTON_CLASS, SETTINGS_INPUT_CLASS } from '../SettingsControls';
import { SettingRow, SettingsCard, SettingsPage } from './SettingsPageParts';
import { useConfirmDisconnectAccount } from '../accountActions';

export function AccountsTab() {
  const store = useAppStore();
  const confirmDisconnect = useConfirmDisconnectAccount();

  return (
    <SettingsPage
      pageKey="accounts"
      title="Accounts & Credentials"
      description="Manage connected email accounts and remote credentials."
    >
      <SettingsCard label="Gmail accounts">
        {store.accounts.length === 0 ? (
          <div className="px-4 py-[max(var(--settings-row-py),10px)]">
            <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] italic">No accounts onboarded.</span>
          </div>
        ) : (
          store.accounts.map(acc => (
            <div key={acc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-[max(var(--settings-row-py),10px)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <SettingsAccountAvatar acc={acc} />
                <div className="flex flex-col min-w-0">
                  <span className="text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-primary)] truncate">{acc.displayName || acc.email}</span>
                  <span className="flex items-center gap-1.5 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">
                    {acc.email}
                    {store.googleAuthIssues.some(issue => issue.accountId === acc.email) && (
                      <span className="rounded bg-[var(--warning)]/15 px-1 py-0.5 font-semibold text-[var(--warning-solid)]">
                        Needs reconnect
                      </span>
                    )}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void store.authorizeGoogleIntegration('calendar', acc.email)}
                  className={SETTINGS_BUTTON_CLASS}
                >
                  Enable Calendar
                </button>
                <button
                  type="button"
                  onClick={() => void store.authorizeGoogleIntegration('contacts', acc.email)}
                  className={SETTINGS_BUTTON_CLASS}
                >
                  Enable Contacts
                </button>
                <button
                  type="button"
                  onClick={() => void store.reauthorizeAccount(acc.email)}
                  disabled={store.reauthorizingAccountId !== null}
                  className={SETTINGS_BUTTON_CLASS}
                >
                  {store.reauthorizingAccountId === acc.email ? 'Reconnecting…' : 'Reconnect'}
                </button>
                <button
                  type="button"
                  onClick={() => confirmDisconnect(acc)}
                  className={SETTINGS_DANGER_BUTTON_CLASS}
                >
                  Disconnect
                </button>
              </div>
            </div>
          ))
        )}
        <div className="px-4 py-[max(var(--settings-row-py),10px)]">
          <button
            type="button"
            onClick={() => store.onboardAccount('')}
            className="w-full py-2 border border-dashed border-[var(--control-border)] rounded-[var(--control-radius)] text-[calc(13px*var(--font-scale))] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-solid)] hover:text-[var(--accent-solid)] transition-colors cursor-pointer bg-[var(--panel-bg)] flex items-center justify-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-solid)] focus-visible:outline-offset-2"
          >
            <Plus className="w-4 h-4" /> Onboard Gmail Account
          </button>
        </div>
      </SettingsCard>
    </SettingsPage>
  );
}

export function ProfileTab() {
  const store = useAppStore();

  return (
    <SettingsPage
      pageKey="profile"
      title="User Profile"
      description="Personalize templates, AI signatures, and scheduling context."
    >
      <SettingsCard>
        <SettingRow
          rowKey="fullName"
          title="Full name"
          description="Used in templates and signatures."
          labelForControl
          control={({ controlId }) => (
            <input
              id={controlId}
              type="text"
              className={`${SETTINGS_INPUT_CLASS} max-w-[280px]`}
              value={store.settings.profile.fullName}
              onChange={(e) => {
                const val = e.target.value;
                store.updateSettings(s => { s.profile.fullName = val; });
              }}
            />
          )}
        />
        <SettingRow
          rowKey="role"
          title="Professional role"
          description="Shown to the model as context for drafts."
          labelForControl
          control={({ controlId }) => (
            <input
              id={controlId}
              type="text"
              placeholder="e.g. Lead Software Architect"
              className={`${SETTINGS_INPUT_CLASS} max-w-[280px]`}
              value={store.settings.profile.role}
              onChange={(e) => {
                const val = e.target.value;
                store.updateSettings(s => { s.profile.role = val; });
              }}
            />
          )}
        />
        <SettingRow
          rowKey="company"
          title="Company / organization"
          description="Used for signatures and scheduling context."
          labelForControl
          control={({ controlId }) => (
            <input
              id={controlId}
              type="text"
              placeholder="e.g. Google DeepMind"
              className={`${SETTINGS_INPUT_CLASS} max-w-[280px]`}
              value={store.settings.profile.company}
              onChange={(e) => {
                const val = e.target.value;
                store.updateSettings(s => { s.profile.company = val; });
              }}
            />
          )}
        />
        <SettingRow
          rowKey="timezone"
          title="Timezone context"
          description="IANA name, used when the model reasons about times."
          labelForControl
          control={({ controlId }) => (
            <input
              id={controlId}
              type="text"
              className={`${SETTINGS_INPUT_CLASS} max-w-[280px] font-mono`}
              value={store.settings.profile.timezone}
              onChange={(e) => {
                const val = e.target.value;
                store.updateSettings(s => { s.profile.timezone = val; });
              }}
            />
          )}
        />
      </SettingsCard>
    </SettingsPage>
  );
}
