import { useCallback, useEffect, useState } from 'react';
import { SHELF_BROWSER_LIMIT, SHELF_FILE_LIMIT, type ShelfFile } from '../../../../shared/attachmentShelf';
import { loadShelf, type ShelfSource } from './loadShelf';

interface Loaded {
  scope: string;
  /** Null when the first read of this scope failed. */
  files: ShelfFile[] | null;
  limit: number;
}

export function shelfScope(source: ShelfSource): string {
  const { scopeKey, mailboxView, query } = source.result;
  return JSON.stringify([scopeKey, mailboxView, query, source.accountIds]);
}

/**
 * The files of the published list. A refresh of the same list (new mail, a
 * conversation marked read) keeps what is shown until the new answer arrives.
 */
export function useShelfFiles(source: ShelfSource | null, browsing: boolean) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);
  const scope = source ? shelfScope(source) : null;
  const current = loaded && loaded.scope === scope ? loaded : null;
  const refreshing = Boolean(current?.files);
  const wantsMore = browsing && Boolean(current?.files && current.files.length > SHELF_FILE_LIMIT);
  const limit = wantsMore || (current?.limit === SHELF_BROWSER_LIMIT) ? SHELF_BROWSER_LIMIT : SHELF_FILE_LIMIT;

  useEffect(() => {
    if (!source || !scope) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      loadShelf(source, window.electronAPI.listShelfFiles, signal, limit).then(files => {
        if (!signal.aborted) setLoaded({ scope, files, limit });
      }).catch((error: unknown) => {
        if (signal.aborted) return;
        console.error('Could not load files:', error);
        setLoaded(previous => (previous?.scope === scope && previous.files ? previous : { scope, files: null, limit }));
      });
    }, refreshing ? 250 : source.result.query ? 100 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
    // `refreshing` only picks the delay of the next read.
  }, [source, scope, limit, retry]);

  const again = useCallback(() => {
    setLoaded(null);
    setRetry(value => value + 1);
  }, []);

  return {
    files: current?.files,
    limit: current?.limit ?? SHELF_FILE_LIMIT,
    retry: again,
  };
}
