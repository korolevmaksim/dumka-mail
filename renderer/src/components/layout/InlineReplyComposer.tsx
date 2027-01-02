import { useEffect, createRef, useMemo, type ReactNode } from 'react';
import { Archive, ChevronDown, ExternalLink, Forward, Reply, ReplyAll, Send } from 'lucide-react';
import { replySendLabels, type SendIntent } from '../../../../shared/sendFlow';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { replyRecipients } from '../../../../shared/compose';
import type { MailMessage, Recipient } from '../../../../shared/types';
import { useAppStore } from '../../stores/AppStore';
import { DraftBody, editorIdentity } from '../compose/DraftBody';
import { ComposeToolbar } from '../compose/ComposeToolbar';
import { RecipientFields } from '../compose/RecipientFields';
import { sameDraft } from '../compose/composeAI';
import type { RichTextEditorHandle } from '../compose/RichTextEditor';
import { ActionMenu, type ActionMenuItem } from '../reader/ActionMenu';

export interface InlineReplyComposerProps {
  /** Routes Send through the reply dock (reminder, prepared-draft bookkeeping). */
  onSend?: (intent: SendIntent) => void;
  banner?: ReactNode;
  /** The draft started as text written by AI. */
  byAI?: boolean;
  footerExtra?: ReactNode;
  /** Controls at the right end of the recipients row. */
  headerExtra?: ReactNode;
  /** Shown under the text. */
  bodyExtra?: ReactNode;
  /** Increment to focus the editor (R while the dock is open). */
  focusSignal?: number;
  /** A prepared draft can be shown without taking focus. */
  focusOnOpen?: boolean;
}

const addresses = (list: readonly Recipient[]) => list.map(person => person.email.trim().toLowerCase()).sort().join(',');

function answeredMessage(messages: readonly MailMessage[], replyMessageId: string | null | undefined): MailMessage | null {
  const id = replyMessageId?.trim();
  return (id && messages.find(message => message.rfcMessageId?.trim() === id)) || messages[messages.length - 1] || null;
}

export function InlineReplyComposer({
  onSend, banner, byAI, footerExtra, headerExtra, bodyExtra, focusSignal = 0, focusOnOpen = true,
}: InlineReplyComposerProps = {}) {
  const store = useAppStore();
  const { activeDraft: draft, openedThread, composeLayout } = store;
  const active = draft && openedThread && draft.threadId === openedThread.id
    && draft.accountId === openedThread.accountId && composeLayout === 'inline';
  const identity = active ? editorIdentity(draft, store.draftBodySeed) : null;
  const editorRef = useMemo(() => createRef<RichTextEditorHandle>(), [identity]);

  useEffect(() => {
    if (!identity || !focusOnOpen) return;
    editorRef.current?.focusAtEndOfText?.();
  }, [identity, focusOnOpen]);

  useEffect(() => {
    if (focusSignal !== 0) editorRef.current?.focus();
  }, [focusSignal]);

  if (!active || !draft || !openedThread) return null;
  const labels = replySendLabels(resolveAccountSetting(store.settings, draft.accountId, 'afterSend').value, openedThread.labelIds);
  const undo = Math.max(0, Math.round(store.settings.compose.sendUndoDelay ?? 10));
  const send = (intent: SendIntent) => {
    if (onSend) onSend(intent);
    else void store.sendDraftWithUndo({ intent });
  };

  const message = answeredMessage(
    (store.openedThreadMessages || []).filter(item => item.threadId === draft.threadId && item.accountId === draft.accountId),
    draft.replyMessageId,
  );
  const one = message ? replyRecipients(message, draft.accountId, false) : null;
  const all = message ? replyRecipients(message, draft.accountId, true) : null;
  const hasOthers = Boolean(one && all && all.to.length + all.cc.length > one.to.length + one.cc.length);
  const isAll = Boolean(hasOthers && all && draft.cc.length > 0 && addresses(draft.cc) === addresses(all.cc));
  const ModeIcon = isAll ? ReplyAll : Reply;
  const mode = isAll ? 'Reply all' : 'Reply';
  // Only the recipients change; the text stays as written.
  const address = (next: { to: Recipient[]; cc: Recipient[] } | null) => {
    if (next && sameDraft(draft, store.getActiveDraft())) store.updateDraft({ to: next.to, cc: next.cc });
  };
  const modes: ActionMenuItem[] = [
    ...(message ? [{ id: 'reply', label: 'Reply', icon: Reply, onSelect: () => address(one) }] : []),
    ...(hasOthers ? [{ id: 'replyAll', label: 'Reply all', icon: ReplyAll, onSelect: () => address(all) }] : []),
    ...(message ? [{ id: 'forward', label: 'Forward in a new message', icon: Forward, onSelect: () => store.startForward(message) }] : []),
    { id: 'popout', label: 'Open in a separate window', icon: ExternalLink, separatorBefore: true, onSelect: () => store.setComposeLayout('floating') },
  ];

  return (
    <div data-reply-composer data-ai={byAI || undefined} className="dm-compose compose-inline print-hidden">
      <RecipientFields key={`to-${draft.id}`} draft={draft} eager={false} trail={headerExtra} lead={
        <div data-reply-edit-recipients>
          <ActionMenu label={`${mode} options`} triggerTitle={`${mode} from ${draft.accountId}`} items={modes} align="left" testId="replyMode"
            triggerClassName="ui-btn ui-btn-ghost ui-btn-sm compose-mode">
            <ModeIcon aria-hidden="true" /><span>{mode}</span><ChevronDown aria-hidden="true" />
          </ActionMenu>
        </div>
      } />
      {banner}
      <DraftBody inline key={identity} draft={draft} editorRef={editorRef} aside={bodyExtra} />
      <ComposeToolbar inline key={`tools-${identity}`} draft={draft} editorRef={editorRef} extra={footerExtra}
        send={{
          label: labels.primary,
          title: `${labels.primary} (⌘↩)${undo > 0 ? `. You can undo for ${undo} s.` : ''}`,
          onSend: () => send('default'),
          alternate: labels.alternate ? { label: labels.alternate, icon: labels.alternateArchives ? Archive : Send, onSend: () => send('alternate') } : undefined,
        }}
        aiOpen={store.aiPanelOpen} toggleAI={() => store.setAiPanelOpen(!store.aiPanelOpen)} />
    </div>
  );
}
