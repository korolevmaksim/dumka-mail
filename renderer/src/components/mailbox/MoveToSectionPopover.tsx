import { useCallback, useId, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { ownKeyUntilRelease } from '../../lib/heldKeys';
import { sectionOrder } from '../../../../shared/decision';
import { SECTION_LABELS } from '../../../../shared/inboxSections';
import { senderSectionPopoverHint } from '../../../../shared/senderSections';
import type { Decision, MailThread, ThreadDecision } from '../../../../shared/types';
import { Kbd } from './SectionRows';
import './harborMailbox.css';

interface MoveToSectionPopoverProps {
  thread: MailThread;
  hasModel: boolean;
  currentSection: Decision | null;
  decision?: ThreadDecision | null;
  /**
   * The sender's name when the choice can be made standing for the sender
   * (`⇧` + a section); null when it cannot (the account's own message, an
   * invitation, a security notice).
   */
  alwaysForSender?: string | null;
  onChoose: (decision: Decision, options: { always: boolean }) => void;
  onClose: () => void;
}

/** The section a digit key stands for, read from the physical key so `⇧1` is still 1. */
export function sectionDigitIndex(event: Pick<KeyboardEvent, 'key' | 'code'>): number | null {
  const fromCode = /^(?:Digit|Numpad)([1-9])$/.exec(event.code || '');
  if (fromCode) return Number(fromCode[1]) - 1;
  return /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : null;
}

/**
 * `V`: move a thread to another section (number keys or arrows, `Esc`
 * closes). With `⇧` (or the explicit standing checkbox) the choice also
 * becomes standing for the thread's sender; one-off moves never silently
 * create a standing rule.
 */
export function MoveToSectionPopover({ thread, hasModel, currentSection, alwaysForSender = null, onChoose, onClose }: MoveToSectionPopoverProps) {
  const options = sectionOrder(hasModel);
  const initialIndex = Math.max(0, options.findIndex(option => option !== currentSection));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [alwaysChecked, setAlwaysChecked] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const titleId = useId();
  const alwaysCheckboxId = useId();
  const close = useCallback(() => onClose(), [onClose]);
  useDialogFocus(dialogRef, listRef, close);

  const choose = (index: number, shiftPressed = false) => {
    const decision = options[index];
    if (!decision) return;
    const standing = (shiftPressed || alwaysChecked) && Boolean(alwaysForSender);
    // The current section is still a choice when it is made standing for the sender.
    if (decision !== currentSection || standing) onChoose(decision, { always: standing });
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keep mail shortcuts from acting on the list behind the popover.
    event.stopPropagation();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex(index => (index + delta + options.length) % options.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      // Choosing closes the popover; the held key must not go on to act on
      // the mailbox behind it (`↩` opens a conversation, `⇧1` is `!`: spam).
      ownKeyUntilRelease(event.code);
      choose(activeIndex, event.shiftKey);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const digit = sectionDigitIndex(event);
    if (digit !== null) {
      event.preventDefault();
      ownKeyUntilRelease(event.code);
      choose(digit, event.shiftKey);
    }
  };

  const subject = thread.subject.trim() || '(no subject)';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 px-4 pt-24" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-move-to-section
        onKeyDown={handleKeyDown}
        className="dm-overlay w-[min(360px,92vw)] overflow-hidden rounded-[var(--panel-radius)] border border-[var(--strong-border)] bg-[var(--panel-bg)] shadow-[var(--overlay-shadow)] select-none"
      >
        <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[calc(14px*var(--font-scale))] font-semibold text-[var(--text-primary)]">Move to section</h2>
            <p className="mt-0.5 truncate text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">{subject}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="dm-harbor-icon-btn -mr-1.5 -mt-1 cursor-pointer"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={0}
          aria-label="Sections"
          aria-activedescendant={`${titleId}-option-${activeIndex}`}
          className="p-1.5 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)]"
        >
          {options.map((decision, index) => {
            const isCurrent = decision === currentSection;
            const isActive = index === activeIndex;
            return (
              <li
                key={decision}
                id={`${titleId}-option-${index}`}
                role="option"
                aria-selected={isActive}
                aria-current={isCurrent ? 'true' : undefined}
                data-section-option={decision}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={(event) => choose(index, event.shiftKey)}
                className={`flex min-h-[36px] cursor-pointer items-center justify-between gap-2 rounded-[var(--row-radius)] px-2.5 py-1.5 text-[calc(13px*var(--font-scale))] transition-colors ${
                  isActive
                    ? 'bg-[var(--selected-row)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--hover-row)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Kbd>{index + 1}</Kbd>
                  <span className="truncate">{SECTION_LABELS[decision]}</span>
                </span>
                {isCurrent && (
                  <span className="shrink-0 rounded-[4px] bg-[var(--accent-surface)] px-1.5 py-px text-[calc(11px*var(--font-scale))] font-medium text-[var(--accent-solid)]">
                    current
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-col gap-2 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--rail-bg)_45%,var(--panel-bg))] px-4 py-2.5">
          {alwaysForSender ? (
            <label
              htmlFor={alwaysCheckboxId}
              className="flex cursor-pointer items-center gap-2 text-[calc(12px*var(--font-scale))] font-medium text-[var(--text-primary)]"
            >
              <input
                id={alwaysCheckboxId}
                type="checkbox"
                checked={alwaysChecked}
                onChange={(event) => setAlwaysChecked(event.target.checked)}
                onKeyDown={(event) => {
                  if (event.key === ' ') event.stopPropagation();
                }}
                className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--accent-fill)]"
              />
              <span className="min-w-0 truncate">Always sort mail from {alwaysForSender} here</span>
            </label>
          ) : null}
          <p data-move-to-section-hint className="text-[calc(11.5px*var(--font-scale))] leading-snug text-[var(--text-tertiary)]">
            {senderSectionPopoverHint(alwaysForSender)}
          </p>
        </div>
      </div>
    </div>
  );
}
