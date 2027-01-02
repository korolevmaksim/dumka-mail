import { useEffect, useState, type ReactNode } from 'react';
import type { Draft, EmailAddressSuggestion, Recipient } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { sameDraft } from './composeAI';
import { RecipientField } from './RecipientField';

type Field = 'to' | 'cc' | 'bcc';

/** To, Cc and Bcc of the open draft. Suggestions load once a field is used. */
export function RecipientFields({ draft, autoFocus = false, eager = true, lead, trail }: {
  draft: Draft; autoFocus?: boolean; eager?: boolean; lead?: ReactNode; trail?: ReactNode;
}) {
  const store = useAppStore();
  const [showCc, setShowCc] = useState(draft.cc.length > 0);
  const [showBcc, setShowBcc] = useState(draft.bcc.length > 0);
  const [wanted, setWanted] = useState(eager);
  const [addresses, setAddresses] = useState<{ accountId: string; items: EmailAddressSuggestion[] } | null>(null);
  const { accountId } = draft;

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    window.electronAPI.listEmailSuggestions(accountId).then(items => {
      if (!cancelled) setAddresses({ accountId, items });
    }).catch(error => {
      if (!cancelled) {
        console.error('Failed to load email suggestions:', error);
        setAddresses(null);
      }
    });
    return () => { cancelled = true; };
  }, [accountId, wanted]);

  const shared = {
    suggestions: addresses?.accountId === accountId ? addresses.items : [],
    excludedEmails: [accountId],
  };
  const change = (field: Field) => (recipients: Recipient[]) => {
    if (sameDraft(draft, store.getActiveDraft())) store.updateDraft({ [field]: recipients });
  };
  const cc = showCc || draft.cc.length > 0;
  const bcc = showBcc || draft.bcc.length > 0;

  return (
    <div className="compose-recipients" onFocus={() => setWanted(true)}>
      <div className="compose-to" data-envelope>
        {lead}
        <RecipientField label="To" hideLabel={Boolean(lead)} recipients={draft.to} placeholder="Add people" autoFocus={autoFocus}
          {...shared} onChange={change('to')} />
        <div className="compose-copies">
          {!cc && <button type="button" className="ui-link" title="Add Cc recipients" aria-label="Add Cc" onClick={() => setShowCc(true)}>Cc</button>}
          {!bcc && <button type="button" className="ui-link" title="Add Bcc recipients" aria-label="Add Bcc" onClick={() => setShowBcc(true)}>Bcc</button>}
          {trail}
        </div>
      </div>
      {cc && <RecipientField label="Cc" recipients={draft.cc} autoFocus={!draft.cc.length} placeholder="Add people" {...shared} onChange={change('cc')} />}
      {bcc && <RecipientField label="Bcc" recipients={draft.bcc} autoFocus={!draft.bcc.length} placeholder="Add people" {...shared} onChange={change('bcc')} />}
    </div>
  );
}
