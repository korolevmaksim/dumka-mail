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
import { Button, IconButton } from '../ui';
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
        emitToast({ type: 'warning', message: 'AI returned no usable text.' });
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
      <div className="compose-assist-head">
        <Sparkles aria-hidden="true" />
        <strong>Write with AI</strong>
        <span className="ui-meta truncate">{draft.accountId}</span>
        <IconButton icon={X} size="sm" className="ml-auto" onClick={close} label={busy ? 'Cancel AI request' : 'Close AI compose'} />
      </div>
      <textarea autoFocus className="ui-input" value={instruction} readOnly={busy} onChange={event => setInstruction(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.nativeEvent.isComposing && instruction.trim()) {
            event.preventDefault();
            void run('draft');
          }
        }}
        aria-label="Writing instructions" placeholder="Describe what you want to write, or how to improve it…" rows={2} />
      <div className="compose-form-actions">
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run('improve')}>Improve text</Button>
        <Button size="sm" variant="ai" icon={Sparkles} disabled={busy} onClick={() => void run('draft')}>{busy ? 'Writing…' : 'Write draft'}</Button>
      </div>
    </section>
  );
}
