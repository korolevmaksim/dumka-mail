import { useState } from 'react';
import { Download, File } from 'lucide-react';
import { canOpenExternally, fileExtension, formatByteSize, previewKind, type AttachmentPreviewKind } from '../../../../shared/attachments';
import type { AttachmentMetadata } from '../../../../shared/types';
import { emitToast } from '../../lib/toastBus';
import { IconButton, type Tone } from '../ui';

const TONES: Partial<Record<AttachmentPreviewKind, Tone>> = {
  pdf: 'danger', spreadsheet: 'success', presentation: 'warning', document: 'info', image: 'accent', calendar: 'info',
};

export function attachmentFetchId(attachment: AttachmentMetadata): string | null {
  return attachment.attachmentId || attachment.id || null;
}

const reason = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

export function AttachmentChip({ accountId, messageId, attachment }: { accountId: string; messageId: string; attachment: AttachmentMetadata }) {
  const [busy, setBusy] = useState(false);
  const fetchId = attachmentFetchId(attachment) || attachment.id;
  const mime = attachment.mimeType || '';
  const openable = canOpenExternally(mime, attachment.filename);
  const kind = previewKind(mime, attachment.filename);
  const extension = fileExtension(attachment.filename).toUpperCase();
  const payload = attachment.base64Data ? { base64Data: attachment.base64Data } : undefined;

  const run = async (task: () => Promise<void>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (error) {
      emitToast({ type: 'error', message: reason(error, fallback) });
    } finally {
      setBusy(false);
    }
  };

  const open = () => run(async () => {
    const result = await window.electronAPI.openAttachment(accountId, messageId, fetchId, attachment.filename, mime, payload);
    if (!result.ok) emitToast({ type: result.reason === 'unsafe' ? 'warning' : 'error', message: result.message });
  }, 'Could not open the attachment');

  const download = (saveAs: boolean) => run(async () => {
    const result = await window.electronAPI.downloadAttachment(accountId, messageId, fetchId, attachment.filename, { ...payload, saveAs });
    // Cancelled in the save dialog.
    if (!result.ok) return;
    const saved = result.filePath.split(/[\\/]/).pop() || attachment.filename;
    emitToast({
      type: 'success', message: `Saved ${saved}`, actionLabel: 'Show in folder', duration: 5000,
      onAction: () => { void window.electronAPI.revealInFolder(result.filePath); },
    });
  }, 'Could not download the attachment');

  const content = (
    <>
      <span className="ui-tag reader-file-kind" data-tone={TONES[kind] ?? 'neutral'} aria-hidden="true">
        {extension && extension.length <= 4 ? extension : <File />}
      </span>
      <span className="reader-file-text">
        <span className="reader-file-name">{attachment.filename}</span>
        <span className="ui-meta">{[extension, formatByteSize(attachment.sizeBytes)].filter(Boolean).join(' · ')}</span>
      </span>
    </>
  );

  return (
    <div className="reader-file" aria-busy={busy}>
      {openable ? (
        <button type="button" onClick={() => void open()} disabled={busy} title={`Open ${attachment.filename}`} className="reader-file-open">{content}</button>
      ) : (
        <span className="reader-file-open" title="This type cannot be opened from here. Download it instead.">{content}</span>
      )}
      <IconButton icon={Download} label={`Download ${attachment.filename}`} title="Download (Shift-click to choose where)"
        disabled={busy} className="print-hidden" onClick={event => void download(event.shiftKey)} />
    </div>
  );
}
