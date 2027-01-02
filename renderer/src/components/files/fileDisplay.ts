import type { ShelfFile } from '../../../../shared/attachmentShelf';
import { fileExtension, previewKind, type AttachmentPreviewKind } from '../../../../shared/attachments';
import { formatDateTime, formatTime } from '../../../../shared/dateFormat';

/** Always a day and a time: "Today, 10:54", "Nov 12, 14:30", "Jun 14, 2021, 08:30". */
export function fileDate(receivedAt: string, now: Date = new Date()): string {
  const full = formatDateTime(receivedAt, now);
  if (!full) return '';
  const sameDay = new Date(receivedAt).toDateString() === now.toDateString();
  return sameDay ? `Today, ${formatTime(receivedAt)}` : full;
}

export function isOwnFile(file: Pick<ShelfFile, 'senderEmail' | 'accountId'>): boolean {
  return file.senderEmail.trim().toLowerCase() === file.accountId.trim().toLowerCase();
}

export function fileSender(file: Pick<ShelfFile, 'senderName' | 'senderEmail' | 'accountId'>): string {
  return isOwnFile(file) ? 'You' : file.senderName.trim() || file.senderEmail;
}

/** The first name of a person; a longer organisation name stays whole and is cut by the layout. */
export function shortSender(file: Pick<ShelfFile, 'senderName' | 'senderEmail' | 'accountId'>): string {
  const name = fileSender(file);
  if (name.includes('@')) return name.split('@')[0];
  const words = name.replace(/["']/g, '').split(/\s+/);
  return words.length === 2 && !name.includes(',') ? words[0] : name;
}

export function fileCount(count: number, limit: number): string {
  return count > limit ? `${limit}+` : String(count);
}

const KIND_NAMES: Record<AttachmentPreviewKind, string> = {
  image: 'Image', pdf: 'PDF document', document: 'Document', spreadsheet: 'Spreadsheet',
  presentation: 'Presentation', archive: 'Archive', audio: 'Audio', video: 'Video',
  code: 'Code', text: 'Text file', calendar: 'Calendar event', generic: 'File',
};

export function fileKindName(file: Pick<ShelfFile, 'mimeType' | 'filename'>): string {
  return KIND_NAMES[previewKind(file.mimeType, file.filename)];
}

/** "PDF", "XLSX", or '' when the name has no readable extension. */
export function fileExtensionLabel(filename: string): string {
  const extension = fileExtension(filename);
  return /^[a-z0-9]{1,5}$/i.test(extension) ? extension.toUpperCase() : '';
}

export function rasterSource(mime: string, data: string): string {
  return `data:${mime};base64,${data.replace(/-/g, '+').replace(/_/g, '/')}`;
}

/** Rows of a CSV excerpt for display. Null when it does not look like a table. */
export function parseCsvPreview(text: string, maxRows = 200, maxColumns = 20): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== '') rows.push(row.slice(0, maxColumns));
    row = [];
    cell = '';
  };
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') endRow();
    else if (char !== '\r') cell += char;
  }
  if (rows.length < maxRows && (cell || row.length)) endRow();
  return rows.length > 1 && rows[0].length > 1 ? rows : null;
}
