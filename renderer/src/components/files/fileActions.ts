import { canOpenExternally, sanitizeAttachmentFilename } from '../../../../shared/attachments';
import { SHELF_PREVIEW_BYTES, shelfFileId, shelfPreviewKind, type ShelfFile } from '../../../../shared/attachmentShelf';

export type FileAction = 'preview' | 'open' | 'save';
export type FileApi = Pick<Window['electronAPI'], 'readShelfFile' | 'fetchAttachmentData' | 'openAttachment' | 'downloadAttachment'>;

export interface FilePreviewData {
  /** Base64 for an image, decoded text otherwise. */
  content: string;
  truncated: boolean;
}

export interface FileActionOutcome {
  preview?: FilePreviewData;
  notice?: string;
  failed?: boolean;
}

const TEXT_PREVIEW_BYTES = 64_000;
const CACHE_SIZE = 8;
const cache = new Map<string, FilePreviewData>();

const cacheKey = (file: ShelfFile) => JSON.stringify([shelfFileId(file), file.id, file.filename, file.mimeType, file.sizeBytes]);

/** A preview already loaded in this session. */
export function cachedPreview(file: ShelfFile): FilePreviewData | undefined {
  return shelfPreviewKind(file) ? cache.get(cacheKey(file)) : undefined;
}

export function clearPreviewCache(): void {
  cache.clear();
}

function remember(file: ShelfFile, preview: FilePreviewData): FilePreviewData {
  cache.delete(cacheKey(file));
  cache.set(cacheKey(file), preview);
  const oldest = cache.keys().next().value;
  if (cache.size > CACHE_SIZE && oldest !== undefined) cache.delete(oldest);
  return preview;
}

function decodeText(data: string): FilePreviewData {
  const raw = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(raw.slice(0, TEXT_PREVIEW_BYTES), char => char.charCodeAt(0));
  return { content: new TextDecoder().decode(bytes), truncated: raw.length > TEXT_PREVIEW_BYTES };
}

/**
 * Rechecks the exact part in the local cache before anything is fetched,
 * opened or saved. `isCurrent` drops a preview the person has moved away from.
 */
export async function runFileAction(
  api: FileApi, file: ShelfFile, action: FileAction, isCurrent: () => boolean = () => true,
): Promise<FileActionOutcome> {
  const { accountId, threadId, messageId, id, index, mimeType, sizeBytes } = file;
  const filename = sanitizeAttachmentFilename(file.filename);
  const kind = shelfPreviewKind(file);
  if (action === 'preview' && !kind) return {};
  if (action === 'open' && !canOpenExternally(mimeType, filename)) return {};
  try {
    const part = await api.readShelfFile({ accountId, threadId, messageId, id, index });
    if (!isCurrent()) return {};
    if (!part || part.filename !== file.filename || part.mimeType !== mimeType || part.sizeBytes !== sizeBytes) {
      return { failed: true, notice: 'This file has changed or is no longer available. Open the conversation to check.' };
    }
    const fetchId = part.attachmentId || part.id;
    const base64Data = part.base64Data;
    switch (action) {
      case 'preview': {
        const data = base64Data || await api.fetchAttachmentData(accountId, messageId, fetchId);
        if (!data || data.length > Math.ceil(SHELF_PREVIEW_BYTES / 3) * 4) {
          return { failed: true, notice: 'Preview unavailable. Save the file to view it.' };
        }
        // Never load active documents or mail markup into a frame or webview.
        const preview = remember(file, kind === 'text' ? decodeText(data) : { content: data, truncated: false });
        return { preview };
      }
      case 'open': {
        const result = await api.openAttachment(accountId, messageId, fetchId, filename, mimeType, { base64Data });
        return result.ok ? {} : { failed: true, notice: result.message };
      }
      case 'save': {
        const result = await api.downloadAttachment(accountId, messageId, fetchId, filename, { base64Data, saveAs: true });
        return result.ok ? { notice: 'File saved.' } : {};
      }
      default: {
        const never: never = action;
        return never;
      }
    }
  } catch (error) {
    console.error(`Could not ${action} the file:`, error);
    return { failed: true, notice: `Could not ${action} this file. Check your connection and try again.` };
  }
}
