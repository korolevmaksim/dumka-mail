// Sender-rule surfaces of the inbox: the offer, the quiet row that leads to
// what rules archived, and the consent dialog behind the context menu.
import { useId, useRef, useState } from 'react';
import { History, WandSparkles } from 'lucide-react';
import { SENDER_RULE_OFFER_DESCRIPTION, senderRuleAutonomyConsent, senderRuleOfferTitle } from '../../../../shared/senderRules';
import type { SenderRuleConsent } from '../../stores/useSenderRules';
import { Button } from '../ui';
import { ConfirmDialog } from './ConfirmDialog';
import './mailbox.css';

export function SenderRuleOfferRow({ offer, accountEmail, busy, onAccept, onDismiss }: {
  offer: SenderRuleConsent;
  accountEmail: string;
  busy: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const descId = useId();
  return (
    <section data-rule-offer={offer.senderEmail} aria-labelledby={titleId} aria-describedby={expanded ? descId : undefined} className="ml-offer">
      <WandSparkles aria-hidden="true" />
      <div className="ml-grow">
        <h3 id={titleId}>{senderRuleOfferTitle(offer.senderName)}</h3>
        {expanded ? (
          <div id={descId} data-rule-offer-explanation>
            <p>{SENDER_RULE_OFFER_DESCRIPTION}</p>
            {offer.needsAutonomy && <p>{senderRuleAutonomyConsent(accountEmail)}</p>}
          </div>
        ) : (offer.confirmations > 1 || offer.needsAutonomy) && (
          <p>
            {offer.confirmations > 1 ? `You archived ${offer.confirmations} of its conversations. ` : ''}
            {offer.needsAutonomy ? `Also turns on sender rules for ${accountEmail}.` : ''}
          </p>
        )}
        <div className="ml-btns">
          <Button variant="primary" size="sm" data-rule-offer-accept disabled={busy} onClick={onAccept}
            title={`New mail from ${offer.senderName} skips the inbox.`}>Always archive</Button>
          <Button variant="ghost" size="sm" data-rule-offer-dismiss disabled={busy} onClick={onDismiss}>Not now</Button>
          <span className="ml-grow" />
          <button type="button" className="ui-link" data-rule-offer-details aria-expanded={expanded} aria-controls={descId}
            onClick={() => setExpanded(value => !value)}>{expanded ? 'Less' : 'Details'}</button>
        </div>
      </div>
    </section>
  );
}

export function HandledForYouRow({ count, isFocused, onOpen }: { count: number; isFocused: boolean; onOpen: () => void }) {
  return (
    <button type="button" data-handled-row data-focused={isFocused ? 'true' : undefined} className="ml-handled"
      title="Review in Activity" onClick={onOpen}>
      <History aria-hidden="true" />
      <span className="ml-grow truncate">{count} archived by your rules</span>
      <span>Review</span>
    </button>
  );
}

/** Consent for `Always archive from this sender…`; same text as the offer. */
export function SenderRuleConsentDialog({ consent, onConfirm, onCancel }: {
  consent: SenderRuleConsent;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  return (
    <ConfirmDialog title={senderRuleOfferTitle(consent.senderName)} onClose={onCancel} onConfirm={onConfirm} initialFocus={confirmRef}
      footer={<>
        <Button onClick={onCancel}>Not now</Button>
        <Button ref={confirmRef} variant="primary" onClick={onConfirm} aria-keyshortcuts="Meta+Enter" title="Always archive (⌘↩)">Always archive</Button>
      </>}>
      <div className="ml-dialog-text" data-rule-consent={consent.senderEmail}>
        <strong>{consent.senderEmail}</strong>
        <p>{SENDER_RULE_OFFER_DESCRIPTION}</p>
        {consent.needsAutonomy && <p>{senderRuleAutonomyConsent(consent.accountId)}</p>}
      </div>
    </ConfirmDialog>
  );
}
