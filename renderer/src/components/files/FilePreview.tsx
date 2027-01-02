import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Download, ExternalLink, Mail, X } from 'lucide-react';
import { canOpenExternally, formatByteSize, sanitizeAttachmentFilename } from '../../../../shared/attachments';
import { rasterMime, shelfFileId, shelfPreviewKind, type ShelfFile } from '../../../../shared/attachmentShelf';
import { formatFullDateTime } from '../../../../shared/dateFormat';
import { Avatar, Button, IconButton } from '../ui';
import { cachedPreview, runFileAction, type FileAction, type FilePreviewData } from './fileActions';
import { fileSender } from './fileDisplay';
import { FileStage } from './FileStage';

interface FilePreviewProps {
  file: ShelfFile;
  subject: string;
  onClose: () => void;
  onSource: () => void;
  /** Position among the files that can be stepped through. */
  position?: { index: number; total: number; more?: boolean };
  onStep?: (delta: 1 | -1) => void;
  /** The person chose this file, so a small image may be fetched without another click. */
  autoLoad?: boolean;
  /** Delay before that fetch, so stepping quickly past files fetches nothing. */
  autoLoadDelay?: number;
  /** In the full browser the list beside it carries the way back. */
  browsing?: boolean;
  onLoaded?: () => void;
}

export function FilePreview({ file, position, onStep, onClose, browsing = false, ...rest }: FilePreviewProps) {
  return (
    <section className="dm-file-preview" aria-label="File preview" data-file-preview tabIndex={-1}>
      <FileView key={shelfFileId(file)} file={file} {...rest} nav={<>
        {!browsing && <IconButton icon={X} label="Close preview" title="Close preview (Esc)" onClick={onClose} />}
        {position && <span className="dm-file-count">{position.index + 1} of {position.total}{position.more ? '+' : ''}</span>}
        {position && onStep && <>
          <IconButton icon={ChevronUp} label="Previous file" title="Previous file (↑)" disabled={position.index <= 0} onClick={() => onStep(-1)} />
          <IconButton icon={ChevronDown} label="Next file" title="Next file (↓)" disabled={position.index >= position.total - 1} onClick={() => onStep(1)} />
        </>}
      </>} />
    </section>
  );
}

function FileView({ file, subject, onSource, onLoaded, autoLoad = false, autoLoadDelay = 0, nav }: Pick<FilePreviewProps, 'file' | 'subject' | 'onSource' | 'onLoaded' | 'autoLoad' | 'autoLoadDelay'> & { nav: ReactNode }) {
  const filename = sanitizeAttachmentFilename(file.filename);
  const received = formatFullDateTime(file.receivedAt);
  const openable = canOpenExternally(file.mimeType, filename);
  const kind = shelfPreviewKind(file);
  const sender = fileSender(file);

  const [preview, setPreview] = useState<FilePreviewData | undefined>(() => cachedPreview(file));
  const wantsAutoLoad = autoLoad && kind === 'image' && !file.thumbnail && !preview;
  const [loading, setLoading] = useState(wantsAutoLoad);
  const [busy, setBusy] = useState<FileAction | null>(null);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  const [broken, setBroken] = useState(false);
  const mounted = useRef(true);
  const latest = useRef(file);
  latest.current = file;
  const loadedRef = useRef(onLoaded);
  loadedRef.current = onLoaded;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    const outcome = await runFileAction(window.electronAPI, latest.current, 'preview', () => mounted.current);
    if (!mounted.current) return;
    setLoading(false);
    if (outcome.preview) { setPreview(outcome.preview); loadedRef.current?.(); }
    if (outcome.notice) setNotice({ text: outcome.notice, failed: Boolean(outcome.failed) });
  }, []);

  const delay = useRef(autoLoadDelay);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!wantsAutoLoad || autoStarted.current) return;
    const timer = window.setTimeout(() => { autoStarted.current = true; void load(); }, delay.current);
    return () => window.clearTimeout(timer);
  }, [wantsAutoLoad, load]);

  const act = async (action: FileAction) => {
    if (action === 'preview') { if (!loading) void load(); return; }
    if (busy) return;
    setBusy(action);
    setNotice(null);
    const outcome = await runFileAction(window.electronAPI, file, action, () => mounted.current);
    if (!mounted.current) return;
    setBusy(null);
    if (outcome.notice) setNotice({ text: outcome.notice, failed: Boolean(outcome.failed) });
  };

  const showing = !broken && Boolean((rasterMime(file.mimeType) && (preview || file.thumbnail)) || preview?.content);
  const status = notice ?? (preview?.truncated ? { text: 'Showing the first 64 KB.', failed: false } : null);

  return (
    <>
      <div className="ui-toolbar dm-file-toolbar">
        {nav}
        <span className="flex-1" />
        {openable && (
          <Button variant="ghost" icon={ExternalLink} disabled={Boolean(busy)} title="Open in default app" aria-label="Open in default app" onClick={() => void act('open')}>
            <span className="dm-file-toolbar-label">{busy === 'open' ? 'Opening…' : 'Open'}</span>
          </Button>
        )}
        <Button variant={showing || loading ? 'primary' : 'secondary'} icon={Download} disabled={Boolean(busy)}
          title="Save as…" aria-label="Save as…" className="ml-1" onClick={() => void act('save')}>
          {busy === 'save' ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <div className="dm-file-body">
        <header className="dm-file-meta">
          <div className="dm-file-meta-text">
            <h2 dir="auto" title={filename}>{filename}</h2>
            <p>
              <span className="dm-file-meta-who">
                <Avatar name={file.senderName || file.senderEmail} seed={file.senderEmail} size={18} />
                <bdi title={file.senderEmail}>{sender}</bdi>
              </span>
              {received && <time dateTime={file.receivedAt}>{received}</time>}
              <span>{formatByteSize(file.sizeBytes)}</span>
            </p>
          </div>
          <button type="button" className="dm-file-source" onClick={onSource} title="Open conversation"
            aria-label={`Open conversation: ${subject || '(no subject)'}`}>
            <Mail aria-hidden="true" />
            <span><small>From conversation</small><b dir="auto">{subject || '(no subject)'}</b></span>
            <ArrowRight aria-hidden="true" />
          </button>
        </header>
        <FileStage file={file} filename={filename} preview={preview} loading={loading} busy={Boolean(busy)}
          openable={openable} broken={broken} onBroken={() => setBroken(true)} onAction={action => void act(action)} />
        {status && <p className="dm-file-notice" role="status" data-failed={status.failed || undefined}>{status.text}</p>}
      </div>
    </>
  );
}
