import { useMemo } from 'react';
import { Download, ExternalLink, Eye, LoaderCircle } from 'lucide-react';
import { formatByteSize, isPotentiallyUnsafe } from '../../../../shared/attachments';
import { rasterMime, SHELF_PREVIEW_BYTES, shelfPreviewKind, type ShelfFile } from '../../../../shared/attachmentShelf';
import { Button } from '../ui';
import { FileArtwork } from './FileArtwork';
import type { FileAction, FilePreviewData } from './fileActions';
import { fileExtensionLabel, fileKindName, parseCsvPreview, rasterSource } from './fileDisplay';

interface FileStageProps {
  file: ShelfFile;
  filename: string;
  preview: FilePreviewData | undefined;
  loading: boolean;
  busy: boolean;
  openable: boolean;
  broken: boolean;
  onBroken: () => void;
  onAction: (action: FileAction) => void;
}

function fallbackReason(file: ShelfFile, filename: string, openable: boolean, broken: boolean): string {
  if (broken) return 'This image could not be shown here.';
  if (isPotentiallyUnsafe(filename)) return 'This type of file can run programs, so Dumka does not open it. Save it only if you trust the sender.';
  if (!openable) return 'Dumka does not preview or open this type of file. You can save it.';
  if (file.sizeBytes > SHELF_PREVIEW_BYTES && rasterMime(file.mimeType)) return 'This image is too large to preview here.';
  return 'No preview for this type of file. Open it in your default app to see it.';
}

export function FileStage({ file, filename, preview, loading, busy, openable, broken, onBroken, onAction }: FileStageProps) {
  const mime = rasterMime(file.mimeType);
  const kind = shelfPreviewKind(file);
  const image = mime && !broken ? preview?.content || file.thumbnail : undefined;
  const text = kind === 'text' ? preview?.content : undefined;
  const table = useMemo(() => (
    text && /^text\/csv/i.test(file.mimeType) ? parseCsvPreview(text) : null
  ), [text, file.mimeType]);

  if (mime && image) {
    return (
      <div className="dm-file-stage" data-content="image">
        <img src={rasterSource(mime, image)} alt={filename} decoding="async" onError={onBroken} />
      </div>
    );
  }
  if (text) {
    return (
      <div className="dm-file-stage" data-content="text" tabIndex={0} role="region" aria-label={`Contents of ${filename}`}>
        {table ? (
          <table className="dm-file-table">
            <thead><tr>{table[0].map((cell, i) => <th key={i} scope="col">{cell}</th>)}</tr></thead>
            <tbody>{table.slice(1).map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
          </table>
        ) : <pre className="dm-file-text" dir="auto">{text}</pre>}
      </div>
    );
  }
  if (loading) {
    return (
      <div className="dm-file-stage" role="status">
        <div className="dm-file-fallback">
          <LoaderCircle className="dm-file-spinner animate-spin" aria-hidden="true" />
          <p>Loading preview…</p>
        </div>
      </div>
    );
  }

  const canLoad = Boolean(kind) && !broken && !preview;
  const kindName = fileKindName(file);
  const extension = fileExtensionLabel(filename);
  const details = [kindName.includes(extension) ? '' : extension, formatByteSize(file.sizeBytes)].filter(Boolean).join(' · ');
  return (
    <div className="dm-file-stage">
      <div className="dm-file-fallback">
        <FileArtwork file={file} data="" size="lg" />
        <div>
          <h3>{kindName}</h3>
          <p className="ui-meta">{details}</p>
        </div>
        <p>{canLoad ? 'Load a preview to see this file here.' : preview && !broken ? 'This file is empty.' : fallbackReason(file, filename, openable, broken)}</p>
        <div className="dm-file-fallback-actions">
          {canLoad && <Button variant="primary" icon={Eye} disabled={busy} onClick={() => onAction('preview')}>Load preview</Button>}
          {openable && (
            <Button variant={canLoad ? 'secondary' : 'primary'} icon={ExternalLink} disabled={busy}
              title="Open in default app" onClick={() => onAction('open')}>Open</Button>
          )}
          {!openable && (
            <Button variant={canLoad ? 'secondary' : 'primary'} icon={Download} disabled={busy}
              title="Save as…" onClick={() => onAction('save')}>Save</Button>
          )}
        </div>
      </div>
    </div>
  );
}
