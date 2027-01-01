// Sender-rule surfaces at the top of the sectioned inbox (SPEC §7): the quiet
// offer row, the "Handled for you" row with its expanded list (each archived
// conversation directly inspectable before recovery), and the consent dialog
// used by the context menu `Always archive from this sender…`.
import React, { useCallback, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, History, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { listTimestamp } from '../../../../shared/dateFormat';
import {
  SENDER_RULE_OFFER_DESCRIPTION,
  senderRuleAutonomyConsent,
  senderRuleOfferTitle,
} from '../../../../shared/senderRules';
import type { SenderRuleHandledItem } from '../../../../shared/types';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { SenderRuleConsent } from '../../stores/useSenderRules';
import { DecisionSourceBadge } from './SectionRows';
import './harborMailbox.css';

function stopKeys(event: React.KeyboardEvent) {
  // Buttons activate themselves; keep Enter / Space from reaching row handlers.
  if (event.metaKey || event.ctrlKey || event.altKey) return; // ⌘↩ still reaches the reply dock
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
}

export function SenderRuleOfferRow({
  offer,
  accountEmail,
  busy,
  onAccept,
  onDismiss,
}: {
  offer: SenderRuleConsent;
  accountEmail: string;
  busy: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const descId = useId();
  const DetailChevron = expanded ? ChevronDown : ChevronRight;
  return (
    <section
      data-rule-offer={offer.senderEmail}
      aria-labelledby={titleId}
      aria-describedby={expanded ? descId : undefined}
      className="dm-harbor-band flex shrink-0 flex-col gap-1.5 px-[var(--row-px)] py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--accent-solid)]" />
          <h3 id={titleId} title={senderRuleOfferTitle(offer.senderName)} className="min-w-0 truncate text-[calc(12.5px*var(--font-scale))] font-semibold text-[var(--text-primary)]">
            {senderRuleOfferTitle(offer.senderName)}
          </h3>
          <button
            type="button"
            data-rule-offer-details
            aria-expanded={expanded}
            aria-controls={descId}
            onClick={() => setExpanded(value => !value)}
            onKeyDown={stopKeys}
            className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-[var(--control-radius)] px-1.5 py-0.5 text-[calc(11.5px*var(--font-scale))] font-medium text-[var(--accent-solid)] hover:bg-[var(--accent-surface)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <span>{expanded ? 'Hide details' : 'Details'}</span>
            <DetailChevron aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-rule-offer-accept
            title={`New mail from ${offer.senderName} skips the inbox and appears under Handled for you.`}
            onClick={onAccept}
            onKeyDown={stopKeys}
            disabled={busy}
            className="dm-harbor-btn-primary dm-harbor-btn-compact"
          >
            Always archive
          </button>
          <button
            type="button"
            data-rule-offer-dismiss
            onClick={onDismiss}
            onKeyDown={stopKeys}
            disabled={busy}
            className="dm-harbor-btn-secondary dm-harbor-btn-compact"
          >
            Not now
          </button>
        </div>
      </div>
      {expanded ? (
        <div id={descId} data-rule-offer-explanation className="flex flex-col gap-0.5 pl-[22px] text-[calc(12px*var(--font-scale))] leading-snug text-[var(--text-secondary)]">
          <p>{SENDER_RULE_OFFER_DESCRIPTION}</p>
          {offer.needsAutonomy ? <p>{senderRuleAutonomyConsent(accountEmail)}</p> : null}
        </div>
      ) : offer.needsAutonomy ? (
        <p className="pl-[22px] text-[calc(11.5px*var(--font-scale))] text-[var(--text-tertiary)]">
          Also enables approved sender rules for {accountEmail}.
        </p>
      ) : null}
    </section>
  );
}

export function HandledForYouRow({
  items,
  expanded,
  isFocused,
  onToggle,
  onBringBack,
  onBringBackAll,
  onMarkReviewed,
  onInspect,
  inspectedThreadId = null,
}: {
  items: SenderRuleHandledItem[];
  expanded: boolean;
  isFocused: boolean;
  onToggle: (expand?: boolean) => void;
  onBringBack: (item: SenderRuleHandledItem) => void;
  onBringBackAll: () => void;
  onMarkReviewed: () => void;
  /** Open the archived conversation in the reader so the user can inspect it before recovery. */
  onInspect?: (item: SenderRuleHandledItem) => void;
  /** Thread id currently opened in the reader, highlighted inside the expanded list. */
  inspectedThreadId?: string | null;
}) {
  const listId = useId();
  const count = items.length;
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <div role="list" aria-label="Handled for you" className="flex shrink-0 flex-col border-b border-[var(--border)]">
      <div
        role="listitem"
        data-handled-row
        data-focused={isFocused ? 'true' : undefined}
        tabIndex={0}
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-label={`Handled for you, ${count} ${count === 1 ? 'conversation' : 'conversations'} archived by your sender rules. Press Enter to ${expanded ? 'close' : 'review'}.`}
        onClick={() => onToggle()}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            onToggle();
          }
        }}
        className={`dm-harbor-band relative flex shrink-0 cursor-pointer items-center gap-2 border-b-0 px-[var(--row-px)] py-2 outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)] ${
          isFocused ? '!bg-[var(--focus-row)]' : 'hover:bg-[var(--hover-row)]'
        }`}
      >
        {isFocused && <span aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-[2px] bg-[var(--accent-solid)]" />}
        <Chevron aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
        <History aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--accent-solid)]" />
        <span className="text-[calc(13px*var(--font-scale))] font-semibold text-[var(--text-primary)]">Handled for you</span>
        <span className="tabular-nums text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)]">{count}</span>
        <span className="min-w-0 flex-1 truncate text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">archived by your sender rules</span>
        <span aria-hidden="true" className="shrink-0 text-[calc(12px*var(--font-scale))] font-semibold text-[var(--accent-solid)]">{expanded ? 'Close' : 'Review'}</span>
      </div>
      {expanded ? (
        <div className="flex max-h-[45vh] flex-col overflow-y-auto border-t border-[var(--border)] bg-[var(--panel-bg)]">
          <ul id={listId} aria-label="Archived by sender rules" className="flex flex-col">
            {items.map(item => {
              const sender = item.senderName || item.senderEmail;
              const subject = item.subject || '(no subject)';
              const isInspected = Boolean(inspectedThreadId && inspectedThreadId === item.threadId);
              const ruleTooltip = `Rule · Archived automatically by your sender rule for ${sender}`;
              return (
                <li
                  key={item.actionId}
                  data-handled-item={item.threadId}
                  aria-current={isInspected ? 'true' : undefined}
                  className="dm-harbor-handled-item flex flex-col gap-1.5 px-[var(--row-px)] py-2"
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <DecisionSourceBadge source="rule" label="Rule" tooltip={ruleTooltip} compact />
                      <span title={item.senderEmail} className="truncate text-[calc(12.5px*var(--font-scale))] font-semibold text-[var(--text-primary)]">
                        {sender}
                      </span>
                    </div>
                    <time dateTime={item.handledAt} className="shrink-0 tabular-nums text-[calc(11.5px*var(--font-scale))] text-[var(--text-tertiary)]">
                      {listTimestamp(item.handledAt)}
                    </time>
                  </div>
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    {onInspect ? (
                      <button
                        type="button"
                        onClick={() => onInspect(item)}
                        onKeyDown={stopKeys}
                        title={`Inspect ${subject} before bringing it back`}
                        className="min-w-0 flex-1 cursor-pointer truncate rounded-[4px] text-left text-[calc(12.5px*var(--font-scale))] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                      >
                        {subject}
                      </button>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-[calc(12.5px*var(--font-scale))] text-[var(--text-secondary)]">
                        {subject}
                      </span>
                    )}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {onInspect ? (
                        <button
                          type="button"
                          data-handled-inspect={item.threadId}
                          onClick={() => onInspect(item)}
                          onKeyDown={stopKeys}
                          aria-label={`Open ${subject} from ${sender} to inspect`}
                          title="Open in reader to inspect before bringing back"
                          className={`dm-harbor-btn-secondary dm-harbor-btn-compact ${isInspected ? '!border-[var(--accent)] !bg-[var(--accent-surface)] !text-[var(--accent-solid)]' : ''}`}
                        >
                          <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>{isInspected ? 'Viewing' : 'Open'}</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        data-handled-bring-back={item.threadId}
                        onClick={() => onBringBack(item)}
                        onKeyDown={stopKeys}
                        aria-label={`Bring back ${subject} from ${sender}`}
                        title="Move back to Inbox"
                        className="dm-harbor-btn-secondary dm-harbor-btn-compact"
                      >
                        <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Bring back</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--rail-bg)_45%,var(--panel-bg))] px-[var(--row-px)] py-2">
            <button type="button" data-handled-bring-all onClick={onBringBackAll} onKeyDown={stopKeys} className="dm-harbor-btn-secondary dm-harbor-btn-compact">
              Bring all back
            </button>
            <button type="button" data-handled-reviewed onClick={onMarkReviewed} onKeyDown={stopKeys} className="dm-harbor-btn-secondary dm-harbor-btn-compact">
              Mark reviewed
            </button>
            <span className="min-w-0 flex-1 text-[calc(11.5px*var(--font-scale))] text-[var(--text-tertiary)]">
              Open any conversation to inspect it first. Bringing a sender back twice turns off its rule.
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Consent for `Always archive from this sender…` (context menu); same text as the offer row. */
export function SenderRuleConsentDialog({
  consent,
  onConfirm,
  onCancel,
}: {
  consent: SenderRuleConsent;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descId = useId();
  const cancel = useCallback(() => onCancel(), [onCancel]);
  useDialogFocus(dialogRef, confirmRef, cancel);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) cancel();
    }}>
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        data-rule-consent={consent.senderEmail}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onConfirm();
          }
        }}
        className="dm-overlay flex w-[min(450px,92vw)] flex-col overflow-hidden rounded-[var(--panel-radius)] border border-[var(--strong-border)] bg-[var(--panel-bg)] shadow-[var(--overlay-shadow)] select-none"
      >
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--accent-solid)]" />
            <h2 id={titleId} className="min-w-0 text-[calc(14px*var(--font-scale))] font-semibold text-[var(--text-primary)]">
              {senderRuleOfferTitle(consent.senderName)}
            </h2>
          </div>
          <button
            type="button"
            onClick={cancel}
            aria-label="Cancel"
            className="dm-harbor-icon-btn -mr-1 -mt-1 cursor-pointer"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </header>
        <div id={descId} className="flex flex-col gap-2 px-5 py-4 text-[calc(13px*var(--font-scale))] leading-relaxed text-[var(--text-secondary)]">
          <p className="font-medium text-[var(--text-primary)]">{consent.senderEmail}</p>
          <p>{SENDER_RULE_OFFER_DESCRIPTION}</p>
          {consent.needsAutonomy ? <p>{senderRuleAutonomyConsent(consent.accountId)}</p> : null}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3">
          <button
            type="button"
            onClick={cancel}
            className="dm-harbor-btn-secondary"
          >
            Not now
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            aria-keyshortcuts="Meta+Enter"
            className="dm-harbor-btn-primary"
          >
            Always archive
            <kbd className="rounded border border-current/35 px-1 font-mono text-[calc(10.5px*var(--font-scale))] font-normal opacity-85">⌘↩</kbd>
          </button>
        </div>
      </section>
    </div>
  );
}
