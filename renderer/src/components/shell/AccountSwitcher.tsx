import { useEffect, useState } from 'react';
import { ChevronsUpDown, Layers, Monitor, Moon, Plus, Settings2, Sun } from 'lucide-react';
import type { Account } from '../../../../shared/types';
import { UNIFIED_ACCOUNT, useAppStore } from '../../stores/AppStore';
import { requestSettingsAccount } from '../../lib/settingsNavigation';
import { onShellRequest, openShellPage } from '../../lib/shellState';
import { AccountAvatar } from '../AccountAvatar';
import { MenuItem, MenuSeparator, Popover, Segmented } from '../ui';

export function AccountMark({ account, showAvatars }: { account: Account | null; showAvatars: boolean }) {
  if (!account || account.id === 'unified') return <span className="shell-account-mark" aria-hidden="true"><Layers /></span>;
  return (
    <span className="shell-account-mark" aria-hidden="true" style={{ background: account.colorHex }}>
      <AccountAvatar key={account.id} acc={account} showAvatars={showAvatars} />
    </span>
  );
}

export function AccountSwitcher() {
  const store = useAppStore();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const account = store.activeAccount;
  const single = account && account.id !== 'unified' ? account : null;
  const name = single ? single.displayName || single.email : 'All accounts';
  const detail = single ? single.email : `${store.accounts.length} Gmail ${store.accounts.length === 1 ? 'account' : 'accounts'}`;
  const showAvatars = store.settings.appearance.showAvatars;

  useEffect(() => onShellRequest(request => {
    if (request.type !== 'accounts') return false;
    setAnchor(document.getElementById('shell-account-switcher'));
    return true;
  }), []);

  const select = (next: Account) => {
    setAnchor(null);
    if (next.id === store.activeAccount?.id) return;
    if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
    store.setAiPanelOpen(false);
    openShellPage(null);
    store.setWorkspaceView('mail');
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
    store.setActiveAccount(next);
  };

  return (
    <>
      <button id="shell-account-switcher" type="button" className="shell-account" title={detail}
        aria-label={`Switch account, ${name}`} aria-haspopup="menu" aria-expanded={Boolean(anchor)}
        onClick={event => { const target = event.currentTarget; setAnchor(current => (current ? null : target)); }}>
        <AccountMark account={account} showAvatars={showAvatars} />
        <span className="shell-account-text"><strong>{name}</strong><small>{detail}</small></span>
        <ChevronsUpDown aria-hidden="true" />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label="Accounts" width={290} menu>
          {[...store.accounts, UNIFIED_ACCOUNT].map(item => {
            const unified = item.id === 'unified';
            const count = unified ? 0 : store.inboxCountsByAccount[item.email] || 0;
            return (
              <MenuItem key={item.id} checked={item.id === account?.id} onSelect={() => select(item)}
                leading={<AccountMark account={item} showAvatars={showAvatars} />}
                detail={unified ? 'Combined inbox' : item.email}
                hint={count > 0 ? <span data-rail-inbox-count={item.email} title={`${count} in inbox`}>{count}</span> : undefined}>
                {unified ? 'All accounts' : item.displayName || item.email}
              </MenuItem>
            );
          })}
          <MenuSeparator />
          {single && (
            <MenuItem icon={Settings2} onSelect={() => { setAnchor(null); requestSettingsAccount(single.email); store.setSettingsOpen(true); }}>
              Account settings
            </MenuItem>
          )}
          <MenuItem icon={Plus} onSelect={() => { setAnchor(null); void store.onboardAccount(''); }}>Connect Gmail account</MenuItem>
          <MenuSeparator />
          <div className="shell-theme-row">
            <span className="ui-meta">Theme</span>
            <Segmented label="Theme" value={store.theme} onChange={store.setTheme} options={[
              { value: 'system', label: <><Monitor aria-hidden="true" /><span className="sr-only">System</span></>, title: 'Match system' },
              { value: 'light', label: <><Sun aria-hidden="true" /><span className="sr-only">Light</span></>, title: 'Light' },
              { value: 'dark', label: <><Moon aria-hidden="true" /><span className="sr-only">Dark</span></>, title: 'Dark' },
            ]} />
          </div>
        </Popover>
      )}
    </>
  );
}
