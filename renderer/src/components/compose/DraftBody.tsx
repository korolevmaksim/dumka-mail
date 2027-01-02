import { useState, type ReactNode, type RefObject } from 'react';
import { Ellipsis, Image, Paperclip, X } from 'lucide-react';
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
  /** Shown beside the quoted-text toggle. */
  aside?: ReactNode;
}

export function DraftBody({ draft, editorRef, inline, onImageFile, aside }: DraftBodyProps) {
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
        placeholder={inline ? 'Write your reply…' : aiEnabled ? 'Write something, or ask AI to draft…' : 'Write something…'}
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
      {(hasQuote || aside) && (
        <div className="compose-quote">
          {hasQuote && (
            <button type="button" className="compose-quote-toggle" aria-expanded={quoted}
              title={quoted ? 'Hide quoted text' : 'Show quoted text'}
              aria-label={quoted ? 'Hide quoted text' : 'Show quoted text'}
              onClick={() => setQuoted(value => !value)}>
              <Ellipsis aria-hidden="true" />
            </button>
          )}
          {aside}
        </div>
      )}
      {draft.attachments.length > 0 && (
        <div className="compose-attachments">
          {draft.attachments.map(file => (
            <span key={file.id} className="compose-pill" data-file="" title={file.filename}>
              {file.isInline ? <Image aria-hidden="true" /> : <Paperclip aria-hidden="true" />}
              <span className="truncate">{file.isInline ? 'Inline: ' : ''}{file.filename}</span>
              <button type="button" title={`Remove ${file.filename}`} aria-label={`Remove ${file.filename}`}
                onClick={() => store.removeAttachmentFromDraft(file.id)}>
                <X aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
