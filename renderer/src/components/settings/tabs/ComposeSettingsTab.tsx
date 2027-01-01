import { useEffect, useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { RefreshCw } from 'lucide-react';
import { SETTINGS_BUTTON_CLASS, SETTINGS_INPUT_CLASS, SETTINGS_SELECT_CLASS } from '../SettingsControls';
import { SettingRow, SettingToggleRow, SettingsCard, SettingsPage } from './SettingsPageParts';
import { emitToast } from '../../../lib/toastBus';
import { sanitizeGmailSignatureHtml } from '../../../../../shared/textNormalizer';
import type { ComposeSignatureSettings } from '../../../../../shared/types';
import { LATE_SCHEDULED_SEND_GRACE_MS } from '../../../../../shared/scheduledSend';

export function ComposeTab() {
  const store = useAppStore();
  const [signatureSyncing, setSignatureSyncing] = useState(false);
  const [selectedSignatureEmail, setSelectedSignatureEmail] = useState('');
  const accountOptions = store.accounts;
  const preferredSignatureAccount = store.activeAccount && store.activeAccount.id !== 'unified'
    ? store.activeAccount
    : store.accounts[0] || null;

  useEffect(() => {
    setSelectedSignatureEmail(current => {
      if (current && accountOptions.some(acc => acc.email === current)) return current;
      return preferredSignatureAccount?.email || '';
    });
  }, [accountOptions, preferredSignatureAccount?.email]);

  const normalizedSignatureEmail = selectedSignatureEmail.trim().toLowerCase();
  const selectedSignatureAccount = accountOptions.find(acc => acc.email.toLowerCase() === normalizedSignatureEmail) || null;
  const selectedAccountSignature = normalizedSignatureEmail
    ? store.settings.compose.signaturesByAccount?.[normalizedSignatureEmail]
    : undefined;
  const signaturePlain = selectedAccountSignature?.signaturePlain ?? store.settings.compose.defaultSignature;
  const signatureHtml = selectedAccountSignature?.signatureHtml ?? store.settings.compose.defaultSignatureHtml;
  const hasHtmlSignature = Boolean(signatureHtml.trim());

  const updateSelectedSignature = (updater: (entry: ComposeSignatureSettings) => ComposeSignatureSettings) => {
    if (!normalizedSignatureEmail) return;

    store.updateSettings(s => {
      const existing = s.compose.signaturesByAccount?.[normalizedSignatureEmail] || {
        signaturePlain: s.compose.defaultSignature || '',
        signatureHtml: s.compose.defaultSignatureHtml || '',
        signatureFormat: s.compose.signatureFormat || (s.compose.defaultSignatureHtml.trim() ? 'html' : 'plain'),
      };

      s.compose.signaturesByAccount = {
        ...(s.compose.signaturesByAccount || {}),
        [normalizedSignatureEmail]: updater(existing),
      };
    });
  };

  const handleSyncGmailSignature = async () => {
    if (!selectedSignatureAccount) {
      emitToast({ type: 'warning', message: 'Connect a Gmail account before syncing the signature.' });
      return;
    }

    setSignatureSyncing(true);
    try {
      const result = await store.syncGmailSignature(selectedSignatureAccount.email);
      if (result.found) {
        emitToast({ type: 'success', message: `Gmail signature synced for ${selectedSignatureAccount.email}.` });
      } else {
        emitToast({ type: 'info', message: `No Gmail signature found for ${selectedSignatureAccount.email}.` });
      }
    } catch (err) {
      console.error('Gmail signature sync failed:', err);
      emitToast({ type: 'error', message: 'Failed to sync Gmail signature.' });
    } finally {
      setSignatureSyncing(false);
    }
  };

  const composeToggles = [
    { key: 'autoSaveDrafts', title: 'Save drafts as you type', desc: 'Drafts are kept on this Mac while you write' },
    { key: 'spellCheck', title: 'Enable Spell Check', desc: 'Perform system native spelling diagnostics' },
    { key: 'smartCompose', title: 'Enable Smart Compose', desc: 'Query AI autocomplete suggestions inline' },
    { key: 'alwaysReplyAll', title: 'Default to Reply All', desc: 'Preserves CC recipients in thread reply views' },
  ] as const;

  return (
    <SettingsPage
      pageKey="compose"
      title="Compose Preferences"
      description="Customize font styles, default signature, drafts, and undo delays."
    >
      <SettingsCard>
        <SettingRow
          rowKey="gmailSignature"
          title="Gmail Signature"
          description={selectedSignatureAccount
            ? (hasHtmlSignature ? `HTML signature for ${selectedSignatureAccount.email}` : `No imported signature for ${selectedSignatureAccount.email}`)
            : 'Connect a Gmail account first'}
          control={() => (
            <>
              <select
                aria-label="Account for signature"
                value={selectedSignatureEmail}
                onChange={(e) => setSelectedSignatureEmail(e.target.value)}
                disabled={accountOptions.length === 0 || signatureSyncing}
                className={`${SETTINGS_SELECT_CLASS} max-w-[220px]`}
              >
                {accountOptions.length === 0 ? (
                  <option value="">No accounts</option>
                ) : accountOptions.map(acc => (
                  <option key={acc.email} value={acc.email}>{acc.email}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleSyncGmailSignature}
                disabled={signatureSyncing || !selectedSignatureAccount}
                className={SETTINGS_BUTTON_CLASS}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${signatureSyncing ? 'animate-spin' : ''}`} />
                {signatureSyncing ? 'Syncing' : 'Sync from Gmail'}
              </button>
            </>
          )}
        >
          {hasHtmlSignature && (
            <div className="flex flex-col gap-2">
              <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] font-semibold">HTML Preview:</span>
              <div className="bg-[var(--panel-bg)] border border-[var(--border)] rounded-[var(--control-radius)] px-3 py-2 text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] min-h-[52px] overflow-auto">
                <div dangerouslySetInnerHTML={{ __html: sanitizeGmailSignatureHtml(signatureHtml) }} />
              </div>
              <textarea
                aria-label="HTML signature source"
                className={`${SETTINGS_INPUT_CLASS} h-auto min-h-[84px] font-mono leading-normal resize-y py-2`}
                value={signatureHtml}
                onChange={(e) => {
                  const val = e.target.value;
                  updateSelectedSignature(entry => ({
                    ...entry,
                    signatureHtml: val,
                    signatureFormat: val.trim() ? 'html' : 'plain',
                  }));
                }}
                disabled={!selectedSignatureAccount}
                placeholder="<div>Best regards,<br>Alex</div>"
              />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] font-semibold">
              {hasHtmlSignature ? 'Plain-text Fallback:' : 'Default Email Signature:'}
            </span>
            <textarea
              aria-label="Plain-text signature"
              className={`${SETTINGS_INPUT_CLASS} h-auto min-h-[60px] font-mono leading-normal resize-y py-2`}
              value={signaturePlain}
              onChange={(e) => {
                const val = e.target.value;
                updateSelectedSignature(entry => ({
                  ...entry,
                  signaturePlain: val,
                  signatureFormat: entry.signatureHtml.trim() ? 'html' : 'plain',
                }));
              }}
              disabled={!selectedSignatureAccount}
              placeholder="e.g. Best regards, Alex"
            />
          </div>
        </SettingRow>

        <SettingRow
          rowKey="defaultFontSize"
          title="Composer Font Size"
          description="Default reading/writing size"
          labelForControl
          control={({ controlId, descriptionId }) => (
            <select
              id={controlId}
              aria-describedby={descriptionId}
              value={store.settings.compose.defaultFontSize}
              onChange={(e) => {
                const val = e.target.value;
                if (val !== 'compact' && val !== 'normal' && val !== 'large') return;
                store.updateSettings(s => { s.compose.defaultFontSize = val; });
              }}
              className={SETTINGS_SELECT_CLASS}
            >
              <option value="compact">Compact (13px)</option>
              <option value="normal">Normal (15px)</option>
              <option value="large">Large (17px)</option>
            </select>
          )}
        />

        <SettingRow
          rowKey="sendUndoDelay"
          title="Send Undo Window (Seconds)"
          description="Grace delay duration to cancel send action"
          labelForControl
          control={({ controlId, descriptionId }) => (
            <input
              id={controlId}
              aria-describedby={descriptionId}
              type="number"
              min="0"
              max="30"
              className={`${SETTINGS_INPUT_CLASS} w-20`}
              value={store.settings.compose.sendUndoDelay}
              onChange={(e) => {
                const val = Math.max(0, Math.min(30, parseInt(e.target.value) || 0));
                store.updateSettings(s => { s.compose.sendUndoDelay = val; });
              }}
            />
          )}
        />

        <div data-setting="holdLateScheduledSends">
          <SettingToggleRow
            rowKey="holdLateScheduledSends"
            title="Hold a scheduled message that is late"
            description={store.settings.compose.holdLateScheduledSends !== false
              ? `On: a message more than ${Math.round(LATE_SCHEDULED_SEND_GRACE_MS / 60000)} minutes past its time (the app was closed or the Mac asleep) returns to Drafts and you decide`
              : 'Off: a scheduled message is sent as soon as the app can, however late'}
            checked={store.settings.compose.holdLateScheduledSends !== false}
            onChange={(val) => store.updateSettings(s => { s.compose.holdLateScheduledSends = val; })}
          />
        </div>

        <SettingRow
          rowKey="afterSend"
          title="After sending a reply"
          description="What ⌘↩ does with the conversation. ⌘⇧↩ does the opposite."
          labelForControl
          control={({ controlId, descriptionId }) => (
            <select
              id={controlId}
              aria-describedby={descriptionId}
              className={SETTINGS_SELECT_CLASS}
              value={store.settings.compose.afterSend}
              onChange={(e) => {
                const value = e.target.value === 'keep' ? 'keep' : 'archive';
                store.updateSettings(s => { s.compose.afterSend = value; });
              }}
            >
              <option value="archive">Send and archive</option>
              <option value="keep">Send and keep in inbox</option>
            </select>
          )}
        />

        {composeToggles.map(item => (
          <SettingToggleRow
            key={item.key}
            rowKey={item.key}
            title={item.title}
            description={item.desc}
            checked={Boolean(store.settings.compose[item.key])}
            onChange={(val) => store.updateSettings(s => { s.compose[item.key] = val; })}
          />
        ))}
      </SettingsCard>
    </SettingsPage>
  );
}
