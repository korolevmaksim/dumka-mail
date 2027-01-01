import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Paperclip } from 'lucide-react';
import { SHELF_FILE_LIMIT, type ShelfFile } from '../../../../shared/attachmentShelf';
import { formatDay, formatDateTime, messageHeaderDate } from '../../../../shared/dateFormat';
import { useAppStore } from '../../stores/AppStore';
import { requestMessageJump } from '../../lib/messageJump';
import { FileArtwork } from './FileArtwork';
import { FilePreview } from './FilePreview';
import { loadShelf, type ShelfSource } from './loadShelf';
import './attachmentShelf.css';

interface ShelfResult {
  source: ShelfSource;
  files: ShelfFile[] | null;
}

export function FileStrip({ files, onPick }: { files: ShelfFile[]; onPick: (file: ShelfFile) => void }) {
  const now = new Date();
  const track = useRef<HTMLDivElement>(null);
  const [before, setBefore] = useState(false);
  const [after, setAfter] = useState(false);
  const measure = () => {
    const node = track.current;
    if (!node) return;
    setBefore(node.scrollLeft > 1);
    setAfter(node.scrollWidth - node.clientWidth - node.scrollLeft > 1);
  };
  useLayoutEffect(() => {
    const node = track.current;
    if (!node) return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [files]);
  const move = (direction: number) => {
    const node = track.current;
    if (node) node.scrollBy({ left: direction * node.clientWidth * 0.8 });
  };
  return (
    <div id="dm-file-strip" className="dm-file-strip" role="region" aria-label="Recent attachments">
      <div ref={track} onScroll={measure} className="dm-file-track">
        {files.slice(0, SHELF_FILE_LIMIT).map(file => {
          const received = new Date(file.receivedAt);
          const date = received.getFullYear() === now.getFullYear()
            ? formatDateTime(received, now) : formatDay(received, now);
          const fullDate = messageHeaderDate(file.receivedAt);
          const title = [file.filename, file.senderEmail, fullDate, file.accountId].filter(Boolean).join(' · ');
          return (
            <button key={JSON.stringify([file.accountId, file.threadId, file.messageId, file.index])}
              type="button" title={title} onClick={() => onPick(file)}>
              <FileArtwork file={file} />
              <strong dir="auto">{file.filename}</strong>
              <span dir="auto">{file.senderName || file.senderEmail}</span>
              {date && <time dateTime={file.receivedAt} aria-label={`Received ${fullDate}`}>{date}</time>}
            </button>
          );
        })}
      </div>
      {before && <button className="dm-file-step" type="button" title="Earlier files" aria-label="Earlier files"
        onClick={() => move(-1)}><ChevronLeft size={16} /></button>}
      {after && <button className="dm-file-step next" type="button" title="More files" aria-label="More files"
        onClick={() => move(1)}><ChevronRight size={16} /></button>}
    </div>
  );
}

export function AttachmentShelf() {
  const { settings, updateSettings, activeAccount, accounts, visibleMailResult, labelDefinitions, mailboxView, mailboxListStatus, openThread } = useAppStore();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const expanded = settings.general.showRecentFiles !== false;
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<ShelfResult | null>(null);
  const [selected, setSelected] = useState<ShelfFile | null>(null);
  const source = useMemo<ShelfSource | null>(() => {
    if (!activeAccount || !visibleMailResult || mailboxListStatus !== 'ready' || mailboxView === 'drafts') return null;
    return {
      result: visibleMailResult, labels: labelDefinitions,
      accountIds: activeAccount.id === 'unified' ? accounts.map(account => account.email) : [activeAccount.email],
    };
  }, [activeAccount, accounts, visibleMailResult, labelDefinitions, mailboxListStatus, mailboxView]);
  useLayoutEffect(() => { setSlot(document.getElementById('dm-files-control')); });
  useEffect(() => {
    setSelected(null);
    setResult(null);
    if (!source) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      void loadShelf(source, window.electronAPI.listShelfFiles, signal).then(files => {
        if (!signal.aborted) setResult({ source, files });
      }).catch(() => {
        if (!signal.aborted) setResult({ source, files: null });
      });
    }, source.result.query ? 100 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [source, retry]);

  if (!activeAccount || mailboxView === 'drafts' || mailboxListStatus === 'failed') return null;
  const files = result?.source === source ? result?.files : undefined;
  const hasFiles = Boolean(files?.length);
  const show = expanded && hasFiles;
  const count = files && files.length > SHELF_FILE_LIMIT ? `${SHELF_FILE_LIMIT}+` : files?.length;
  const label = files === null ? 'Retry files' : `Files ${count ?? '…'}`;
  const control = (
    <button className="dm-files-toggle" type="button" aria-expanded={show} aria-controls={show ? 'dm-file-strip' : undefined}
      title={files === null ? 'Could not load attachments. Try again.' : !files ? 'Loading files'
        : !hasFiles ? 'No attachments in these results' : `${show ? 'Hide' : 'Show'} recent files`}
      disabled={files !== null && !hasFiles}
      onClick={() => files === null ? setRetry(value => value + 1) : updateSettings(next => { next.general.showRecentFiles = !expanded; })}>
      <Paperclip size={16} />{label}
    </button>
  );
  const thread = selected && files?.includes(selected) && source?.result.threads.find(item =>
    item.accountId === selected.accountId && item.id === selected.threadId);
  return (
    <>
      {slot ? createPortal(control, slot) : <div className="dm-files-fallback">{control}</div>}
      {show && files && <FileStrip files={files} onPick={setSelected} />}
      {selected && thread && (
        <FilePreview file={selected} subject={thread.subject} onClose={() => setSelected(null)} onSource={() => {
          setSelected(null);
          requestMessageJump({ accountId: thread.accountId, threadId: thread.id, messageId: selected.messageId });
          void openThread(thread);
        }} />
      )}
    </>
  );
}
