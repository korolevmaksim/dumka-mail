// The database behind `main/aiAccountScope.ts`. Read on every call: a setting
// changed or an account removed while a request runs applies to its next step.
import { AccountsRepo, CalendarEventsRepo, SettingsRepo } from './database';
import { normalizeAccountId, resolveAccountSetting } from '../shared/accountSettings';
import type { StoredAgentSettings } from './agentPrepCore';
import type { AIAccountAccess } from './aiAccountScope';

/** Settings that cannot be read permit nothing. */
export function readAgentSettings(): StoredAgentSettings {
  const denied = { ai: { allowMailBodyContext: false } };
  try {
    const parsed: unknown = JSON.parse(SettingsRepo.get('appSettings') ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : denied;
  } catch {
    // A missing first-run record uses normal defaults. A failed read must deny access.
    return denied;
  }
}

export const aiAccountAccess: AIAccountAccess = {
  permittedAccounts() {
    const settings = readAgentSettings();
    return AccountsRepo.list()
      .map(account => account.email)
      .filter(email => resolveAccountSetting(settings, email, 'modelMayReadMail').value === true);
  },
  calendarEvents: (accountId, startAt, endAt) => CalendarEventsRepo.listBetween(accountId, startAt, endAt),
};

/** Whether this account is connected and lets the model read its mail now. Anything that cannot be read means no. */
export function isMailAccessPermitted(accountId: string): boolean {
  const id = normalizeAccountId(accountId);
  try {
    return id !== '' && aiAccountAccess.permittedAccounts().some(email => normalizeAccountId(email) === id);
  } catch {
    return false;
  }
}
