import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { shortcutGuideSections } from '../../../../shared/shortcutGuide';
import { KEYMAP_GROUP_LABELS, shortcutPresetLabel, type KeymapGroup } from '../../../../shared/appKeymap';
import type { ShortcutSettings } from '../../../../shared/types';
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
  const closeRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onClose);
  useDialogFocus(dialogRef, closeRef, onClose);

  return (
    <div className="palette-shade absolute inset-0 z-[70] flex items-start justify-center bg-black/40 select-none" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-guide-title"
        className="dm-overlay palette shortcut-guide"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => event.stopPropagation()}
      >
        <header>
          <Keyboard aria-hidden="true" />
          <div>
            <h2 id="shortcut-guide-title">Keyboard shortcuts</h2>
            <p>{shortcutPresetLabel(settings.mode)}. Only keys that work with your settings are listed.</p>
          </div>
          <button ref={closeRef} type="button" title="Close" aria-label="Close keyboard shortcuts" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </header>
        <div className="shortcut-sections" tabIndex={0} role="region" aria-label="Shortcut list">
          {shortcutGuideSections(settings).map(section => (
            <section key={section.title}>
              <h3>{KEYMAP_GROUP_LABELS[section.title as KeymapGroup] ?? section.title}</h3>
              <dl>
                {section.items.map(item => (
                  <div key={item.label}><dt>{item.label}</dt><dd><kbd>{item.keys}</kbd></dd></div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
