import { useLayoutEffect, useRef, useState } from 'react';
import { Download, ExternalLink, MailOpen, X } from 'lucide-react';
import { canOpenExternally, formatByteSize, sanitizeAttachmentFilename } from '../../../../shared/attachments';
import { rasterMime, SHELF_PREVIEW_BYTES, type ShelfFile } from '../../../../shared/attachmentShelf';
import { messageHeaderDate } from '../../../../shared/dateFormat';
import { FileArtwork } from './FileArtwork';

interface FilePreviewProps {
  file: ShelfFile;
  subject: string;
  onClose: () => void;
  onSource: () => void;
}

type Action = 'preview' | 'open' | 'save';

export function FilePreview({ file, subject, onClose, onSource }: FilePreviewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [preview, setPreview] = useState(file.thumbnail);
  const [notice, setNotice] = useState('');
  const { accountId, threadId, messageId, id, index, mimeType, sizeBytes } = file;
  const filename = sanitizeAttachmentFilename(file.filename);
  const received = messageHeaderDate(file.receivedAt);
  const openable = canOpenExternally(mimeType, filename);
  const image = rasterMime(mimeType);
  const text = /^(?:text\/(?:plain|csv|calendar|markdown)|application\/json)(?:;|$)/i.test(mimeType);
  const canPreview = (image || text) && sizeBytes > 0 && sizeBytes <= SHELF_PREVIEW_BYTES;

  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  const run = async (action: Action) => {
    if (busy) return;
    setBusy(action);
    setNotice('');
    try {
      const api = window.electronAPI;
      const part = await api.readShelfFile({ accountId, threadId, messageId, id, index });
      if (!dialog.current?.open) return;
      if (!part || part.filename !== file.filename || part.mimeType !== mimeType || part.sizeBytes !== sizeBytes) {
        setNotice('This file has changed or is no longer available. Open the message to check.');
        return;
      }
      const fetchId = part.attachmentId || part.id;
      const base64Data = part.base64Data;
      if (action === 'preview' && canPreview) {
        const data = base64Data || await api.fetchAttachmentData(accountId, messageId, fetchId);
        if (!data || data.length > Math.ceil(SHELF_PREVIEW_BYTES / 3) * 4) {
          setNotice('Preview unavailable. Save the file to view it.');
          return;
        }
        // Never load active documents or mail markup into a frame or webview.
        if (text) {
          const raw = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
          setPreview(new TextDecoder().decode(Uint8Array.from(raw.slice(0, 64_000), char => char.charCodeAt(0))));
          if (raw.length > 64_000) setNotice('Showing the first 64 KB.');
        } else {
          setPreview(data);
        }
      } else if (action === 'open' && openable) {
        const result = await api.openAttachment(accountId, messageId, fetchId, filename, mimeType, { base64Data });
        if (!result.ok) setNotice(result.message);
      } else if (action === 'save') {
        const result = await api.downloadAttachment(accountId, messageId, fetchId, filename, { base64Data, saveAs: true });
        if (result.ok) setNotice('File saved.');
      }
    } catch {
      setNotice(`Could not ${action} this file. Check your connection and try again.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <dialog
      className="dm-file-dialog" ref={dialog} role="dialog" aria-modal="true" aria-label={filename}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={event => event.stopPropagation()}
    >
      <div>
        <header>
          <h2 dir="auto">{filename}</h2>
          <button type="button" onClick={onClose} aria-label="Close preview" title="Close preview (Esc)"><X size={18} /></button>
        </header>
        <p>
          <bdi>{file.senderName || file.senderEmail}</bdi>
          {received && <> · <time dateTime={file.receivedAt}>{received}</time></>}
          {' · '}{formatByteSize(sizeBytes)}
        </p>
        <p dir="auto">{subject}</p>
        {text && preview ? <pre>{preview}</pre> : <FileArtwork file={file} data={preview} />}
        <footer>
          <button type="button" onClick={onSource}><MailOpen size={16} />Open message</button>
          {canPreview && !preview && (
            <button type="button" disabled={!!busy} onClick={() => void run('preview')}>
              {busy === 'preview' ? 'Loading…' : 'Load preview'}
            </button>
          )}
          {openable && (
            <button type="button" disabled={!!busy} onClick={() => void run('open')} title="Open in default app">
              <ExternalLink size={16} />{busy === 'open' ? 'Opening…' : 'Open'}
            </button>
          )}
          <button type="button" disabled={!!busy} onClick={() => void run('save')}>
            <Download size={16} />{busy === 'save' ? 'Saving…' : 'Save as…'}
          </button>
        </footer>
        {notice && <p role="status">{notice}</p>}
      </div>
    </dialog>
  );
}
