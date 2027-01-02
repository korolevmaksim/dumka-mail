import { useEffect, createRef, useMemo, useState } from 'react';
import { Clock, Maximize2, Minimize2, PanelBottom, Sparkles, X } from 'lucide-react';
import { formatDateTime } from '../../../../shared/dateFormat';
import { useAppStore } from '../../stores/AppStore';
import { emitToast } from '../../lib/toastBus';
import {
  buildInitialDraftBodyWithSignature,
  htmlFragmentToPlainText,
  renderComposeSignaturePlain,
  replaceComposeSignatureForAccount,
} from '../../../../shared/draftHtml';
import type { AttachmentMetadata, Draft } from '../../../../shared/types';
import { fileToBase64, inlineImageHtml } from '../../lib/composeHtmlHelpers';
import { RecipientFields } from '../compose/RecipientFields';
import { IconButton } from '../ui';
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
  const [aiOpen, setAiOpen] = useState(false);
  const current = store.getActiveDraft();
  const [subject, setSubject] = useState(sameDraft(activeDraft, current) ? current.subject : activeDraft.subject);
  const isReply = Boolean(activeDraft.threadId);
  const accountId = activeDraft.accountId;
  const identity = editorIdentity(activeDraft, store.draftBodySeed);
  const editorRef = useMemo(() => createRef<RichTextEditorHandle>(), [identity]);
  const canUseAI = store.aiProvider !== 'disabled' && canUseComposeAI({
    draft: activeDraft, settings: store.settings, getActiveDraft: store.getActiveDraft,
  });
  const title = isReply ? 'Reply' : /^fwd?:/i.test(activeDraft.subject) ? 'Forward' : 'New message';
  const canDock = isReply && store.openedThread !== null && store.openedThread?.id === activeDraft.threadId && store.openedThread?.accountId === accountId;

  useEffect(() => {
    if (!canUseAI) setAiOpen(false);
  }, [canUseAI]);

  // A reply or a prefilled message starts in the text.
  const [startInBody] = useState(() => activeDraft.to.length > 0);
  useEffect(() => {
    if (startInBody) editorRef.current?.focusAtStart();
    // Only when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const undo = Math.max(0, Math.round(store.settings.compose.sendUndoDelay ?? 10));
  const chooseAccount = store.accounts.length > 1 && !isReply;

  return (
    <div role="dialog" aria-label={title} className="dm-compose compose-window print-hidden" data-expanded={expanded}>
      <div className="compose-heading">
        <strong className="truncate">{subject.trim() || title}</strong>
        {!chooseAccount && <span className="ui-meta truncate" title={accountId}>{accountId}</span>}
        <div className="ml-auto flex shrink-0 gap-0.5">
          {canDock && <IconButton icon={PanelBottom} label="Dock in the conversation" onClick={() => store.setComposeLayout('inline')} />}
          <IconButton icon={expanded ? Minimize2 : Maximize2} onClick={() => setExpanded(value => !value)}
            label={expanded ? 'Shrink composer' : 'Expand composer'} />
          <IconButton icon={X} label="Close composer" title="Close composer (Esc)" onClick={() => void store.closeDraftKeepingIt()} />
        </div>
      </div>
      {activeDraft.sendAt && (
        <div className="compose-note" data-tone="info"><Clock aria-hidden="true" />Scheduled for {formatDateTime(activeDraft.sendAt)}</div>
      )}
      <div className="compose-fields">
        {chooseAccount && (
          <label className="compose-field">
            <span className="compose-field-label">From</span>
            <select aria-label="From" value={accountId} title={accountId} onChange={event => updateFromAccount(event.target.value)}>
              {store.accounts.map(account => (
                <option key={account.email} value={account.email}>
                  {account.displayName && account.displayName !== account.email ? `${account.displayName} <${account.email}>` : account.email}
                </option>
              ))}
            </select>
          </label>
        )}
        <RecipientFields draft={activeDraft} autoFocus={!startInBody} />
        <label className="compose-field">
          <span className="compose-field-label">Subject</span>
          <input type="text" className="compose-subject" value={subject} placeholder="Add a subject" onChange={event => {
            setSubject(event.target.value);
            store.updateDraft({ subject: event.target.value });
          }} />
        </label>
      </div>
      {aiOpen && canUseAI && (
        <ComposeAIPanel key={`ai-${identity}`} draft={activeDraft} editorRef={editorRef} onClose={() => setAiOpen(false)} />
      )}
      <DraftBody key={identity} draft={activeDraft} editorRef={editorRef} onImageFile={insertInlineImageFromFile}
        aside={canUseAI && !aiOpen && !isReply && (
          <button type="button" className="ui-chip" data-tone="ai" onClick={() => setAiOpen(true)}>
            <Sparkles aria-hidden="true" />Help me write
          </button>
        )} />
      <ComposeToolbar key={`tools-${identity}`} draft={activeDraft} editorRef={editorRef}
        send={{ label: 'Send', title: `Send (⌘↩)${undo > 0 ? `. You can undo for ${undo} s.` : ''}`, onSend: () => void store.sendDraftWithUndo() }}
        insertImage={() => void insertInlineImageFromDialog()} aiOpen={aiOpen} toggleAI={() => setAiOpen(open => !open)} />
    </div>
  );
}
