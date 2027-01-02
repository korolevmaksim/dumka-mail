import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Plus, Settings2 } from 'lucide-react';
import { browsableLabels, browsedLabel, buildLabelTree, flattenLabelTree, labelDefinitionsForAccount, labelDotColor, labelSearchQuery } from '../../../../shared/labels';
import { DUMKA_MUTED_LABEL_NAME } from '../../../../shared/mailboxView';
import { parseSearchQuery } from '../../../../shared/search';
import { resolveSavedSearch } from '../../../../shared/searchFilters';
import { useAppStore } from '../../stores/AppStore';
import { requestSettingsTab } from '../../lib/settingsNavigation';
import { emitToast } from '../../lib/toastBus';
import { Button, Dialog, IconButton } from '../ui';
import { goToSearch } from './navigation';

const VISIBLE_LABELS = 8;
const syncedAccounts = new Set<string>();

function NewLabelDialog({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const store = useAppStore();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await store.createLabel(name.trim(), accountId);
      onClose();
    } catch (error) {
      emitToast({ type: 'error', message: error instanceof Error ? error.message : 'Could not create the label.' });
      setBusy(false);
    }
  };
  return (
    <Dialog title="New label" width={380} onClose={onClose} initialFocus={input} footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!name.trim() || busy} onClick={() => void create()}>{busy ? 'Creating…' : 'Create'}</Button>
    </>}>
      <form onSubmit={event => { event.preventDefault(); void create(); }}>
        <input ref={input} className="ui-input" aria-label="Label name" placeholder="Label name" value={name}
          maxLength={200} onChange={event => setName(event.target.value)} />
        <p className="ui-meta mt-2">Use Parent/Child to nest it. The label is created in Gmail for {accountId}.</p>
      </form>
    </Dialog>
  );
}

export function SidebarLabels({ active }: { active: boolean }) {
  const store = useAppStore();
  const [all, setAll] = useState(false);
  const [creating, setCreating] = useState(false);
  const accountId = store.activeAccount && store.activeAccount.id !== 'unified' ? store.activeAccount.email : '';
  const { labelDefinitions, syncLabels } = store;
  const labels = useMemo(() => browsableLabels(labelDefinitionsForAccount(labelDefinitions, accountId), DUMKA_MUTED_LABEL_NAME), [labelDefinitions, accountId]);
  const nodes = useMemo(() => flattenLabelTree(buildLabelTree(labels)).filter(node => node.label), [labels]);

  // Labels are fetched once per account and session; afterwards the cache answers.
  useEffect(() => {
    if (!accountId || syncedAccounts.has(accountId)) return;
    syncedAccounts.add(accountId);
    syncLabels(accountId).catch(error => console.error('Failed to refresh labels:', error));
  }, [accountId, syncLabels]);

  const current = active && store.searchQuery ? browsedLabel(parseSearchQuery(store.searchQuery), labels) : null;
  const shown = all ? nodes : nodes.filter((node, index) => index < VISIBLE_LABELS || node.label?.id === current?.id);

  return (
    <>
      {accountId && (
        <div className="shell-group" role="group" aria-label="Labels">
          <div className="shell-group-head">
            <span>Labels</span>
            <IconButton icon={Plus} size="sm" label="New label" onClick={() => setCreating(true)} />
            <IconButton icon={Settings2} size="sm" label="Manage labels" onClick={() => { requestSettingsTab('labels'); store.setSettingsOpen(true); }} />
          </div>
          {shown.map(node => node.label && (
            <button key={node.label.id} type="button" className="shell-nav" title={node.label.name}
              style={{ paddingLeft: 10 + Math.min(node.depth, 3) * 12 }}
              aria-current={current?.id === node.label.id ? 'page' : undefined}
              onClick={() => node.label && goToSearch(store, labelSearchQuery(node.label))}>
              <i className="shell-dot" style={{ background: labelDotColor(node.label) }} aria-hidden="true" />
              <span>{node.segment}</span>
            </button>
          ))}
          {nodes.length > VISIBLE_LABELS && (
            <button type="button" className="shell-nav shell-nav-quiet" onClick={() => setAll(!all)}>
              <span>{all ? 'Show fewer' : `Show all ${nodes.length}`}</span>
            </button>
          )}
          {nodes.length === 0 && (
            <button type="button" className="shell-nav shell-nav-quiet shell-wide-only" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" /><span>New label</span>
            </button>
          )}
        </div>
      )}
      {store.savedMailSearches.length > 0 && (
        <div className="shell-group" role="group" aria-label="Saved searches">
          <div className="shell-group-head"><span>Saved searches</span></div>
          {store.savedMailSearches.map(saved => {
            const query = resolveSavedSearch(saved);
            return (
              <button key={`${saved.accountId}:${saved.id}`} type="button" className="shell-nav" title={saved.query}
                aria-current={active && store.searchQuery === query ? 'page' : undefined} onClick={() => goToSearch(store, query)}>
                <Bookmark aria-hidden="true" /><span>{saved.name}</span>
              </button>
            );
          })}
        </div>
      )}
      {creating && accountId && <NewLabelDialog accountId={accountId} onClose={() => setCreating(false)} />}
    </>
  );
}
