import { useEffect, useRef, useState } from 'react';
import { Calendar, Download, File, FileArchive, FileAudio, FileCode, FileSpreadsheet, FileText, FileVideo, Image, Presentation, type LucideIcon } from 'lucide-react';
import { formatByteSize, previewKind, sanitizeAttachmentFilename, type AttachmentPreviewKind } from '../../../../shared/attachments';
import { byRecentFile, type ShelfFile } from '../../../../shared/attachmentShelf';
import { formatDateTime } from '../../../../shared/dateFormat';
import type { MailThread } from '../../../../shared/types';
import { addressKey, type Person } from '../../lib/people';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { IconButton } from '../ui';
import { revealThread } from './panelNavigation';

/** Only the newest conversations with files are read. */
const FILE_THREADS = 12;

const ICONS: Record<AttachmentPreviewKind, LucideIcon> = {
  calendar: Calendar, generic: File, archive: FileArchive, audio: FileAudio, code: FileCode, spreadsheet: FileSpreadsheet,
  document: FileText, pdf: FileText, text: FileText, video: FileVideo, image: Image, presentation: Presentation,
};

function useContactFiles(email: string, threads: MailThread[]): ShelfFile[] {
  const [files, setFiles] = useState<ShelfFile[]>([]);
  const candidates = threads.filter(thread => thread.hasAttachments).slice(0, FILE_THREADS);
  const latest = useRef(candidates);
  latest.current = candidates;
  const key = candidates.map(thread => `${thread.accountId}:${thread.id}:${thread.lastMessageAt}`).join('|');

  useEffect(() => {
    let active = true;
    const batches = new Map<string, string[]>();
    for (const thread of latest.current) batches.set(thread.accountId, [...(batches.get(thread.accountId) ?? []), thread.id]);
    if (batches.size === 0) { setFiles([]); return; }
    // Moving quickly through the list reads nothing.
    const timer = window.setTimeout(() => {
      Promise.all(Array.from(batches, ([accountId, threadIds]) =>
        window.electronAPI.listShelfFiles({ accountId, threadIds, query: `from:${email}` })))
        .then(pages => {
          if (!active) return;
          setFiles(pages.flatMap(page => page.files)
            .filter(file => addressKey(file.senderEmail) === addressKey(email) && previewKind(file.mimeType, file.filename) !== 'calendar')
            .sort(byRecentFile));
        })
        .catch(error => { console.warn('Could not list the files of this contact:', error); });
    }, 150);
    return () => { active = false; window.clearTimeout(timer); };
  }, [email, key]);
  return files;
}

async function saveFile(file: ShelfFile): Promise<void> {
  const { accountId, threadId, messageId, id, index } = file;
  try {
    const part = await window.electronAPI.readShelfFile({ accountId, threadId, messageId, id, index });
    if (!part || part.filename !== file.filename) {
      emitToast({ type: 'warning', message: 'This file is no longer available. Open the conversation to check.' });
      return;
    }
    const result = await window.electronAPI.downloadAttachment(accountId, messageId, part.attachmentId || part.id,
      sanitizeAttachmentFilename(file.filename), { base64Data: part.base64Data });
    if (result.ok) {
      const path = result.filePath;
      emitToast({ type: 'success', message: `Saved ${file.filename}`, actionLabel: 'Show in folder', onAction: () => { void window.electronAPI.revealInFolder(path); } });
    }
  } catch (error) {
    console.error('Could not save the file:', error);
    emitToast({ type: 'error', message: 'Could not save this file.' });
  }
}

export function ContactFiles({ person, limit }: { person: Person; limit: number }) {
  const store = useAppStore();
  const files = useContactFiles(person.email, person.threads);
  if (files.length === 0) return null;
  return (
    <section>
      <h3 className="ui-label">Files <span className="cc-count">{files.length}</span></h3>
      {files.slice(0, limit).map(file => {
        const kind = previewKind(file.mimeType, file.filename);
        const Icon = ICONS[kind];
        const thread = person.threads.find(item => item.id === file.threadId && item.accountId === file.accountId);
        return (
          <div key={`${file.accountId}:${file.messageId}:${file.index}`} className="cc-file">
            <button type="button" className="sp-item" data-plain title={`${file.filename} · ${formatByteSize(file.sizeBytes)} · Show in conversation`}
              onClick={() => { if (thread) void revealThread(store, thread, file.messageId); }}>
              <Icon className="cc-file-icon" data-kind={kind} aria-hidden="true" />
              <span className="sp-item-text"><b>{file.filename}</b></span>
              <small>{formatDateTime(file.receivedAt)}</small>
            </button>
            <IconButton size="sm" icon={Download} label={`Save ${file.filename}`} title="Save" onClick={() => void saveFile(file)} />
          </div>
        );
      })}
    </section>
  );
}
