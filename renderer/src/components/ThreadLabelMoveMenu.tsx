import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Folder, FolderInput, Minus, RefreshCw, Search, X } from 'lucide-react';
import {
  filterLabelTree,
  flattenLabelTree,
  labelDotColor,
  normalizeLabelTree,
  selectableLabeledNodes,
  type LabelPresence,
  type LabelTreeNode,
} from '../../../shared/labels';
import { useEscapeLayer } from '../hooks/useEscapeLayer';
import { cx, IconButton, MenuLabel } from './ui';
import './common/menus.css';

interface ThreadLabelMoveMenuProps {
  nodes: LabelTreeNode[];
  onMove?: (labelId: string) => void;
  onApply?: (labelId: string) => void;
  onRemove?: (labelId: string) => void;
  onSyncLabels: () => void;
  onClose?: () => void;
  currentLabelIds?: readonly string[];
  labelPresenceById?: Readonly<Record<string, LabelPresence>>;
  className?: string;
}

const indent = (depth: number) => ({ paddingLeft: 9 + Math.min(depth, 4) * 14 });

export function ThreadLabelMoveMenu({
  nodes,
  onMove,
  onApply,
  onRemove,
  onSyncLabels,
  onClose,
  currentLabelIds = [],
  labelPresenceById = {},
  className = '',
}: ThreadLabelMoveMenuProps) {
  useEscapeLayer(true, onClose);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const currentLabelSet = new Set(currentLabelIds);
  const visibleNodes = useMemo(() => filterLabelTree(normalizeLabelTree(nodes), query), [nodes, query]);
  const renderedNodes = useMemo(() => flattenLabelTree(visibleNodes), [visibleNodes]);
  const labeledNodes = useMemo(() => selectableLabeledNodes(visibleNodes), [visibleNodes]);
  const index = Math.min(activeIndex, Math.max(0, labeledNodes.length - 1));
  const activeId = labeledNodes[index]?.label?.id;
  const optionId = (labelId: string) => `${listId}-${labelId}`;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => previous?.focus();
  }, []);

  const presenceOf = (labelId: string): LabelPresence =>
    labelPresenceById[labelId] || (currentLabelSet.has(labelId) ? 'all' : 'none');

  /** What choosing the row does: take a fully applied label off, else apply it, else move there. */
  const primary = (labelId: string): { run: (id: string) => void; verb: string } | null => {
    const presence = presenceOf(labelId);
    if (onRemove && (presence === 'all' || (presence === 'some' && !onApply && !onMove))) return { run: onRemove, verb: 'Remove label' };
    if (onApply) return { run: onApply, verb: 'Apply label' };
    if (onMove) return { run: onMove, verb: 'Move to label' };
    return null;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
      return;
    }
    if (event.target !== inputRef.current || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(0, Math.min(labeledNodes.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      setActiveIndex(next);
      const id = labeledNodes[next]?.label?.id;
      if (id) document.getElementById(optionId(id))?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter' && activeId) {
      event.preventDefault();
      primary(activeId)?.run(activeId);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Labels"
      className={cx('ui-pop menu-surface menu-hosted', className)}
      onClick={event => event.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      {nodes.length > 0 && (
        <div className="ui-search menu-input">
          <Search aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            aria-controls={listId}
            aria-activedescendant={activeId ? optionId(activeId) : undefined}
            autoComplete="off"
            value={query}
            onChange={event => { setQuery(event.target.value); setActiveIndex(0); }}
            placeholder="Find a label"
            aria-label="Filter labels"
          />
        </div>
      )}
      <MenuLabel>{onApply ? 'Labels' : 'Move to label'}</MenuLabel>
      <div id={listId} className="menu-list" role="group" aria-label="Labels">
        {renderedNodes.map(node => {
          if (!node.label) {
            return (
              <div key={node.fullName} className="label-parent" style={indent(node.depth)} role="presentation">
                <Folder aria-hidden="true" /><span className="menu-text">{node.segment}</span>
              </div>
            );
          }
          const labelId = node.label.id;
          const presence = presenceOf(labelId);
          const action = primary(labelId);
          const isActive = labelId === activeId;
          return (
            <div key={node.fullName} className="label-row" role="presentation" data-active={isActive || undefined}
              onMouseMove={() => { if (!isActive) setActiveIndex(labeledNodes.indexOf(node)); }}>
              <button id={optionId(labelId)} type="button" className="ui-menu-item" style={indent(node.depth)}
                role={onApply ? 'checkbox' : undefined} disabled={!action} tabIndex={isActive ? 0 : -1}
                aria-checked={onApply ? (presence === 'some' ? 'mixed' : presence === 'all') : undefined}
                aria-label={onApply ? node.label.name : `${action?.verb ?? 'Label'} ${node.label.name}`}
                title={action ? `${action.verb}: ${node.label.name}` : node.label.name}
                onClick={() => action?.run(labelId)}>
                <i className="label-dot" style={{ background: labelDotColor(node.label) }} aria-hidden="true" />
                <span className="menu-text">{node.segment}</span>
                {presence === 'all' && <Check className="label-check" aria-hidden="true" />}
                {presence === 'some' && <Minus className="label-check" aria-hidden="true" />}
              </button>
              {onRemove && presence === 'some' && action?.verb !== 'Remove label' && (
                <IconButton icon={X} size="sm" label={`Remove ${node.label.name} from all`} title="Remove from all" onClick={() => onRemove(labelId)} />
              )}
              {onMove && action?.verb !== 'Move to label' && (
                <IconButton icon={FolderInput} size="sm" label={`Move to ${node.label.name}`} title="Move here and archive" onClick={() => onMove(labelId)} />
              )}
            </div>
          );
        })}
      </div>
      {nodes.length === 0 ? (
        <>
          <p className="menu-note">No labels yet.</p>
          <button type="button" className="ui-menu-item" onClick={onSyncLabels}>
            <RefreshCw aria-hidden="true" /><span className="menu-text">Sync Gmail labels</span>
          </button>
        </>
      ) : renderedNodes.length === 0 && <p className="menu-note" role="status">No labels match “{query.trim()}”.</p>}
    </div>
  );
}
