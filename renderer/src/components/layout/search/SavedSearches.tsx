import { useEffect, useRef, useState } from 'react';
import { Bookmark, Trash2 } from 'lucide-react';
import type { SavedMailSearch } from '../../../../../shared/productivity';
import { resolveSavedSearch } from '../../../../../shared/searchFilters';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { Button, IconButton } from '../../ui';

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export function SavedSearches({ query, suggestedName, startSaving = false, onApply }: {
  query: string; suggestedName: string; startSaving?: boolean; onApply: (query: string) => void;
}) {
  const store = useAppStore();
  const [saving, setSaving] = useState(startSaving);
  const [name, setName] = useState(startSaving ? suggestedName : '');
  const [period, setPeriod] = useState<SavedMailSearch['period']>('fixed');
  const [busy, setBusy] = useState(false);
  const canSave = Boolean(query.trim() && store.productivityLoaded && store.activeAccount);
  const saved = store.savedMailSearches;
  const nameRef = useRef<HTMLInputElement>(null);
  // After the popover has placed its own focus.
  useEffect(() => {
    if (!saving) return;
    const frame = window.requestAnimationFrame(() => { nameRef.current?.focus(); nameRef.current?.select(); });
    return () => window.cancelAnimationFrame(frame);
  }, [saving]);

  const save = async () => {
    if (!store.activeAccount || busy || !name.trim() || !canSave) return;
    setBusy(true);
    try {
      await store.saveProductivity({
        kind: 'search', id: crypto.randomUUID(), revision: 0, updatedAt: new Date().toISOString(),
        accountId: store.activeAccount.id === 'unified' ? 'unified' : store.activeAccount.email,
        name: name.trim(), query, period,
      });
      setName('');
      setPeriod('fixed');
      setSaving(false);
      emitToast({ type: 'success', message: 'Search saved to the sidebar.' });
    } catch (error) {
      emitToast({ type: 'error', message: errorText(error, 'Could not save this search.') });
    } finally {
      setBusy(false);
    }
  };
  const remove = (item: SavedMailSearch) => {
    store.deleteProductivity(item).catch(error => emitToast({ type: 'error', message: errorText(error, 'Could not remove this search.') }));
  };

  return (
    <section className="search-saved" aria-label="Saved searches">
      <div className="search-saved-head">
        <h3 className="ui-label">Saved searches</h3>
        {!saving && (
          <Button size="sm" variant="ghost" icon={Bookmark} disabled={!canSave}
            title={canSave ? undefined : 'Search or choose a filter first'}
            onClick={() => { setName(suggestedName); setSaving(true); }}>Save this search</Button>
        )}
      </div>
      {store.productivityError && (
        <p className="search-error" role="alert">{store.productivityError}{' '}
          <button type="button" className="ui-link" onClick={() => void store.refreshProductivity()}>Try again</button></p>
      )}
      {saving && (
        <form className="search-save-form ui-inset" onSubmit={event => { event.preventDefault(); void save(); }}>
          <input className="ui-input" aria-label="Saved search name" placeholder="Name this search" maxLength={120}
            ref={nameRef} value={name}
            onChange={event => setName(event.target.value)} />
          <select className="ui-input" aria-label="Saved date range" value={period}
            onChange={event => setPeriod(event.target.value === 'lastMonth' ? 'lastMonth' : 'fixed')}>
            <option value="fixed">Keep these dates</option>
            <option value="lastMonth">Always the last 30 days</option>
          </select>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSaving(false)}>Cancel</Button>
            <Button size="sm" variant="primary" type="submit" disabled={busy || !name.trim() || !canSave}>Save search</Button>
          </div>
        </form>
      )}
      {saved.length === 0 && !saving && !store.productivityError && (
        <p className="ui-meta">Save a search to keep it in the sidebar.</p>
      )}
      {saved.map(item => {
        const resolved = resolveSavedSearch(item);
        return (
          <div key={`${item.accountId}:${item.id}`} className="search-saved-row">
            <button type="button" className="ui-menu-item" title={item.query} aria-current={resolved === query || undefined}
              onClick={() => onApply(resolved)}>
              <Bookmark aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {item.period === 'lastMonth' && <span className="ui-meta shrink-0">Last 30 days</span>}
            </button>
            <IconButton icon={Trash2} size="sm" label={`Remove saved search ${item.name}`} title="Remove" onClick={() => remove(item)} />
          </div>
        );
      })}
    </section>
  );
}
