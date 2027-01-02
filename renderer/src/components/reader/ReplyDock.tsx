// Reply dock: one surface pinned to the bottom of the reading area. Quick
// replies fill the editor and never send. `Draft with AI` (`⇧R`) asks for a
// draft; it is shown, not focused and never sent on its own (`R` edits it,
// `⌘↩` sends it as shown, always through the normal send-with-undo path).
// Drafts are prepared ahead of time only when the account turned that on.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Archive, ChevronDown, Forward, Maximize2, Minimize2, RefreshCw, Reply, ReplyAll, Send, Sparkles, TriangleAlert, X } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { useAgentPrep, type AgentDraftState } from '../../stores/useAgentPrep';
import { InlineReplyComposer } from '../layout/InlineReplyComposer';
import { registerReplyDock } from '../../lib/replyDockBridge';
import { emitToast } from '../../lib/toastBus';
import { isNoReplyAddress } from '../../lib/threadHeader';
import {
  AGENT_DRAFT_ID_LIMIT, canDraftOnRequest, createBoundedIdSet, draftAnswers, draftPreview, unloadedMessageId, replyPrompt, resolveReplyDockMode, shouldOfferPreparedDraft,
  type ReplyDockMode,
} from '../../lib/replyDockState';
import { armNoReplyReminder } from '../../hooks/useNoReplyReminders';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { shortKey, withKey } from '../../../../shared/appKeymap';
import { replySendLabels, type SendIntent } from '../../../../shared/sendFlow';
import { messageCounterparty } from '../../../../shared/threadCounterparty';
import { replyRecipients } from '../../../../shared/compose';
import { renderComposeSignaturePlain, writtenReplyPreviewPlain } from '../../../../shared/draftHtml';
import { findReusableThreadDraft } from '../../../../shared/draftLifecycle';
import { noReplyReminderAt } from '../../../../shared/noReplyReminder';
import type { Decision, MailMessage, MailThread, Recipient } from '../../../../shared/types';
import { Button, IconButton, Kbd } from '../ui';
import { firstName } from './reply/answers';
import { NoReplyReminder, NoReplyReminderTag } from './reply/NoReplyReminder';
import type { QuickReplyFlow } from './reply/useQuickReply';

/** Drafts that started as AI text (the label stays on while editing). Bounded: only recent ones matter. */
const agentDraftIds = createBoundedIdSet(AGENT_DRAFT_ID_LIMIT);

const NO_DRAFT: AgentDraftState = { status: 'idle', bodyPlain: '' };

export function shortName(person: Pick<Recipient, 'name' | 'email'>): string {
  return firstName(person.name) || person.name?.trim() || person.email;
}

interface ReplyDockProps {
  thread: MailThread;
  messages: MailMessage[];
  decision: Decision | null;
  flow: QuickReplyFlow;
  /** Offered beside Forward when the sender reads no replies. */
  onArchive?: () => void;
  /** No quick replies here (an invitation has its own answers). */
  hideReplies?: boolean;
}

export function ReplyDock({ thread, messages, decision, flow, onArchive, hideReplies = false }: ReplyDockProps) {
  const store = useAppStore();
  const agent = useAgentPrep();
  const storeRef = useRef(store);
  storeRef.current = store;

  const [focusSignal, setFocusSignal] = useState(0);
  const [remindDays, setRemindDays] = useState<number | null>(null);
  const [large, setLarge] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  /** true: the person asked to see the AI draft; false: put it away; null: the default. */
  const [draftShown, setDraftShown] = useState<boolean | null>(null);
  const threadKey = `${thread.accountId}:${thread.id}`;

  useEffect(() => {
    setRemindDays(null);
    // A failed draft belongs to the visit it was asked in.
    const { accountId, id } = thread;
    return () => agent.dismissDraftError({ accountId, id });
  }, [threadKey]);

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const activeDraft = store.activeDraft;
  const draftIsThisThread = Boolean(activeDraft && activeDraft.threadId === thread.id && activeDraft.accountId === thread.accountId);
  const { savedDraft } = flow;
  const storedDraft = agent.getAgentDraft(thread);
  // Newer mail arrived while this was open: an AI draft would answer a message that is not on screen.
  const stale = unloadedMessageId(thread.signals?.lastMessageId, messages, storedDraft) !== null;
  const agentDraft = stale || (storedDraft.status === 'ready' && !draftAnswers(storedDraft, lastMessage)) ? NO_DRAFT : storedDraft;
  const draftsInAdvance = store.settings.ai.proactiveDraftsEnabled === true
    && resolveAccountSetting(store.settings, thread.accountId, 'backgroundSorting').value;
  const aiAllowed = canDraftOnRequest(agent.modelStatus, resolveAccountSetting(store.settings, thread.accountId, 'modelMayReadMail').value);
  const canDraft = aiAllowed && !stale;

  const mode: ReplyDockMode = resolveReplyDockMode({
    hasMessages: Boolean(lastMessage),
    inlineDraftActive: draftIsThisThread && store.composeLayout === 'inline',
    floatingDraftActive: draftIsThisThread && store.composeLayout === 'floating',
    savedDraft: Boolean(savedDraft) && !draftIsThisThread,
    modelStatus: agent.modelStatus,
    decision,
    agentDraft,
    draftsInAdvance,
  });
  const draftCameFromAgent = Boolean(activeDraft && agentDraftIds.has(activeDraft.id));
  const offerPrepared = shouldOfferPreparedDraft({ mode, modelStatus: agent.modelStatus, agentDraft, draftCameFromAgent });

  // Only with drafts in advance on: pick up the draft prepared for a
  // conversation that needs a reply, as background work.
  useEffect(() => {
    if (!draftsInAdvance || agent.modelStatus === 'none' || decision !== 'reply' || stale || !lastMessage) return;
    agent.requestAgentDraft(thread, { inAdvance: true });
  }, [threadKey, decision, agent.modelStatus, draftsInAdvance, stale, lastMessage?.id]);

  const recipient = useMemo(() => messageCounterparty(messages, thread.accountId), [messages, thread.accountId]);
  // An AI draft answers everyone on the last message. Who that is, and the signature, are shown before Send.
  const preparedRecipients = useMemo(() => {
    if (!lastMessage) return { to: '', cc: '' };
    const seed = replyRecipients(lastMessage, thread.accountId, true);
    const emails = (list: Recipient[]) => list.map(item => item.email).join(', ');
    return { to: emails(seed.to), cc: emails(seed.cc) };
  }, [lastMessage, thread.accountId]);
  const { compose, profile, shortcuts } = store.settings;
  const preparedPreview = useMemo(
    () => writtenReplyPreviewPlain(agentDraft.bodyPlain, compose, profile, thread.accountId),
    [agentDraft.bodyPlain, compose, profile, thread.accountId],
  );
  const savedPreview = useMemo(
    () => (savedDraft ? draftPreview(savedDraft.bodyPlain, renderComposeSignaturePlain(compose, profile, thread.accountId)) : ''),
    [compose, profile, savedDraft, thread.accountId],
  );
  const labels = replySendLabels(resolveAccountSetting(store.settings, thread.accountId, 'afterSend').value, thread.labelIds);

  // --- actions (read the latest state through refs: called from the keyboard bridge too) ---
  // Under a serious safety warning a draft nobody asked for stays out of sight and cannot be sent unseen.
  const hasAgentState = mode === 'prepared' || mode === 'preparing' || mode === 'unavailable';
  const draftAside = hasAgentState && (draftShown === false || (flow.unsafe && draftShown !== true));
  const live = { mode, lastMessage, agentDraft, remindDays, canDraft, draftAside };
  const stateRef = useRef(live);
  stateRef.current = live;

  const draftWithAI = () => {
    if (!stateRef.current.canDraft) return false;
    setDraftShown(true);
    if (stateRef.current.mode === 'idle') agent.requestAgentDraft(thread);
    return true;
  };
  const retryDraft = () => {
    setDraftShown(true);
    // Clears the failed attempt first, so the request below is a new one.
    agent.retryModel();
    agent.requestAgentDraft(thread);
  };
  const draftRef = useRef({ draftWithAI, retryDraft });
  draftRef.current = { draftWithAI, retryDraft };

  /** `replace` only after the person confirmed it; otherwise a draft that appeared meanwhile is opened unchanged. */
  const openPreparedForEditing = (replace = false) => {
    const { lastMessage: last, agentDraft: prepared } = stateRef.current;
    if (!last || !prepared.bodyPlain.trim() || !draftAnswers(prepared, last)) return null;
    if (!replace) {
      const current = storeRef.current;
      const open = current.getActiveDraft();
      if (findReusableThreadDraft([...(open ? [open] : []), ...current.draftsList], thread.accountId, thread.id)) {
        current.startReply(last);
        emitToast({ type: 'info', message: 'This conversation already has a draft. It was opened unchanged.' });
        return null;
      }
    }
    // Reply all: the people in Cc stay on the conversation unless the person removes them.
    const draft = storeRef.current.startReplyWithBody(last, prepared.bodyPlain, true);
    if (draft) agentDraftIds.add(draft.id);
    return draft;
  };

  /** Only after a second press: what is in the editor is the person's own text. */
  const replaceWithPrepared = () => {
    setConfirmReplace(false);
    if (openPreparedForEditing(true)) setFocusSignal(value => value + 1);
  };

  const startManualReply = (replyAll = false) => {
    const last = stateRef.current.lastMessage;
    if (last) storeRef.current.startReply(last, replyAll);
  };
  const forward = () => { if (lastMessage) store.startForward(lastMessage); };

  const sendFromDock = async (intent: SendIntent) => {
    const current = storeRef.current;
    let draft = current.getActiveDraft();
    if (!draft || draft.threadId !== thread.id || draft.accountId !== thread.accountId) {
      if (stateRef.current.mode !== 'prepared' || stateRef.current.draftAside) return;
      draft = openPreparedForEditing();
      if (!draft) return;
    }
    const days = stateRef.current.remindDays;
    const draftId = draft.id;
    // Armed only on positive evidence that the message went out: `onSent` never fires for an undone or failed send.
    await current.sendDraftWithUndo({
      intent,
      onSent: days !== null
        ? () => {
          const sentAt = new Date();
          armNoReplyReminder({
            accountId: thread.accountId, threadId: thread.id, draftId,
            sentAt: sentAt.toISOString(), remindAt: noReplyReminderAt(sentAt, days).toISOString(),
          });
        }
        : undefined,
    });
  };
  const sendRef = useRef(sendFromDock);
  sendRef.current = sendFromDock;
  const openPreparedRef = useRef(openPreparedForEditing);
  openPreparedRef.current = openPreparedForEditing;

  useEffect(() => registerReplyDock({
    reply: () => {
      const { mode: currentMode, lastMessage: last, draftAside: aside } = stateRef.current;
      if (currentMode === 'editing') {
        setFocusSignal(value => value + 1);
        return true;
      }
      if (aside && last) {
        storeRef.current.startReply(last);
        return true;
      }
      if (currentMode === 'prepared') return Boolean(openPreparedRef.current());
      if (currentMode === 'saved' && last) {
        // Reuses the saved draft; the composer focuses a newly shown draft.
        storeRef.current.startReply(last);
        return true;
      }
      return false;
    },
    send: (intent) => {
      const currentMode = stateRef.current.mode;
      if (currentMode !== 'editing' && currentMode !== 'prepared') return false;
      // Another draft (a new message in the floating composer) owns ⌘↩.
      const other = storeRef.current.getActiveDraft();
      if (other && (other.threadId !== thread.id || other.accountId !== thread.accountId)) return false;
      if (stateRef.current.draftAside) {
        emitToast({ type: 'info', message: 'Nothing was sent. Open the AI draft first.' });
        return true;
      }
      void sendRef.current(intent);
      return true;
    },
    draft: () => {
      const { mode: currentMode, draftAside: aside } = stateRef.current;
      if (aside && currentMode !== 'unavailable') {
        // Already written or on its way: show it instead of asking again.
        setDraftShown(true);
        return true;
      }
      if (currentMode === 'idle') return draftRef.current.draftWithAI();
      if (currentMode === 'unavailable' && stateRef.current.canDraft) {
        draftRef.current.retryDraft();
        return true;
      }
      return false;
    },
  }), [threadKey]);

  if (mode === 'hidden' || !lastMessage) return null;

  const key = (id: 'reply' | 'replyAll' | 'forward' | 'draftReply') => (shortcuts ? shortKey(id, shortcuts) : undefined);
  const replyKey = key('reply');
  const audience = [...flow.recipients.to, ...flow.recipients.cc];
  const unattended = audience.length > 0 && audience.every(person => isNoReplyAddress(person.email));
  const bulkList = Boolean(thread.signals?.isBulk || thread.signals?.hasOneClickUnsubscribe) && (decision === 'clear' || decision === 'unsubscribe');
  // `R` and the menus still open a reply.
  const noReply = audience.length > 0 && decision !== 'reply' && (unattended || bulkList);
  const remindControl = <NoReplyReminder days={remindDays} onChange={setRemindDays} />;
  const remindTag = remindDays !== null ? <NoReplyReminderTag days={remindDays} /> : undefined;
  const forwardButton = <IconButton icon={Forward} label="Forward" title={withKey('Forward', key('forward'))} onClick={forward} data-reply-forward />;

  const aiNote = (text: string, extra?: ReactNode) => (
    <div className="compose-note" data-tone="ai" data-agent-draft-label>
      <Sparkles aria-hidden="true" /><span className="flex-1">{text}</span>{extra}
    </div>
  );

  const shown: ReplyDockMode = draftAside ? 'idle' : mode;
  const replies = shown === 'idle' && !hideReplies ? flow.replies : [];
  const offerAI = shown === 'idle' && ((canDraft && mode === 'idle') || draftAside);
  const draftReady = draftAside && mode === 'prepared';

  const newer = stale && aiAllowed && (shown === 'idle' || shown === 'editing') && (
    <div className="ui-banner reader-dock-status" role="status" data-reply-newer>
      <RefreshCw aria-hidden="true" />
      <span className="flex-1">A new message arrived. Show it before drafting with AI.</span>
      <Button size="sm" onClick={() => void store.openThread(thread)}>Show new message</Button>
    </div>
  );

  const bar = noReply && shown === 'idle' ? (
    <div className="reader-reply-box" data-quiet="" data-reply-idle>
      <span className="min-w-0 flex-1 truncate">{unattended ? `${audience[0].name || audience[0].email} doesn’t read replies` : 'Mailing lists rarely expect a reply'}</span>
      <Button size="sm" variant="ghost" icon={Forward} onClick={forward} title={withKey('Forward', key('forward'))} data-reply-forward>Forward</Button>
      {onArchive && <Button size="sm" icon={Archive} onClick={onArchive}>Archive</Button>}
    </div>
  ) : (
    <>
      {(offerAI || replies.length > 0) && (
        <div className="reader-quick" role="group" aria-label="Quick replies">
          {offerAI && (
            <button type="button" className="ui-chip" data-tone="ai" data-agent-draft-request
              title={withKey(draftReady ? 'Show the draft AI wrote' : 'Draft with AI. Nothing is sent until you send it', key('draftReply'))}
              onClick={() => {
                if (mode === 'unavailable') retryDraft();
                else if (draftAside) setDraftShown(true);
                else draftWithAI();
              }}>
              <Sparkles aria-hidden="true" />{draftReady ? 'Show AI draft' : 'Draft with AI'}
            </button>
          )}
          {replies.map(reply => (
            <button key={reply.id} type="button" className="ui-chip" data-quick-reply={reply.id}
              title={`${reply.body}\n\nAnswers: ${reply.quote}`} onClick={() => flow.fill(reply.body)}>
              {reply.label}
            </button>
          ))}
        </div>
      )}
      {flow.unsafe && shown === 'idle' && flow.requests.items.length > 0 && (
        <p className="ui-meta reader-dock-note" role="status">This message has a safety warning, so quick replies are off.</p>
      )}
      <div className="reader-reply-box" data-reply-idle>
        <button type="button" className="reader-reply-field" onClick={() => startManualReply()} title={withKey('Reply', replyKey)} data-reply-start>
          <Reply aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{replyPrompt(audience.map(shortName))}</span>
          {replyKey && <Kbd>{replyKey}</Kbd>}
        </button>
        {flow.others > 0 && (
          <IconButton icon={ReplyAll} label="Reply all" title={withKey('Reply all', key('replyAll'))} onClick={() => startManualReply(true)} />
        )}
        {forwardButton}
      </div>
    </>
  );

  let body: ReactNode;
  switch (shown) {
    case 'editing': {
      const banner = offerPrepared ? (
        <div className="compose-note" data-tone="ai" role="status" data-agent-draft-offer>
          <Sparkles aria-hidden="true" />
          {confirmReplace ? (
            <>
              <span className="flex-1">Replace everything you wrote with the AI draft?</span>
              <Button size="sm" variant="ai" onClick={replaceWithPrepared} data-agent-draft-replace>Replace</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmReplace(false)}>Keep mine</Button>
            </>
          ) : (
            <>
              <span className="flex-1">AI wrote a draft. Your text is kept.</span>
              <button type="button" className="ui-link" onClick={() => setConfirmReplace(true)} data-agent-draft-use>Use the AI draft…</button>
            </>
          )}
        </div>
      ) : draftCameFromAgent ? aiNote('Draft by AI. Review before sending.') : null;
      body = (
        <InlineReplyComposer
          onSend={(intent) => void sendFromDock(intent)}
          banner={banner}
          byAI={draftCameFromAgent}
          footerExtra={remindControl}
          bodyExtra={remindTag}
          focusSignal={focusSignal}
          headerExtra={<>
            <IconButton icon={large ? Minimize2 : Maximize2} size="sm" label={large ? 'Smaller editor' : 'Larger editor'}
              onClick={() => setLarge(value => !value)} data-reply-size />
            <IconButton icon={ChevronDown} size="sm" label="Close and keep draft" title="Close and keep draft (Esc)"
              onClick={() => void store.closeDraftKeepingIt()} data-reply-close />
          </>}
        />
      );
      break;
    }
    case 'prepared': {
      const to = preparedRecipients.to || recipient?.email || '';
      body = (
        <div className="compose-inline reader-prepared" data-ai>
          {to && (
            <div className="reader-prepared-head">
              <ReplyAll aria-hidden="true" />
              <p className="min-w-0 flex-1 truncate" data-agent-draft-recipients
                title={`To ${to}${preparedRecipients.cc ? `; Cc ${preparedRecipients.cc}` : ''}`}>
                <span className="ui-muted">To</span> {to}
                {preparedRecipients.cc && <><span className="ui-muted"> · Cc</span> {preparedRecipients.cc}</>}
              </p>
              <IconButton icon={ChevronDown} size="sm" label="Hide AI draft" onClick={() => setDraftShown(false)} data-agent-draft-hide />
            </div>
          )}
          {aiNote('Draft by AI. Nothing is sent until you send it.')}
          <div role="textbox" aria-readonly="true" aria-multiline="true" aria-label="AI draft. Press R or Enter to edit." tabIndex={0}
            data-agent-draft-text className="reader-prepared-text" onClick={() => { openPreparedForEditing(); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
                event.preventDefault();
                event.stopPropagation();
                openPreparedForEditing();
              }
            }}>
            {preparedPreview || agentDraft.bodyPlain}
          </div>
          {remindTag && <div className="compose-quote">{remindTag}</div>}
          <div className="compose-foot"><div className="compose-toolbar" data-reply-footer>
            <Button variant="primary" icon={Send} onClick={() => void sendFromDock('default')} data-reply-send="primary"
              aria-keyshortcuts="Meta+Enter" title={`${labels.primary} (⌘↩)`}>{labels.primary}</Button>
            {labels.alternate && (
              <Button variant="ghost" onClick={() => void sendFromDock('alternate')} data-reply-send="secondary"
                aria-keyshortcuts="Meta+Shift+Enter" title={`${labels.alternate} (⌘⇧↩)`}>{labels.alternate}</Button>
            )}
            {remindControl}
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => { openPreparedForEditing(); }} data-agent-draft-edit title={withKey('Edit', replyKey)}>Edit</Button>
            <Button variant="ghost" onClick={() => startManualReply()}>Write my own</Button>
          </div></div>
        </div>
      );
      break;
    }
    case 'preparing':
      body = (
        <>
          <div className="reader-preparing" role="status" data-agent-draft-loading>
            {aiNote('Writing a draft…', <button type="button" className="ui-link" onClick={() => agent.cancelFor(thread)} data-agent-draft-cancel>Cancel</button>)}
            <div className="reader-shimmer" aria-hidden="true"><i /><i /></div>
          </div>
          {bar}
        </>
      );
      break;
    case 'unavailable':
      body = (
        <>
          <div className="ui-banner reader-dock-status" data-tone="warning" role="status" data-agent-draft-error>
            <TriangleAlert aria-hidden="true" />
            <span className="flex-1"><strong>Draft unavailable.</strong> AI did not answer. Your mail is not affected.</span>
            <Button size="sm" onClick={retryDraft} data-agent-draft-retry>Try again</Button>
            <IconButton icon={X} size="sm" label="Dismiss" onClick={() => agent.dismissDraftError(thread)} data-agent-draft-dismiss />
          </div>
          {bar}
        </>
      );
      break;
    case 'saved':
      body = (
        <div className="reader-reply-box" data-reply-saved>
          <button type="button" className="reader-reply-field" onClick={() => { flow.openExisting(); }} title={withKey('Continue draft', replyKey)} data-reply-continue>
            <Reply aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate"><strong className="reader-draft-mark">Continue draft</strong>{savedPreview && `: ${savedPreview}`}</span>
            {replyKey && <Kbd>{replyKey}</Kbd>}
          </button>
          {forwardButton}
        </div>
      );
      break;
    case 'floating':
      body = (
        <div className="reader-reply-box" data-quiet="">
          <span className="min-w-0 flex-1 truncate">The reply is open in a separate window.</span>
          <Button size="sm" onClick={() => store.setComposeLayout('inline')}>Show it here</Button>
        </div>
      );
      break;
    case 'idle':
      body = bar;
      break;
    default: {
      const never: never = shown;
      return never;
    }
  }

  return (
    <section aria-label="Reply" data-reply-dock={shown} data-size={mode === 'editing' && large ? 'large' : undefined}
      className="dm-reply-dock reader-dock print-hidden">
      <div className="reader-dock-inner">{newer}{body}</div>
    </section>
  );
}
