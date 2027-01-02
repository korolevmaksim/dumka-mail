import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  groupShelfFiles, SHELF_FILE_TYPE_LABELS, shelfFileId, shelfFileTypes, type ShelfFile, type ShelfFileType,
} from '../../../../shared/attachmentShelf';
import { messageHeaderDate } from '../../../../shared/dateFormat';
import { IconButton } from '../ui';
import { FileArtwork } from './FileArtwork';
import { fileDate, fileSender } from './fileDisplay';

interface FileBrowserListProps {
  /** Every file in scope, for the type filters. */
  all: ShelfFile[];
  /** The files of the chosen type. */
  files: ShelfFile[];
  scope: string;
  type: ShelfFileType | null;
  selectedId: string | null;
  /** Set when only the newest files are listed. */
  limitNote?: string;
  embedded?: boolean;
  subjectOf: (file: ShelfFile) => string;
  thumbnailOf?: (file: ShelfFile) => string | undefined;
  onType: (type: ShelfFileType | null) => void;
  onPick: (file: ShelfFile) => void;
  onClose: () => void;
}

export function FileBrowserList({
  all, files, scope, type, selectedId, limitNote, embedded = false, subjectOf, thumbnailOf, onType, onPick, onClose,
}: FileBrowserListProps) {
  const now = new Date();
  const list = useRef<HTMLDivElement>(null);
  const types = shelfFileTypes(all);

  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    row?.scrollIntoView({ block: 'nearest' });
    // Keep the keyboard focus on the chosen row when it was in the list.
    if (row && list.current?.contains(document.activeElement) && document.activeElement !== row) row.focus({ preventScroll: true });
  }, [selectedId]);

  return (
    <section className="dm-files-browser" data-embedded={embedded || undefined} aria-label="All files">
      <div className="dm-files-browser-head">
        <IconButton icon={ArrowLeft} label="Back to conversations" title="Back to conversations (Esc)" onClick={onClose} />
        <h2 className="ui-title">Files</h2>
        <span className="ui-meta truncate" title={scope}>{scope}</span>
      </div>
      {types.length > 1 && (
        <div className="dm-files-types" role="group" aria-label="File type">
          <button type="button" className="ui-chip" aria-pressed={type === null} onClick={() => onType(null)}>All</button>
          {types.map(item => (
            <button key={item} type="button" className="ui-chip" aria-pressed={type === item} onClick={() => onType(item)}>
              {SHELF_FILE_TYPE_LABELS[item]}
            </button>
          ))}
        </div>
      )}
      <div ref={list} className="dm-files-list" role="listbox" aria-label="Files">
        {groupShelfFiles(files, now).map((group, index) => (
          <div key={`${group.period}-${index}`} role="group" aria-label={group.period}>
            <div className="ui-label dm-files-period" aria-hidden="true">{group.period}</div>
            {group.files.map(file => {
              const id = shelfFileId(file);
              const selected = id === selectedId;
              const date = fileDate(file.receivedAt, now);
              const fullDate = messageHeaderDate(file.receivedAt);
              const subject = subjectOf(file);
              return (
                <button key={id} type="button" role="option" aria-selected={selected} tabIndex={selected ? 0 : -1}
                  className="dm-files-item" data-file-row={id} title={[file.filename, fullDate].filter(Boolean).join(' · ')}
                  onClick={() => onPick(file)}>
                  <FileArtwork file={file} size="md" data={file.thumbnail || thumbnailOf?.(file)} />
                  <span className="dm-files-item-text">
                    <span className="dm-files-item-line">
                      <b dir="auto">{file.filename}</b>
                      {date && <time dateTime={file.receivedAt}>{date}</time>}
                    </span>
                    <small dir="auto">{[fileSender(file), subject].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
        {limitNote && <p className="ui-meta dm-files-note">{limitNote}</p>}
      </div>
    </section>
  );
}
