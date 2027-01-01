import { useEffect, createRef, useMemo, type ReactNode } from 'react';
import { ExternalLink, Send } from 'lucide-react';
import { resolveAfterSend, sendButtonLabel, type SendIntent } from '../../../../shared/sendFlow';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { useAppStore } from '../../stores/AppStore';
import { DraftBody, editorIdentity } from '../compose/DraftBody';
import { ComposeToolbar } from '../compose/ComposeToolbar';
import type { RichTextEditorHandle } from '../compose/RichTextEditor';

export interface InlineReplyComposerProps {
  /** Routes Send through the reply dock (reminder, prepared-draft bookkeeping). */
  onSend?: (intent: SendIntent) => void;
  banner?: ReactNode;
  footerExtra?: ReactNode;
  /** Increment to focus the editor (R while the dock is open). */
  focusSignal?: number;
  /** A prepared draft can be shown without taking focus. */
  focusOnOpen?: boolean;
}

export function InlineReplyComposer({ onSend, banner, footerExtra, focusSignal = 0, focusOnOpen = true }: InlineReplyComposerProps = {}) {
  const store = useAppStore();
  const { activeDraft: draft, openedThread, composeLayout } = store;
  const active = draft && openedThread && draft.threadId === openedThread.id
    && draft.accountId === openedThread.accountId && composeLayout === 'inline';
  const identity = active ? editorIdentity(draft, store.draftBodySeed) : null;
  const editorRef = useMemo(() => createRef<RichTextEditorHandle>(), [identity]);

  useEffect(() => {
    if (!identity || !focusOnOpen) return;
    editorRef.current?.focusAtStart();
  }, [identity, focusOnOpen]);

  useEffect(() => {
    if (focusSignal !== 0) editorRef.current?.focus();
  }, [focusSignal]);

  if (!active || !draft) return null;
  const to = draft.to.map(person => person.email).filter(Boolean).join(', ');
  const cc = draft.cc.map(person => person.email).filter(Boolean).join(', ');
  const bcc = draft.bcc.map(person => person.email).filter(Boolean).join(', ');
  const recipients = [to, cc && `Cc ${cc}`, bcc && `Bcc ${bcc}`].filter(Boolean).join(' · ');
  const accountAfterSend = resolveAccountSetting(store.settings, draft.accountId, 'afterSend').value;
  const primaryAfterSend = resolveAfterSend(accountAfterSend, 'default');
  const primaryLabel = sendButtonLabel(primaryAfterSend, true);
  const secondaryLabel = primaryAfterSend === 'archive' ? 'Send only' : 'Send and archive';
  const send = (intent: SendIntent) => {
    if (onSend) onSend(intent);
    else void store.sendDraftWithUndo({ intent });
  };

  return (
    <div data-reply-composer className="dm-compose compose-inline print-hidden">
      {banner}
      <div className="compose-heading" data-envelope>
        <strong>To</strong>
        <span className="min-w-0 flex-1 truncate" title={recipients}>{recipients || 'Add recipients'}</span>
        <button type="button" onClick={() => store.setComposeLayout('floating')}
          title={`Edit To, Cc and Bcc in a separate window · From ${draft.accountId}`}
          aria-label="Edit recipients" data-reply-edit-recipients>
          Recipients <ExternalLink size={14} aria-hidden="true" />
        </button>
      </div>
      <DraftBody inline key={identity} draft={draft} editorRef={editorRef} />
      <ComposeToolbar inline key={`tools-${identity}`} draft={draft} editorRef={editorRef}
        aiOpen={store.aiPanelOpen} toggleAI={() => store.setAiPanelOpen(!store.aiPanelOpen)} />
      <div className="compose-send-row" data-reply-footer>
        <button type="button" className="compose-primary" onClick={() => send('default')}
          aria-keyshortcuts="Meta+Enter" data-reply-send="primary" title={`${primaryLabel} (⌘↩)`}>
          <Send size={15} aria-hidden="true" /> {primaryLabel}
        </button>
        <button type="button" className="compose-secondary" onClick={() => send('alternate')}
          aria-keyshortcuts="Meta+Shift+Enter" data-reply-send="secondary" title={`${secondaryLabel} (⌘⇧↩)`}>
          {secondaryLabel}
        </button>
        {footerExtra}
      </div>
    </div>
  );
}
