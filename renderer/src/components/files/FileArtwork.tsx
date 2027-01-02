import { useState } from 'react';
import { Calendar, File, FileArchive, FileAudio, FileCode, FileSpreadsheet, FileText, FileVideo, Image, Presentation, type LucideIcon } from 'lucide-react';
import { previewKind, type AttachmentPreviewKind } from '../../../../shared/attachments';
import { rasterMime, type ShelfFile } from '../../../../shared/attachmentShelf';
import { rasterSource } from './fileDisplay';

const ICONS: Record<AttachmentPreviewKind, LucideIcon> = {
  calendar: Calendar, generic: File, archive: FileArchive, audio: FileAudio, code: FileCode,
  spreadsheet: FileSpreadsheet, document: FileText, pdf: FileText, text: FileText,
  video: FileVideo, image: Image, presentation: Presentation,
};

/** A thumbnail of a raster image, else the icon of its type. */
export function FileArtwork({ file, data = file.thumbnail, size = 'sm' }: {
  file: ShelfFile; data?: string; size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const mime = rasterMime(file.mimeType);
  const kind = previewKind(file.mimeType, file.filename);
  const Icon = ICONS[kind];
  return (
    <span className="dm-file-art" data-kind={kind} data-size={size} aria-hidden="true">
      {mime && data && failed !== data
        ? <img src={rasterSource(mime, data)} alt="" loading="lazy" decoding="async" onError={() => setFailed(data)} />
        : <Icon strokeWidth={size === 'lg' ? 1.4 : 1.8} />}
    </span>
  );
}
