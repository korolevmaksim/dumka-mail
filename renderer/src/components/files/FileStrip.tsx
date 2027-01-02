import { ChevronDown, ChevronRight, Paperclip } from 'lucide-react';
import { SHELF_FILE_LIMIT, shelfFileId, type ShelfFile } from '../../../../shared/attachmentShelf';
import { messageHeaderDate } from '../../../../shared/dateFormat';
import { FileArtwork } from './FileArtwork';
import { fileCount, fileDate, fileSender, shortSender } from './fileDisplay';

export const STRIP_ROWS = 3;
export const STRIP_SEARCH_ROWS = 6;

interface FileStripProps {
  files: ShelfFile[];
  onPick: (file: ShelfFile) => void;
  title?: string;
  rows?: number;
  expanded?: boolean;
  hideSender?: boolean;
  selectedId?: string | null;
  thumbnailOf?: (file: ShelfFile) => string | undefined;
  onToggle?: () => void;
  onSeeAll?: () => void;
}

export function FileStrip({
  files, onPick, title = 'Recent files', rows = STRIP_ROWS, expanded = true, hideSender = false,
  selectedId, thumbnailOf, onToggle, onSeeAll,
}: FileStripProps) {
  if (files.length === 0) return null;
  const now = new Date();
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <section className="dm-file-strip" aria-label={title}>
      <div className="dm-file-strip-head">
        <button type="button" className="dm-files-toggle" aria-expanded={expanded}
          aria-controls={expanded ? 'dm-file-strip' : undefined}
          title={expanded ? 'Hide files' : 'Show files'} onClick={onToggle}>
          <Paperclip aria-hidden="true" />
          <span dir="auto">{title}</span>
          <em>{fileCount(files.length, SHELF_FILE_LIMIT)}</em>
          <Chevron aria-hidden="true" />
        </button>
        {onSeeAll && <button type="button" className="ui-link" onClick={onSeeAll} aria-label="See all files">See all</button>}
      </div>
      {expanded && (
        <div id="dm-file-strip" className="dm-file-rows">
          {files.slice(0, rows).map(file => {
            const id = shelfFileId(file);
            const date = fileDate(file.receivedAt, now);
            const fullDate = messageHeaderDate(file.receivedAt);
            return (
              <button key={id} type="button" className="dm-file-row" data-file-row={id}
                aria-current={id === selectedId || undefined}
                title={[file.filename, fileSender(file), fullDate].filter(Boolean).join(' · ')}
                onClick={() => onPick(file)}>
                <FileArtwork file={file} data={file.thumbnail || thumbnailOf?.(file)} />
                <span className="dm-file-name" dir="auto">{file.filename}</span>
                {!hideSender && <span className="dm-file-who" dir="auto">{shortSender(file)}</span>}
                {date && <time dateTime={file.receivedAt} aria-label={`Received ${fullDate}`}>{date}</time>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
