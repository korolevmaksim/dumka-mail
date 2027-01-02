import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, Sparkles } from 'lucide-react';
import { decideByRules } from '../../../../shared/decision';
import { INBOX_GROUPS, INBOX_GROUP_HINTS, INBOX_GROUP_LABELS, decisionForGroup, placeInInbox, type InboxPlacement } from '../../../../shared/inboxGroups';
import { threadEntryKey } from '../../../../shared/inboxSections';
import { senderSectionPopoverHint } from '../../../../shared/senderSections';
import type { Decision, MailThread, ThreadDecision } from '../../../../shared/types';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { ownKeyUntilRelease } from '../../lib/heldKeys';
import { placementExplanation, standingNote } from '../../lib/inboxView';
import { MenuLabel, MenuSeparator, placePopover, type PopoverPlacement } from '../ui';
import { INBOX_GROUP_ICONS } from './mailboxIcons';
import './mailbox.css';

interface MoveToSectionPopoverProps {
  thread: MailThread;
  hasModel: boolean;
  currentSection: Decision | null;
  decision?: ThreadDecision | null;
  /**
   * The sender's name when the choice can be made standing for the sender
   * (`⇧` + a group); null when it cannot (the account's own message, an
   * invitation, a security notice).
   */
  alwaysForSender?: string | null;
  onChoose: (decision: Decision, options: { always: boolean }) => void;
  onClose: () => void;
}

/** The option a digit key stands for, read from the physical key so `⇧1` is still 1. */
export function sectionDigitIndex(event: Pick<KeyboardEvent, 'key' | 'code'>): number | null {
  const fromCode = /^(?:Digit|Numpad)([1-9])$/.exec(event.code || '');
  if (fromCode) return Number(fromCode[1]) - 1;
  return /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : null;
}

function resolve(thread: MailThread, decision: ThreadDecision | null | undefined, current: Decision | null): { decision: ThreadDecision; placement: InboxPlacement | null } {
  const rule = decideByRules(thread, { accountEmail: thread.accountId });
  const known: ThreadDecision = decision || (current && current !== rule.decision ? { ...rule, decision: current, reason: '' } : rule);
  return { decision: known, placement: decision || current ? placeInInbox(thread, known) : null };
}

/** Under the open conversation's group mark, else beside its row, else near the top of the reading area. */
function anchorRect(key: string) {
  const row = Array.from(document.querySelectorAll<HTMLElement>('[data-thread-key]')).find(element => element.dataset.threadKey === key);
  const rect = row?.getBoundingClientRect();
  if (row ? row.getAttribute('aria-current') === 'true' : !document.querySelector('[data-thread-key][aria-current="true"]')) {
    const mark = document.querySelector('.shell-reading [data-reader-decision]')?.getBoundingClientRect();
    if (mark && mark.height > 0 && mark.top > 0 && mark.bottom < window.innerHeight) return mark;
  }
  if (rect && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
    return { left: rect.left + 48, right: rect.right, top: rect.top, bottom: rect.bottom - 12 };
  }
  const area = document.querySelector('.shell-reading')?.getBoundingClientRect();
  const left = area && area.width > 0 ? area.left + 40 : window.innerWidth / 2 - 155;
  return { left, right: left, top: 120, bottom: 120 };
}

/**
 * `V`: why the conversation is in its group, and a move to another one
 * (number keys or arrows, `Esc` closes). With `⇧` (or the checkbox) the choice
 * also becomes standing for the sender; one-off moves never silently do that.
 */
export function MoveToSectionPopover({ thread, currentSection, decision, alwaysForSender = null, onChoose, onClose }: MoveToSectionPopoverProps) {
  const resolved = resolve(thread, decision, currentSection);
  const current = resolved.placement?.group ?? null;
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, INBOX_GROUPS.findIndex(group => group !== current)));
  const [alwaysChecked, setAlwaysChecked] = useState(false);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [place, setPlace] = useState<PopoverPlacement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const titleId = useId();
  const close = useCallback(() => onClose(), [onClose]);
  useDialogFocus(dialogRef, listRef, close);
  const key = threadEntryKey(thread);

  useLayoutEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    setPlace(placePopover(anchorRect(key), { width: element.offsetWidth, height: element.offsetHeight + 36 },
      { width: window.innerWidth, height: window.innerHeight }));
  }, [key]);

  const choose = (index: number, shiftPressed = false) => {
    const group = INBOX_GROUPS[index];
    if (!group) return;
    const standing = (shiftPressed || alwaysChecked) && Boolean(alwaysForSender);
    // The current group is still a choice when it is made standing for the sender.
    if (group !== current || standing) onChoose(decisionForGroup(group, resolved.decision), { always: standing });
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keep mail shortcuts from acting on the list behind the popover.
    event.stopPropagation();
    setShiftHeld(event.shiftKey);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex(index => (index + delta + INBOX_GROUPS.length) % INBOX_GROUPS.length);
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
    if (digit !== null && digit < INBOX_GROUPS.length) {
      event.preventDefault();
      ownKeyUntilRelease(event.code);
      choose(digit, event.shiftKey);
    }
  };

  const why = resolved.placement ? placementExplanation(resolved.decision, resolved.placement) : null;
  const standing = Boolean(alwaysForSender) && (alwaysChecked || shiftHeld);
  const note = standing && alwaysForSender ? standingNote(INBOX_GROUPS[activeIndex], alwaysForSender) : null;

  const surface = (
    <div className="ui-scrim ml-move-scrim" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} data-move-to-section
        className="ui-pop ml-move" style={{ left: place?.left ?? 0, top: place?.top ?? 0 }}
        onKeyDown={handleKeyDown} onKeyUp={event => setShiftHeld(event.shiftKey)}>
        <h2 id={titleId} className="sr-only">Move to group: {thread.subject.trim() || '(no subject)'}</h2>
        {why && current && (
          <>
            <div className="ml-why" data-decision-source={resolved.decision.source}>
              <strong>{resolved.decision.source === 'model' && <Sparkles aria-hidden="true" />}{why.title}</strong>
              <p>{why.body}</p>
            </div>
            <MenuSeparator />
          </>
        )}
        <MenuLabel>Move to</MenuLabel>
        <ul ref={listRef} role="listbox" tabIndex={0} aria-label="Groups" aria-activedescendant={`${titleId}-${activeIndex}`}>
          {INBOX_GROUPS.map((group, index) => {
            const Icon = INBOX_GROUP_ICONS[group];
            const isCurrent = group === current;
            return (
              <li key={group} id={`${titleId}-${index}`} role="option" className="ui-menu-item" title={INBOX_GROUP_HINTS[group]}
                aria-selected={index === activeIndex} aria-current={isCurrent ? 'true' : undefined}
                data-active={index === activeIndex || undefined} data-section-option={group}
                onMouseEnter={() => setActiveIndex(index)} onClick={event => choose(index, event.shiftKey)}>
                <Icon aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{INBOX_GROUP_LABELS[group]}</span>
                {isCurrent && <><Check aria-hidden="true" /><span className="sr-only">current group</span></>}
                <kbd aria-hidden="true">{index + 1}</kbd>
              </li>
            );
          })}
        </ul>
        <MenuSeparator />
        {alwaysForSender && (
          <label className="ml-menu-check">
            <input type="checkbox" checked={standing} onChange={event => setAlwaysChecked(event.target.checked)} />
            <span className="min-w-0 truncate">Always for {alwaysForSender}</span>
          </label>
        )}
        <p data-move-to-section-hint className="ml-menu-note">
          {note || (standing ? `New mail from ${alwaysForSender} will be sorted this way too.` : senderSectionPopoverHint(alwaysForSender))}
        </p>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? surface : createPortal(surface, document.body);
}
