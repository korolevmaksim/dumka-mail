import { useRef } from 'react';
import { Check, ChevronRight, Monitor, Moon, Plus, ShieldCheck, Sun, Users, X } from 'lucide-react';
import { resolveAccountSettings } from '../../../../shared/accountSettings';
import type { Account } from '../../../../shared/types';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { requestSettingsAccount, requestSettingsTab } from '../../lib/settingsNavigation';
import { UNIFIED_ACCOUNT, useAppStore } from '../../stores/AppStore';
import { AccountAvatar } from '../AccountAvatar';
import { MailActivity } from './MailActivity';

export type HarborPanel = 'accounts' | 'activity';
type Close = { onClose: () => void };

function AccountPicker({ onClose }: Close) {
  const store = useAppStore();
  const select = (account: Account) => {
    onClose();
    if (account.id === store.activeAccount?.id) return;
    if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
    store.setAiPanelOpen(false);
    store.setWorkspaceView('mail');
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
    store.setActiveAccount(account);
  };
  return <>
    {store.accounts.length > 0 && [UNIFIED_ACCOUNT, ...store.accounts].map((account, index) => {
      const current = account.id === store.activeAccount?.id;
      const count = index > 0 && store.inboxCountsByAccount[account.email];
      return <button key={account.id} className="harbor-choice" onClick={() => select(account)} aria-pressed={current}>
        <span className="harbor-avatar" style={index ? { backgroundColor: account.colorHex, color: 'white' } : undefined}>
          {index ? <AccountAvatar acc={account} showAvatars={store.settings.appearance.showAvatars} /> : <Users size={16} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{index ? account.email : 'All accounts'}</span>
        {current && <Check size={16} />}
        {Boolean(count) && <small data-rail-inbox-count={account.email}>{count} in inbox</small>}
        {index <= 9 && <kbd>⌘{index}</kbd>}
      </button>;
    })}
    <button className="harbor-choice" onClick={() => { onClose(); void store.onboardAccount(''); }}>
      <Plus size={17} />Connect Gmail account
    </button>
    <h3>Appearance</h3>
    <div className="flex gap-2">
      {(['system', 'light', 'dark'] as const).map(mode => {
        const Icon = mode === 'system' ? Monitor : mode === 'light' ? Sun : Moon;
        return <button key={mode} className="harbor-choice capitalize" style={{ flex: 1 }} aria-pressed={mode === store.theme}
          onClick={() => store.setTheme(mode)}><Icon size={16} />{mode}</button>;
      })}
    </div>
  </>;
}

function Permissions({ onClose }: Close) {
  const store = useAppStore();
  return <>
    <h3>Account permissions</h3>
    {store.accounts.filter(a => store.activeAccount?.id === 'unified' || a.id === store.activeAccount?.id).map(a => {
      const policy = resolveAccountSettings(store.settings, a.email);
      const access = policy.modelMayReadMail.value;
      const sorting = access && policy.backgroundSorting.value;
      const drafts = sorting && store.settings.ai.proactiveDraftsEnabled;
      return <button key={a.id} className="harbor-choice" onClick={() => {
        onClose();
        store.setAiPanelOpen(false);
        requestSettingsAccount(a.email);
        store.setSettingsOpen(true);
      }}>
        <ShieldCheck size={18} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate">{a.email}</strong>
          <small>{!access ? 'Mail text blocked' : !sorting ? 'Mail on request' : drafts ? 'Background sorting and drafts allowed' : 'Background sorting allowed'}
            {' · '}{policy.agentAutonomy.value === 'prepareAndRules' ? 'Sender rules allowed' : 'No automatic archive'}</small>
        </span>
        <ChevronRight size={16} />
      </button>;
    })}
    <button className="harbor-choice" onClick={() => {
      onClose();
      store.setAiPanelOpen(false);
      requestSettingsTab('ai');
      store.setSettingsOpen(true);
    }}>AI models and privacy <ChevronRight size={16} /></button>
  </>;
}

export function HarborDialog({ panel, onClose }: Close & { panel: HarborPanel }) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useDialogFocus(dialog, close, onClose);
  return (
    <div className="harbor-shade" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="harbor-title" ref={dialog} className="harbor-dialog"
        onKeyDown={event => event.stopPropagation()}>
        <header><h2 id="harbor-title">{panel === 'accounts' ? 'Accounts' : 'Activity and permissions'}</h2>
          <button ref={close} aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="overflow-y-auto px-5 pb-5">
          {panel === 'accounts' ? <AccountPicker onClose={onClose} /> : <>
            <MailActivity />
            <Permissions onClose={onClose} />
          </>}
        </div>
      </div>
    </div>
  );
}
