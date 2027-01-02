import { useMemo, useState } from 'react';
import { ArrowDownWideNarrow, Info, Layers, Paperclip, RefreshCw, RotateCcw, SlidersHorizontal, TriangleAlert, Undo2 } from 'lucide-react';
import { isUndoableMailActionLog } from '../../../../shared/mailActionFeedback';
import { browsedLabel } from '../../../../shared/labels';
import { MAILBOX_VIEW_LABELS } from '../../../../shared/mailboxNavigation';
import { parseSearchQuery } from '../../../../shared/search';
import type { AppSettings, MailboxView } from '../../../../shared/types';
import { actionKeyHints, hintLabel } from '../../lib/actionKeyHints';
import type { WorkspaceDensity } from '../../lib/density';
import { useAppStore } from '../../stores/AppStore';
import { retryModel } from '../../stores/useAgentPrep';
import { Banner, Button, IconButton, MenuItem, MenuLabel, MenuSeparator, Popover, Segmented, Switch, usePopover } from '../ui';
import { SortingExplanation } from './SortingExplanation';
import './mailbox.css';

const DENSITIES: ReadonlyArray<{ value: WorkspaceDensity; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'spacious', label: 'Spacious' },
];

/** Nothing here is expected to be unread. */
const OUTGOING_VIEWS: readonly MailboxView[] = ['sent', 'waiting'];

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return <div className="ml-menu-row"><span>{label}</span><Switch label={label} checked={checked} onChange={onChange} /></div>;
}

export function MailboxListHeader(_props: { onOpenCommandPalette?: () => void }) {
  const store = useAppStore();
  const menu = usePopover();
  const [explaining, setExplaining] = useState(false);
  const view = store.mailboxView;
  const query = store.searchQuery.trim();
  const isDrafts = view === 'drafts';
  const searching = Boolean(query) && !isDrafts;
  const label = useMemo(() => (searching ? browsedLabel(parseSearchQuery(query), store.labelDefinitions) : null), [searching, query, store.labelDefinitions]);
  // Search has its own filter chips.
  const filterable = !isDrafts && (!searching || Boolean(label));
  const unified = store.activeAccount?.id === 'unified' && store.accounts.length > 1;
  const title = searching ? label?.name || 'Results' : unified && view === 'inbox' ? 'All inboxes' : MAILBOX_VIEW_LABELS[view];
  const { appearance, general } = store.settings;
  const newest = appearance.inboxOrder === 'newest';
  const canUndo = store.actionLog.some(isUndoableMailActionLog);
  const undoKey = useMemo(() => hintLabel(actionKeyHints(store.settings.shortcuts).undo), [store.settings.shortcuts]);

  const unread = useMemo(() => store.visibleThreads.reduce((sum, thread) => sum + (thread.isUnread ? 1 : 0), 0), [store.visibleThreads]);
  const ready = isDrafts || store.mailboxListStatus === 'ready';
  const total = isDrafts ? store.draftsList.length : store.sectioned ? store.mailboxCounts.inbox || 0 : store.visibleThreads.length;
  // No count while the list is not known yet: "0" would be a guess.
  const count = !ready ? '' : store.listFiltered && !isDrafts ? `${store.listedThreads.length} of ${total}`
    : store.sectioned && store.fetchingInbox && total === 0 ? 'Fetching…' : `${total}`;
  const showUnread = ready && store.sectioned && !store.listFiltered && unread > 0;

  const showUnreadChip = filterable && (store.listFilter.unread
    || ((searching || !OUTGOING_VIEWS.includes(view)) && !(ready && total === 0)));

  const save = (update: (settings: AppSettings) => void) => { void store.updateSettings(update); };
  const run = (action: () => void) => () => { menu.close(); action(); };

  return (
    <div className="ml-head">
      <div className="ml-bar">
        <h1 className="ui-title" title={title}>{title}</h1>
        <span data-inbox-left className="ml-count" aria-label={showUnread ? `${count} conversations, ${unread} unread` : undefined}>
          {count}{showUnread && <span className="ml-count-unread"> · {unread} unread</span>}
        </span>
        <span className="ml-grow" />
        {showUnreadChip && (
          <button type="button" className="ui-chip" aria-pressed={store.listFilter.unread} data-filter-unread
            title={store.listFilter.unread ? 'Show read and unread' : 'Show only unread'}
            onClick={() => store.setListFilter({ unread: !store.listFilter.unread })}>Unread</button>
        )}
        <IconButton icon={SlidersHorizontal} label="View options" aria-haspopup="menu" data-view-options
          active={store.listFilter.files} {...menu.triggerProps} />
      </div>

      {store.sectioned && store.modelSortingPaused && (
        <div data-model-sorting-paused>
          <Banner tone="warning" icon={TriangleAlert} role="status" className="ml-notice"
            actions={<Button size="sm" icon={RotateCcw} onClick={() => retryModel()}>Retry</Button>}>
            AI isn’t answering. Sorted by rules for now.
          </Banner>
        </div>
      )}

      {menu.anchor && (
        <Popover anchor={menu.anchor} onClose={menu.close} label="View options" align="end" width={280} menu>
          {store.sectioned && <>
            <MenuLabel>Order</MenuLabel>
            <MenuItem icon={Layers} checked={!newest} onSelect={run(() => save(s => { s.appearance.inboxOrder = 'priority'; }))}>By priority</MenuItem>
            <MenuItem icon={ArrowDownWideNarrow} checked={newest} onSelect={run(() => save(s => { s.appearance.inboxOrder = 'newest'; }))}>Newest first</MenuItem>
            <MenuSeparator />
          </>}
          {!isDrafts && <>
            <MenuLabel>Show</MenuLabel>
            {filterable && (
              <MenuItem icon={Paperclip} checked={store.listFilter.files} onSelect={run(() => store.setListFilter({ files: !store.listFilter.files }))}>Only with files</MenuItem>
            )}
            <SwitchRow label="Recent files" checked={general.showRecentFiles !== false} onChange={next => save(s => { s.general.showRecentFiles = next; })} />
          </>}
          <MenuLabel>Density</MenuLabel>
          <div className="ml-menu-seg">
            <Segmented label="Density" value={appearance.density} options={DENSITIES} onChange={next => save(s => { s.appearance.density = next; })} />
          </div>
          <MenuSeparator />
          <MenuItem icon={RefreshCw} disabled={store.isSyncing} onSelect={run(() => void store.triggerSyncManual())}>
            {store.isSyncing ? 'Checking for new mail…' : 'Check for new mail'}
          </MenuItem>
          <MenuItem icon={Undo2} disabled={!canUndo} shortcut={undoKey} onSelect={run(() => void store.undoLastAction())}>Undo last action</MenuItem>
          {store.sectioned && <>
            <MenuSeparator />
            <MenuItem icon={Info} onSelect={run(() => setExplaining(true))}>How sorting works</MenuItem>
          </>}
        </Popover>
      )}
      {explaining && <SortingExplanation onClose={() => setExplaining(false)} />}
    </div>
  );
}
