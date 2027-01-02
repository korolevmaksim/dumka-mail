import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import { normalizeAccountId } from '../../../../shared/accountSettings';
import { sanitizeGmailSignatureHtml } from '../../../../shared/textNormalizer';
import type { ComposeSignatureSettings } from '../../../../shared/types';
import { Button } from '../ui';
import { LinkButton, TextArea } from './SettingsControls';
import { Field } from './tabs/SettingsPageParts';

export function useSignature(email: string) {
  const store = useAppStore();
  const accountId = normalizeAccountId(email);
  const compose = store.settings.compose;
  const own = accountId ? compose.signaturesByAccount?.[accountId] : undefined;
  const update = (updater: (entry: ComposeSignatureSettings) => ComposeSignatureSettings) => {
    if (!accountId) return;
    void store.updateSettings(settings => {
      const existing = settings.compose.signaturesByAccount?.[accountId] || {
        signaturePlain: settings.compose.defaultSignature || '',
        signatureHtml: settings.compose.defaultSignatureHtml || '',
        signatureFormat: settings.compose.signatureFormat || (settings.compose.defaultSignatureHtml.trim() ? 'html' : 'plain'),
      };
      settings.compose.signaturesByAccount = { ...(settings.compose.signaturesByAccount || {}), [accountId]: updater(existing) };
    });
  };
  const reset = () => {
    void store.updateSettings(settings => {
      const next = { ...(settings.compose.signaturesByAccount || {}) };
      delete next[accountId];
      settings.compose.signaturesByAccount = next;
    });
  };
  return {
    own,
    plain: own?.signaturePlain ?? compose.defaultSignature,
    html: own?.signatureHtml ?? compose.defaultSignatureHtml,
    update,
    reset,
  };
}

/** The signature of one account: plain text, the formatted version from Gmail, and importing it. */
export function SignatureEditor({ email, id }: { email: string; id?: string }) {
  const store = useAppStore();
  const { plain, html, update } = useSignature(email);
  const [syncing, setSyncing] = useState(false);
  // Stays open while the source is being cleared by hand.
  const [editHtml, setEditHtml] = useState(false);
  const hasHtml = Boolean(html.trim());

  const sync = async () => {
    setSyncing(true);
    try {
      const result = await store.syncGmailSignature(email);
      emitToast(result.found
        ? { type: 'success', message: `Signature imported from Gmail for ${email}.` }
        : { type: 'info', message: `No Gmail signature found for ${email}.` });
    } catch (error) {
      console.error('Gmail signature sync failed:', error);
      emitToast({ type: 'error', message: 'Could not import the Gmail signature. Please try again.' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div id={id} className="st-form">
      {hasHtml && (
        <Field label="Preview" group>
          <div className="ui-inset st-preview"><div dangerouslySetInnerHTML={{ __html: sanitizeGmailSignatureHtml(html) }} /></div>
        </Field>
      )}
      {editHtml && (
        <Field label="HTML source">
          <TextArea className="st-mono" value={html} spellCheck={false} disabled={!email} placeholder="<div>Best regards,<br>Alex</div>"
            onChange={value => update(entry => ({ ...entry, signatureHtml: value, signatureFormat: value.trim() ? 'html' : 'plain' }))} />
        </Field>
      )}
      <Field label={hasHtml ? 'Plain-text version' : 'Signature text'} hint="You can use {full_name}, {role} and {company} from your profile.">
        <TextArea value={plain} placeholder="Best regards, Alex" disabled={!email}
          onChange={value => update(entry => ({ ...entry, signaturePlain: value, signatureFormat: entry.signatureHtml.trim() ? 'html' : 'plain' }))} />
      </Field>
      <div className="st-line">
        <Button size="sm" icon={RefreshCw} className={syncing ? 'st-spin' : undefined} disabled={syncing || !email} onClick={() => void sync()}>
          {syncing ? 'Importing…' : 'Import from Gmail'}
        </Button>
        {(hasHtml || editHtml) && <LinkButton aria-expanded={editHtml} onClick={() => setEditHtml(!editHtml)}>{editHtml ? 'Hide HTML' : 'Edit HTML'}</LinkButton>}
      </div>
    </div>
  );
}
