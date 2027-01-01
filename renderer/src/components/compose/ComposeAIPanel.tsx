import { useLayoutEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { isMailAccessError } from '../../../../shared/aiAccess';
import { AI_UNREACHABLE_MESSAGE, formatAIUserError } from '../../../../shared/aiErrors';
import { resolveAIModelForPurpose } from '../../../../shared/aiModelPurpose';
import { useAppStore } from '../../stores/AppStore';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { textOrHtmlToFragment } from '../../lib/composeHtmlHelpers';
import { emitToast } from '../../lib/toastBus';
import { canUseComposeAI, requestComposeText, type ComposeOperation } from './composeAI';
import type { DraftEditorProps } from './DraftBody';

export function ComposeAIPanel({ draft, editorRef, onClose }: DraftEditorProps & { onClose: () => void }) {
  const { getActiveDraft, settings, aiModel, aiProvider } = useAppStore();
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<ComposeOperation | null>(null);
  const access = { draft, settings, getActiveDraft };
  const enabled = canUseComposeAI(access) && aiProvider !== 'disabled';
  const model = resolveAIModelForPurpose('interactive', { interactiveModel: settings.ai.globalDefaultModel }, aiModel);

  const close = () => {
    onClose();
    editorRef.current?.focus();
  };
  useEscapeLayer(true, close);
  useLayoutEffect(() => {
    setBusy(false);
    return () => {
      pending.current?.cancel();
      pending.current = null;
    };
  }, [enabled, draft.accountId, draft.id, model, aiProvider]);

  const run = async (mode: 'draft' | 'improve') => {
    const current = getActiveDraft();
    if (!current || pending.current || !enabled || !canUseComposeAI(access)) return;
    const selection = editorRef.current?.getSelectionRange();
    const selected = selection?.toString().trim() || '';
    const prompt = instruction.trim();
    if (mode === 'draft' && !prompt) {
      emitToast({ type: 'warning', message: 'Describe what the email should say.' });
      return;
    }
    if (mode === 'improve' && !selected && !current.bodyPlain.trim()) {
      emitToast({ type: 'warning', message: 'Select text or write a draft first.' });
      return;
    }
    const context = [
      `Subject: ${current.subject || '(none)'}`,
      `To: ${current.to.map(r => r.email).join(', ') || '(none)'}`,
      `Cc: ${current.cc.map(r => r.email).join(', ') || '(none)'}`,
      `Current body:\n${current.bodyPlain || '(empty)'}`,
      ...(mode === 'improve' && selected ? [`Selected text:\n${selected}`] : []),
    ].join('\n');
    const task = mode === 'draft'
      ? 'Write a polished email body from the following instructions.'
      : `Rewrite only ${selected ? 'the selected text' : 'the current draft'} to be clearer, concise, and professional.`;
    const operation = requestComposeText(access, {
      action: 'compose', context, provider: aiProvider, model,
      userInstruction: `${task} ${prompt} Return only a conservative HTML body fragment.`,
    });
    if (!operation) return;
    pending.current = operation;
    setBusy(true);
    try {
      const text = await operation.result;
      if (pending.current !== operation) return;
      if (getActiveDraft() !== current) {
        emitToast({ type: 'warning', message: 'The draft changed. Your edits were kept.' });
        return;
      }
      if (text === null) return;
      const fragment = textOrHtmlToFragment(text);
      if (!fragment) {
        emitToast({ type: 'warning', message: 'The model returned no usable text.' });
        return;
      }
      if (mode === 'improve' && selection && selected) {
        if (!selection.commonAncestorContainer.isConnected || selection.toString().trim() !== selected) {
          emitToast({ type: 'warning', message: 'The selection changed. Your edits were kept.' });
          return;
        }
        editorRef.current?.restoreSelectionRange(selection);
        editorRef.current?.insertHtml(fragment);
      } else {
        editorRef.current?.replaceHtml(fragment);
      }
      onClose();
      emitToast({ type: 'success', message: mode === 'draft' ? 'AI draft inserted.' : 'AI rewrite inserted.' });
    } catch (error) {
      if (pending.current !== operation) return;
      if (isMailAccessError(error)) {
        emitToast({ type: 'warning', message: 'Mail access changed. Check this account’s AI settings before trying again.' });
        return;
      }
      console.error('AI compose request failed:', formatAIUserError(error));
      emitToast({ type: 'error', message: `${AI_UNREACHABLE_MESSAGE}. Try again.` });
    } finally {
      if (pending.current === operation) {
        pending.current = null;
        setBusy(false);
      }
    }
  };

  if (!enabled) return null;
  return (
    <section className="compose-assist" aria-label="AI compose" aria-busy={busy}>
      <div>
        <Sparkles size={16} aria-hidden="true" />
        <strong>AI compose</strong>
        <span className="truncate">{draft.accountId}</span>
        <button type="button" className="compose-tool" onClick={close}
          aria-label={busy ? 'Cancel AI request' : 'Close AI compose'} title={busy ? 'Cancel AI request' : 'Close AI compose'}>
          <X size={16} />
        </button>
      </div>
      <textarea autoFocus value={instruction} readOnly={busy} onChange={event => setInstruction(event.target.value)}
        aria-label="Writing instructions" placeholder="Tell AI what to write or how to improve the selected text." rows={2} />
      <div>
        <button type="button" disabled={busy} onClick={() => void run('improve')} className="compose-secondary">
          Improve selection
        </button>
        <button type="button" disabled={busy} onClick={() => void run('draft')} className="compose-primary">
          {busy ? 'Writing…' : 'Generate draft'}
        </button>
      </div>
    </section>
  );
}
