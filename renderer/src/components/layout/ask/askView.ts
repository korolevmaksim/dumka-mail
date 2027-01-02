import type { MailThread } from '../../../../../shared/types';
import type { AskAccess, AskScopeKind } from '../../../lib/askDumka';
import { openSettings, type Store } from '../../panel/panelNavigation';

export interface AskView {
  scope: AskScopeKind;
  /** The conversation offered by the switch. */
  available: MailThread | null;
  /** The conversation questions are about. */
  thread: MailThread | null;
  access: AskAccess;
}

export function askViewOf(store: Store): AskView {
  return { scope: store.askScope, available: store.askScopeThread, thread: store.askThread, access: store.askAccess };
}

/** One account's permissions live on its page; several are reached through AI settings. */
export function openAskPermissions(store: Store, accountIds: readonly string[]): void {
  openSettings(store, accountIds.length === 1 ? { accountId: accountIds[0] } : { tab: 'ai' });
}
