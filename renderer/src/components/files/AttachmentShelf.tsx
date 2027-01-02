import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Paperclip } from 'lucide-react';
import {
  SHELF_FILE_LIMIT, shelfFileId, shelfFileType, shelfPreviewKind, shelfSender, type ShelfFile, type ShelfFileType,
} from '../../../../shared/attachmentShelf';
import { browsedLabel } from '../../../../shared/labels';
import { MAILBOX_VIEW_LABELS } from '../../../../shared/mailboxNavigation';
import { parseSearchQuery } from '../../../../shared/search';
import type { MailThread } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { escapeLayerCount } from '../../hooks/useEscapeLayer';
import { NARROW_MAIL_LAYOUT_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { requestMessageJump } from '../../lib/messageJump';
import { onShellRequest, setShellState, useShellState } from '../../lib/shellState';
import { isTextEditingElement } from '../../lib/undoRouting';
import { cachedPreview } from './fileActions';
import { registerFileBrowser } from './fileBrowserBridge';
import { FileBrowserList } from './FileBrowserList';
import { FilePreview } from './FilePreview';
import { FileStrip, STRIP_ROWS, STRIP_SEARCH_ROWS } from './FileStrip';
import type { ShelfSource } from './loadShelf';
import { shelfScope, useShelfFiles } from './useShelfFiles';
import './attachmentShelf.css';

export { FileStrip };

interface Viewing {
  scope: string;
  id: string;
  browsing: boolean;
  type: ShelfFileType | null;
  /** `chosen` by a click, `stepped` to with the keys or arrows, or `shown` by opening the browser. */
  how: 'chosen' | 'stepped' | 'shown';
}

const threadKey = (accountId: string, threadId: string) => `${accountId}\n${threadId}`;
const thumbnailOf = (file: ShelfFile) => (shelfPreviewKind(file) === 'image' ? cachedPreview(file)?.content : undefined);

function stepOf(event: KeyboardEvent): 1 | -1 | 0 {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return 0;
  const target = event.target instanceof Element ? event.target : null;
  if (isTextEditingElement(document.activeElement) || escapeLayerCount() > 0) return 0;
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return 0;
  if (target?.closest('select, [data-ask-dumka-panel], [data-side-panel-root], .dm-compose, [role="separator"]')) return 0;
  // Inside a long text the arrows scroll it.
  if (target?.closest('.dm-file-stage[data-content="text"]')) return 0;
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.code === 'KeyJ') return 1;
  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft' || event.code === 'KeyK') return -1;
  return 0;
}

export function AttachmentShelf() {
  const {
    settings, updateSettings, activeAccount, accounts, visibleMailResult, labelDefinitions, mailboxView,
    mailboxListStatus, openThread, enablePreviewPane,
  } = useAppStore();
  const slot = useShellState(state => state.readingSlot);
  const narrow = useMediaQuery(NARROW_MAIL_LAYOUT_QUERY);
  const expanded = settings.general.showRecentFiles !== false;
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [, setLoadedPreviews] = useState(0);

  const source = useMemo<ShelfSource | null>(() => {
    if (!activeAccount || !visibleMailResult || mailboxListStatus !== 'ready' || mailboxView === 'drafts') return null;
    return {
      result: visibleMailResult, labels: labelDefinitions,
      accountIds: activeAccount.id === 'unified' ? accounts.map(account => account.email) : [activeAccount.email],
    };
  }, [activeAccount, accounts, visibleMailResult, labelDefinitions, mailboxListStatus, mailboxView]);
  const scope = source ? shelfScope(source) : null;
  const view = viewing && viewing.scope === scope ? viewing : null;
  const shelf = useShelfFiles(source, Boolean(view?.browsing));
  const files = shelf.files;

  const threads = useMemo(() => {
    const wanted = new Set((files ?? []).map(file => threadKey(file.accountId, file.threadId)));
    const found = new Map<string, MailThread>();
    if (wanted.size === 0) return found;
    for (const thread of source?.result.threads ?? []) {
      const key = threadKey(thread.accountId, thread.id);
      if (wanted.has(key)) found.set(key, thread);
      if (found.size === wanted.size) break;
    }
    return found;
  }, [files, source]);
  const threadOf = (file: ShelfFile) => threads.get(threadKey(file.accountId, file.threadId));

  const query = source?.result.query ?? '';
  const parsed = useMemo(() => parseSearchQuery(query), [query]);
  const label = browsedLabel(parsed, labelDefinitions);
  const searching = Boolean(query) && !label;

  // Files whose conversation has just left the list are not offered.
  const available = useMemo(() => (files ?? []).filter(file => threads.has(threadKey(file.accountId, file.threadId))), [files, threads]);
  const limit = view?.browsing ? shelf.limit : SHELF_FILE_LIMIT;
  const listed = useMemo(() => available.slice(0, limit), [available, limit]);
  const type = view?.type ?? null;
  const shown = useMemo(() => (type ? listed.filter(file => shelfFileType(file) === type) : listed), [listed, type]);
  const index = view ? shown.findIndex(file => shelfFileId(file) === view.id) : -1;
  const selected = index >= 0 ? shown[index] : null;
  const open = selected !== null;

  const lastId = useRef<string | null>(null);
  if (view) lastId.current = view.id;

  const close = useCallback((restoreFocus = false) => {
    setViewing(null);
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        const rows = Array.from(document.querySelectorAll<HTMLElement>('.dm-file-strip [data-file-row]'));
        const target = rows.find(row => row.dataset.fileRow === lastId.current) ?? document.querySelector<HTMLElement>('.dm-files-toggle');
        if (document.activeElement === document.body || document.activeElement?.closest('[data-file-preview], .dm-files-browser')) {
          target?.focus({ preventScroll: true });
        }
      });
    }
  }, []);

  const latest = useRef({ view, shown, index, listed, scope });
  latest.current = { view, shown, index, listed, scope };

  const step = useCallback((delta: 1 | -1) => {
    const { view: current, shown: list, index: at } = latest.current;
    const next = current && list[at + delta];
    if (current && next) setViewing({ ...current, id: shelfFileId(next), how: 'stepped' });
  }, []);

  const browse = useCallback(() => {
    const { view: current, listed: list, scope: here } = latest.current;
    const id = current?.id ?? (list[0] && shelfFileId(list[0]));
    if (!here || !id) return false;
    setViewing({ scope: here, id, browsing: true, type: null, how: current?.how ?? 'shown' });
    return true;
  }, []);

  useEffect(() => {
    if (viewing && !open) setViewing(null);
  }, [viewing, open]);

  useLayoutEffect(() => {
    if (!open) return;
    setShellState({ readingOverlay: true });
    return () => setShellState({ readingOverlay: false });
  }, [open]);

  useEffect(() => onShellRequest(request => {
    if (request.type !== 'closeReadingOverlay' || !latest.current.view) return false;
    latest.current = { ...latest.current, view: null };
    close(true);
    return true;
  }), [close]);

  const hasFiles = available.length > 0;
  useEffect(() => (hasFiles ? registerFileBrowser(browse) : undefined), [hasFiles, browse]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const delta = stepOf(event);
      if (!delta) return;
      event.preventDefault();
      step(delta);
    };
    // Clicking the conversation that is already open behind the preview brings it back.
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-thread-row]')) close();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [open, step, close]);

  // The list column is hidden in the narrow layout, so focus moves into the preview.
  const replacesList = narrow || !enablePreviewPane;
  const browsing = Boolean(view?.browsing);
  useEffect(() => {
    if (!open || !slot || (!replacesList && !browsing)) return;
    const target = document.querySelector<HTMLElement>('.dm-files-item[aria-selected="true"]')
      ?? slot.querySelector<HTMLElement>('.dm-file-preview');
    target?.focus({ preventScroll: true });
  }, [open, slot, replacesList, browsing]);

  if (!activeAccount || mailboxView === 'drafts' || mailboxListStatus === 'failed' || !scope) return null;
  if (files === null) {
    return (
      <div className="dm-file-error" role="status">
        <Paperclip aria-hidden="true" />
        <span>Could not load files.</span>
        <button type="button" className="ui-link" onClick={shelf.retry}>Try again</button>
      </div>
    );
  }
  if (!hasFiles) return null;

  const sender = shelfSender(available, parsed);
  const title = sender ? `Files from ${sender}` : searching ? 'Files in results' : 'Recent files';
  const pick = (file: ShelfFile) => setViewing({ scope, id: shelfFileId(file), browsing, type, how: 'chosen' });
  const more = available.length > limit;
  const thread = selected ? threadOf(selected) : undefined;

  const browser = view?.browsing && selected ? (
    <FileBrowserList
      all={listed} files={shown} type={type} selectedId={view.id} embedded={replacesList}
      scope={sender ? `from ${sender}` : searching ? `in results for “${query}”` : `in ${label?.name ?? MAILBOX_VIEW_LABELS[mailboxView]}`}
      limitNote={more ? `Showing the newest ${limit} files. Search to find older ones.` : undefined}
      subjectOf={file => threadOf(file)?.subject ?? ''} thumbnailOf={thumbnailOf}
      onPick={pick} onClose={() => close(true)}
      onType={next => {
        const candidates = next ? listed.filter(file => shelfFileType(file) === next) : listed;
        const keep = candidates.some(file => shelfFileId(file) === view.id);
        const id = keep ? view.id : candidates[0] && shelfFileId(candidates[0]);
        if (id) setViewing({ ...view, type: next, id, how: keep ? view.how : 'shown' });
      }}
    />
  ) : null;

  return (
    <>
      {browser && !replacesList ? browser : (
        <FileStrip files={available} title={title} rows={searching ? STRIP_SEARCH_ROWS : STRIP_ROWS}
          expanded={expanded} hideSender={Boolean(sender)} selectedId={view?.id} thumbnailOf={thumbnailOf}
          onPick={pick} onSeeAll={browse}
          onToggle={() => updateSettings(next => { next.general.showRecentFiles = !expanded; })} />
      )}
      {view && selected && thread && slot && createPortal(
        <div className="dm-file-overlay">
          {replacesList && browser}
          <FilePreview file={selected} subject={thread.subject} browsing={browsing}
            position={{ index, total: shown.length, more: more && !type }} onStep={step}
            autoLoad={view.how !== 'shown'} autoLoadDelay={view.how === 'stepped' ? 200 : 0}
            onLoaded={() => setLoadedPreviews(count => count + 1)}
            onClose={() => close(true)}
            onSource={() => {
              close();
              // The reader is hidden behind the preview until this render ends.
              setShellState({ readingOverlay: false });
              window.requestAnimationFrame(() => {
                requestMessageJump({ accountId: thread.accountId, threadId: thread.id, messageId: selected.messageId });
              });
              void openThread(thread);
            }} />
        </div>,
        slot,
      )}
    </>
  );
}
