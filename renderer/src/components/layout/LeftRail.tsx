import { CalendarDays, ChevronDown, ContactRound, History, Keyboard, Layers, PenLine, SlidersHorizontal, Tag, Users } from 'lucide-react';
import { MAILBOX_VIEW_LABELS, MAILBOX_VIEW_ORDER } from '../../../../shared/mailboxNavigation';
import { keymapShortcut } from '../../../../shared/appKeymap';
import type { SettingsTabId } from '../../../../shared/settingsNav';
import { useAppStore } from '../../stores/AppStore';
import { requestSettingsTab } from '../../lib/settingsNavigation';
import { composeOrConnectAccount } from '../../lib/composeOrConnect';
import { MAILBOX_ICONS } from '../mailbox/mailboxIcons';
import type { HarborPanel } from './HarborDialog';

interface RailProps {
  openPanel: (panel: HarborPanel) => void;
  openCommands: () => void;
  openShortcuts: () => void;
}

export function LeftRail({ openPanel, openCommands, openShortcuts }: RailProps) {
  const store = useAppStore();
  const account = store.activeAccount;
  const name = account && account.id !== 'unified' ? account.displayName || account.email : 'All accounts';
  const compose = keymapShortcut('compose', store.settings.shortcuts);
  const settings = (tab?: SettingsTabId) => {
    store.setAiPanelOpen(false);
    if (tab) requestSettingsTab(tab);
    store.setSettingsOpen(true);
  };
  return (
    <nav id="mail-navigation" className="dm-left-rail harbor-nav" aria-label="Mail navigation">
      <button className="harbor-compose" title={compose ? 'Compose · ' + compose : 'Compose'}
        aria-label="Compose" onClick={() => composeOrConnectAccount(store)}>
        <PenLine /><span>Compose</span>
      </button>
      <button className="harbor-scope" title={account?.email || name} aria-label={'Switch account, ' + name}
        aria-haspopup="dialog" onClick={() => openPanel('accounts')}>
        <Users /><span>{name}</span><ChevronDown />
      </button>
      {MAILBOX_VIEW_ORDER.map(view => {
        const Icon = MAILBOX_ICONS[view];
        const label = MAILBOX_VIEW_LABELS[view];
        const count = view === 'drafts' ? store.draftsList.length
          : ['inbox', 'waiting', 'later'].includes(view) && store.mailboxListStatus === 'ready' ? store.mailboxCounts[view] : 0;
        return (
          <button key={view} title={label} aria-label={count ? label + ', ' + count : label}
            aria-current={store.mailboxView === view && !store.searchQuery ? 'page' : undefined}
            onClick={() => {
              if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
              store.setSearchQuery('');
              store.setMailboxView(view);
            }}>
            <Icon /><span>{label}</span>{count > 0 && <small>{count}</small>}
          </button>
        );
      })}
      <hr />
      <button aria-label="Open Calendar" title="Calendar" onClick={() => {
        store.setAiPanelOpen(false);
        store.setWorkspaceView('calendar');
      }}><CalendarDays /><span>Calendar</span></button>
      <button title="Contacts" aria-label="Contacts" onClick={() => settings('contacts')}><ContactRound /><span>Contacts</span></button>
      <button title="Labels" aria-label="Labels" onClick={() => settings('labels')}><Tag /><span>Labels</span></button>
      <button title="Activity and permissions" aria-label="Activity and permissions" onClick={() => openPanel('activity')}>
        <History /><span>Activity</span>{store.handledItems.length > 0 && <small>{store.handledItems.length}</small>}
      </button>
      <div className="min-h-3 flex-1" />
      <button aria-label="All mail tools" title="All mail tools" onClick={openCommands}><Layers /><span>All mail tools</span></button>
      <button aria-label="Shortcuts" title="Shortcuts" onClick={openShortcuts}><Keyboard /><span>Shortcuts</span></button>
      <button aria-label="Settings" title="Settings" onClick={() => settings()}><SlidersHorizontal /><span>Settings</span></button>
    </nav>
  );
}
