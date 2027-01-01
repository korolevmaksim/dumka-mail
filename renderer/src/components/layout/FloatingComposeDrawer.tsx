import { useEffect, createRef, useMemo, useState } from 'react';
import { Maximize2, Minimize2, Send, X } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import {
  buildInitialDraftBodyWithSignature,
  htmlFragmentToPlainText,
  renderComposeSignaturePlain,
  replaceComposeSignatureForAccount,
} from '../../../../shared/draftHtml';
import type { AttachmentMetadata, Draft, EmailAddressSuggestion } from '../../../../shared/types';
import { fileToBase64, inlineImageHtml } from '../../lib/composeHtmlHelpers';
import { RecipientField } from '../compose/RecipientField';
import { ComposeAIPanel } from '../compose/ComposeAIPanel';
import { ComposeToolbar } from '../compose/ComposeToolbar';
import { DraftBody, editorIdentity } from '../compose/DraftBody';
import { canUseComposeAI, sameDraft } from '../compose/composeAI';
import type { RichTextEditorHandle } from '../compose/RichTextEditor';

export function FloatingComposeDrawer() {
  const { activeDraft, composeLayout } = useAppStore();
  if (!activeDraft || composeLayout !== 'floating') return null;
  return <ComposeWindow key={activeDraft.id} activeDraft={activeDraft} />;
}

function ComposeWindow({ activeDraft }: { activeDraft: Draft }) {
  const store = useAppStore();
  const [expanded, setExpanded] = useState(false);
  const [showCc, setShowCc] = useState(activeDraft.cc.length > 0);
  const [showBcc, setShowBcc] = useState(activeDraft.bcc.length > 0);
  const [aiOpen, setAiOpen] = useState(false);
  const [addresses, setAddresses] = useState<{ accountId: string; items: EmailAddressSuggestion[] } | null>(null);
  const current = store.getActiveDraft();
  const [subject, setSubject] = useState(sameDraft(activeDraft, current) ? current.subject : activeDraft.subject);
  const isReply = Boolean(activeDraft.threadId);
  const accountId = activeDraft.accountId;
  const identity = editorIdentity(activeDraft, store.draftBodySeed);
  const editorRef = useMemo(() => createRef<RichTextEditorHandle>(), [identity]);
  const canUseAI = store.aiProvider !== 'disabled' && canUseComposeAI({
    draft: activeDraft, settings: store.settings, getActiveDraft: store.getActiveDraft,
  });
  const title = isReply ? 'Reply' : 'New Message';

  useEffect(() => {
    if (!canUseAI) setAiOpen(false);
  }, [canUseAI]);

  useEffect(() => {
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
  }, [accountId]);

  const addInlineImageAttachment = (attachment: AttachmentMetadata) => {
    const inlineAttachment: AttachmentMetadata = {
      ...attachment,
      isInline: true,
      contentId: attachment.contentId || `${attachment.id}@dumka-mail`,
    };
    store.updateDraft({
      attachments: [...(store.getActiveDraft()?.attachments || []), inlineAttachment],
    });
    return inlineAttachment;
  };

  const insertInlineImageFromDialog = async () => {
    const attachment = await window.electronAPI.uploadAttachment();
    if (!attachment || !sameDraft(activeDraft, store.getActiveDraft()) || !editorRef.current) return;
    if (!attachment.mimeType.startsWith('image/')) {
      emitToast({ type: 'warning', message: 'Choose an image file for inline insertion.' });
      return;
    }
    const inlineAttachment = addInlineImageAttachment(attachment);
    editorRef.current?.insertHtml(inlineImageHtml(inlineAttachment));
  };

  const insertInlineImageFromFile = async (file: File): Promise<string | null> => {
    if (!file.type.startsWith('image/')) return null;
    const base64Data = await fileToBase64(file);
    if (!sameDraft(activeDraft, store.getActiveDraft()) || !editorRef.current) return null;
    const attachment = addInlineImageAttachment({
      id: crypto.randomUUID(),
      filename: file.name || 'inline-image',
      mimeType: file.type || 'image/png',
      sizeBytes: file.size,
      base64Data,
    });
    return inlineImageHtml(attachment);
  };

  const updateFromAccount = (accountId: string) => {
    const currentDraft = store.getActiveDraft();
    if (!sameDraft(activeDraft, currentDraft)) return;
    setAiOpen(false);
    let nextHtml: string | null;
    if (currentDraft.bodyHtml?.trim()) {
      nextHtml = replaceComposeSignatureForAccount(
        currentDraft.bodyHtml,
        store.settings.compose,
        store.settings.profile,
        accountId,
      );
    } else {
      const previousSignature = renderComposeSignaturePlain(
        store.settings.compose,
        store.settings.profile,
        currentDraft.accountId,
      ).trim();
      const bodyPlain = previousSignature && currentDraft.bodyPlain.trim() === previousSignature
        ? ''
        : currentDraft.bodyPlain;
      nextHtml = buildInitialDraftBodyWithSignature(
        bodyPlain,
        store.settings.compose,
        store.settings.profile,
        accountId,
      ).bodyHtml;
    }

    store.updateDraft({
      accountId,
      bodyPlain: nextHtml ? htmlFragmentToPlainText(nextHtml) : currentDraft.bodyPlain,
      bodyHtml: nextHtml,
    });
  };

  const recipientProps = {
    suggestions: addresses?.accountId === accountId ? addresses.items : [],
    excludedEmails: [accountId],
  };
  const sendButton = (
    <button type="button" className="compose-primary" onClick={() => void store.sendDraftWithUndo()}
      aria-keyshortcuts="Meta+Enter"
      title={`Send (⌘↩). You can undo for ${Math.max(0, Math.round(store.settings.compose.sendUndoDelay ?? 10))} s.`}>
      <Send aria-hidden="true" size={15} /> Send
      <span aria-hidden="true"><kbd>⌘</kbd><kbd>↩</kbd></span>
    </button>
  );

  return (
    <div role="dialog" aria-label={title} className="dm-compose dm-overlay compose-window print-hidden"
      data-expanded={expanded}>
      <div className="compose-heading">
        <strong>{title}</strong>
        <span className="truncate" title={accountId}>{accountId}</span>
        {store.draftSaveStatusLabel && (
          <span className="compose-saved" data-error={store.draftSaveStatus === 'error'} role="status">
            {store.draftSaveStatusLabel}
          </span>
        )}
        <div className="ml-auto flex shrink-0 gap-1">
          <button type="button" onClick={() => setExpanded(value => !value)}
            aria-label={expanded ? 'Exit expanded compose' : 'Expand compose'}
            title={expanded ? 'Exit expanded compose' : 'Expand compose'}>
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" onClick={() => store.setActiveDraft(null)}
            aria-label="Close composer" title="Close composer">
            <X size={17} />
          </button>
        </div>
      </div>
      <div className="compose-fields">
        {store.accounts.length > 1 && !isReply && (
          <label className="compose-field">
            <span className="compose-field-label">From</span>
            <select aria-label="From" value={accountId} title={accountId}
              onChange={event => updateFromAccount(event.target.value)}>
              {store.accounts.map(account => (
                <option key={account.email} value={account.email}>{account.displayName || account.email}</option>
              ))}
            </select>
          </label>
        )}
        <div className="compose-to">
          <RecipientField label="To" recipients={activeDraft.to} placeholder="Add recipients" autoFocus
            {...recipientProps} onChange={to => store.updateDraft({ to })} />
          {(!showCc || !showBcc) && (
            <div className="compose-copies">
              {!showCc && <button type="button" title="Add carbon copy recipients" onClick={() => setShowCc(true)}>Cc</button>}
              {!showBcc && <button type="button" title="Add blind carbon copy recipients" onClick={() => setShowBcc(true)}>Bcc</button>}
            </div>
          )}
        </div>
        {showCc && <RecipientField label="Cc" recipients={activeDraft.cc} autoFocus={!activeDraft.cc.length} placeholder="Add carbon copy recipients"
          {...recipientProps} onChange={cc => store.updateDraft({ cc })} />}
        {showBcc && <RecipientField label="Bcc" recipients={activeDraft.bcc} autoFocus={!activeDraft.bcc.length} placeholder="Add blind carbon copy recipients"
          {...recipientProps} onChange={bcc => store.updateDraft({ bcc })} />}
        <label className="compose-field">
          <span className="compose-field-label">Subject</span>
          <input type="text" value={subject} placeholder="Subject" onChange={event => {
            setSubject(event.target.value);
            store.updateDraft({ subject: event.target.value });
          }} />
        </label>
      </div>
      <DraftBody key={identity} draft={activeDraft} editorRef={editorRef} onImageFile={insertInlineImageFromFile} />
      {aiOpen && canUseAI && (
        <ComposeAIPanel key={`ai-${identity}`} draft={activeDraft} editorRef={editorRef} onClose={() => setAiOpen(false)} />
      )}
      <ComposeToolbar key={`tools-${identity}`} draft={activeDraft} editorRef={editorRef} sendButton={sendButton}
        insertImage={() => void insertInlineImageFromDialog()} aiOpen={aiOpen} toggleAI={() => setAiOpen(open => !open)} />
    </div>
  );
}
