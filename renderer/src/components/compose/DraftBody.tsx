import { useState, type RefObject } from 'react';
import { FileText, Image, MoreHorizontal, X } from 'lucide-react';
import type { Draft } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { canUseComposeAI, sameDraft } from './composeAI';
import { DraftPlaceholderWarning } from './DraftPlaceholderWarning';
import { RichTextEditor, type RichTextEditorHandle } from './RichTextEditor';

export interface DraftEditorProps {
  draft: Draft;
  editorRef: RefObject<RichTextEditorHandle | null>;
}

export function editorIdentity(draft: Draft, seed: number) {
  return JSON.stringify([draft.id, draft.accountId, draft.threadId, draft.replyMessageId, seed]);
}

interface DraftBodyProps extends DraftEditorProps {
  inline?: boolean;
  onImageFile?: (file: File) => Promise<string | null>;
}

export function DraftBody({ draft, editorRef, inline, onImageFile }: DraftBodyProps) {
  const store = useAppStore();
  const { settings, getActiveDraft } = store;
  const live = getActiveDraft();
  const current = sameDraft(draft, live) ? live : draft;
  const [quoted, setQuoted] = useState(false);
  const [body, setBody] = useState(() => ({ plain: current.bodyPlain, html: current.bodyHtml }));
  const hasQuote = inline && body.html?.includes('data-dumka-quoted-reply="true"');
  const access = { draft, settings, getActiveDraft };
  const aiEnabled = canUseComposeAI(access) && store.aiProvider !== 'disabled';

  return (
    <div className="compose-body" data-reply-editor={inline || undefined}>
      <RichTextEditor
        ref={editorRef}
        draftId={editorIdentity(draft, store.draftBodySeed)}
        bodyPlain={current.bodyPlain}
        bodyHtml={current.bodyHtml}
        placeholder={inline ? 'Write your reply' : aiEnabled
          ? 'Write your email. Use the toolbar, paste an image, or ask AI to draft.'
          : 'Write your email. Use the toolbar or paste an image.'}
        spellCheck={settings.compose.spellCheck}
        fontSize={settings.compose.defaultFontSize}
        smartCompose={{
          enabled: aiEnabled && settings.compose.smartCompose,
          access,
          subject: current.subject,
          toRecipientName: current.to[0]?.name || current.to[0]?.email || '',
          provider: store.aiProvider,
          interactiveModel: settings.ai.globalDefaultModel,
          automationModel: settings.ai.automationModel,
        }}
        snippets={{
          settings: settings.snippets,
          compose: settings.compose,
          profile: settings.profile,
          accountId: draft.accountId,
        }}
        collapseQuotedText={hasQuote && !quoted}
        onChange={(plain, html) => {
          if (!sameDraft(draft, getActiveDraft())) return;
          setBody({ plain, html });
          store.updateDraftBody(plain, html);
        }}
        onImageFile={onImageFile}
        onDropFiles={store.addDroppedFilesToDraft}
      />
      <DraftPlaceholderWarning bodyPlain={body.plain} bodyHtml={body.html} />
      {hasQuote && (
        <div className="compose-quote">
          <button type="button" className="compose-tool" aria-expanded={quoted}
            title={quoted ? 'Hide quoted text' : 'Show quoted text'}
            aria-label={quoted ? 'Hide quoted text' : 'Show quoted text'}
            onClick={() => setQuoted(value => !value)}>
            <MoreHorizontal size={16} />
          </button>
        </div>
      )}
      {draft.attachments.length > 0 && (
        <div className="compose-attachments">
          {draft.attachments.map(file => (
            <div key={file.id} title={file.filename}>
              {file.isInline ? <Image size={15} /> : <FileText size={15} />}
              <span className="truncate">{file.isInline ? 'Inline: ' : ''}{file.filename}</span>
              <button type="button" title={`Remove ${file.filename}`} aria-label={`Remove ${file.filename}`}
                onClick={() => store.removeAttachmentFromDraft(file.id)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
