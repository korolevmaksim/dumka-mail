import { useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { shortcutGuideColumns, shortcutGuideSections, splitShortcutKeys } from '../../../../shared/shortcutGuide';
import { KEYMAP_GROUP_LABELS, shortcutPresetLabel, type KeymapGroup } from '../../../../shared/appKeymap';
import type { ShortcutSettings } from '../../../../shared/types';
import { IconButton, Kbd } from '../ui';
import './commands/commands.css';

interface ShortcutGuideOverlayProps {
  isOpen: boolean;
  settings: ShortcutSettings;
  onClose: () => void;
}

export function ShortcutGuideOverlay({ isOpen, ...props }: ShortcutGuideOverlayProps) {
  return isOpen ? <OpenGuide {...props} /> : null;
}

function OpenGuide({ settings, onClose }: Omit<ShortcutGuideOverlayProps, 'isOpen'>) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEscapeLayer(true, onClose);
  useDialogFocus(dialogRef, dialogRef, onClose);

  return (
    <div className="ui-scrim" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-guide-title"
        className="ui-dialog shortcut-guide"
        tabIndex={-1}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => {
          event.stopPropagation();
          const delta = event.key === 'ArrowDown' ? 48 : event.key === 'ArrowUp' ? -48 : 0;
          if (delta && event.target === event.currentTarget) event.currentTarget.querySelector('.shortcut-sections')?.scrollBy({ top: delta });
        }}
      >
        <header className="ui-dialog-head">
          <div>
            <h2 id="shortcut-guide-title">Keyboard shortcuts</h2>
            <p className="ui-meta mt-1">{shortcutPresetLabel(settings.mode)}. Only keys that work with your settings are listed.</p>
          </div>
          <IconButton icon={X} label="Close keyboard shortcuts" title="Close" onClick={onClose} />
        </header>
        <div className="ui-dialog-body shortcut-sections" tabIndex={0} role="region" aria-label="Shortcut list">
          {shortcutGuideColumns(shortcutGuideSections(settings)).map((column, index) => (
            <div key={index}>
              {column.map(section => (
                <section key={section.title}>
                  <h3 className="ui-label">{KEYMAP_GROUP_LABELS[section.title as KeymapGroup] ?? section.title}</h3>
                  <dl>
                    {section.items.map(item => (
                      <div key={item.label}>
                        <dt>{item.label}</dt>
                        <dd>{splitShortcutKeys(item.keys).map(keys => <Kbd key={keys}>{keys}</Kbd>)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
