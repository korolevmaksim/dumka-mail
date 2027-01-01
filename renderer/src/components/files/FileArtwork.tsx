import { useState } from 'react';
import { Calendar, File, FileArchive, FileAudio, FileCode, FileSpreadsheet, FileText, FileVideo, Image, Presentation } from 'lucide-react';
import { fileExtension, previewKind } from '../../../../shared/attachments';
import { rasterMime, type ShelfFile } from '../../../../shared/attachmentShelf';

const icons = {
  calendar: Calendar, generic: File, archive: FileArchive, audio: FileAudio, code: FileCode,
  spreadsheet: FileSpreadsheet, document: FileText, pdf: FileText, text: FileText,
  video: FileVideo, image: Image, presentation: Presentation,
};

export function FileArtwork({ file, data = file.thumbnail }: { file: ShelfFile; data?: string }) {
  const [failed, setFailed] = useState(false);
  const mime = rasterMime(file.mimeType);
  const kind = previewKind(file.mimeType, file.filename);
  const Icon = icons[kind];
  const extension = fileExtension(file.filename);
  return (
    <span className="dm-file-art" data-kind={kind} aria-hidden="true">
      {mime && data && !failed
        ? <img src={`data:${mime};base64,${data.replace(/-/g, '+').replace(/_/g, '/')}`}
            alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
        : <><Icon size={25} strokeWidth={1.6} />
            <span>{/^[a-z0-9]{1,6}$/i.test(extension) ? extension : kind === 'generic' ? 'File' : kind}</span></>}
    </span>
  );
}
