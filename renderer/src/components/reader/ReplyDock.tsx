// Reply dock (SPEC §3): pinned to the bottom of the reading area. The editor
// scrolls on its own and can be made larger; the footer row stays visible.
// The bar also carries the next step of the answers chosen above it, so there
// is always one way forward and one draft. `Draft a reply` (`⇧R`) asks the model for a draft; the draft is
// shown, not focused and never sent on its own (`R` edits it, `⌘↩` sends it
// as shown, always through the normal send-with-undo path). Drafts are
// prepared ahead of time only when the account turned that on.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, LoaderCircle, Maximize2, Minimize2, Reply, ReplyAll, Send, Sparkles, X } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { useAgentPrep } from '../../stores/useAgentPrep';
import { InlineReplyComposer } from '../layout/InlineReplyComposer';
import { registerReplyDock } from '../../lib/replyDockBridge';
import { emitToast } from '../../lib/toastBus';
import {
  AGENT_DRAFT_ID_LIMIT,
  canDraftOnRequest,
  createBoundedIdSet,
  resolveReplyDockMode,
  shouldOfferPreparedDraft,
  type ReplyDockMode,
} from '../../lib/replyDockState';
import { armNoReplyReminder } from '../../hooks/useNoReplyReminders';
import { resolveAccountSetting } from '../../../../shared/accountSettings';
import { resolveAfterSend, sendButtonLabel, type SendIntent } from '../../../../shared/sendFlow';
import { messageCounterparty } from '../../../../shared/threadCounterparty';
import { startReply as buildReplySeed } from '../../../../shared/compose';
import { writtenReplyPreviewPlain } from '../../../../shared/draftHtml';
import {
  DEFAULT_NO_REPLY_REMINDER_DAYS,
  NO_REPLY_REMINDER_DAY_OPTIONS,
  noReplyDaysLabel,
  noReplyReminderAt,
} from '../../../../shared/noReplyReminder';
import type { Decision, MailMessage, MailThread } from '../../../../shared/types';
import type { AnswerStep } from './reply/answers';
import type { AnswerReply } from './reply/useAnswerReply';

/** Drafts that started as the agent's prepared text (label stays on while editing). Bounded: only recent ones matter. */
const agentDraftIds = createBoundedIdSet(AGENT_DRAFT_ID_LIMIT);

const QUIET_BUTTON = 'reader-skip';

const STEP_LABELS: Record<Exclude<AnswerStep, 'none'>, string> = {
  choose: 'Choose answers',
  next: 'Next question',
  review: 'Review reply',
  edit: 'Edit draft',
  write: 'Write reply',
};

function Keys({ keys }: { keys: string[] }) {
  return (
    <span aria-hidden="true" className="inline-flex items-center gap-0.5">
      {keys.map(key => (
        <kbd key={key} className="inline-flex min-w-[16px] items-center justify-center rounded border border-current/40 px-1 font-mono text-[calc(10px*var(--font-scale))] font-medium leading-[14px] opacity-80">{key}</kbd>
      ))}
    </span>
  );
}

interface ReplyDockProps {
  thread: MailThread;
  messages: MailMessage[];
  decision: Decision | null;
  flow: AnswerReply;
  /** Brings a question, or the review, into view. */
  onShowQuestion: (requestId: string) => void;
  onShowReview: () => void;
  /** Opens "Move to another section"; absent where sections do not apply. */
  onMove?: () => void;
}

export function ReplyDock({ thread, messages, decision, flow, onShowQuestion, onShowReview, onMove }: ReplyDockProps) {
  const store = useAppStore();
  const agent = useAgentPrep();
  const storeRef = useRef(store);
  storeRef.current = store;

  const [focusSignal, setFocusSignal] = useState(0);
  const [remindEnabled, setRemindEnabled] = useState(false);
  const [remindDays, setRemindDays] = useState<number>(DEFAULT_NO_REPLY_REMINDER_DAYS);
  const [large, setLarge] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  /** The person asked to see the model's draft in this visit. */
  const [draftAsked, setDraftAsked] = useState(false);
  const threadKey = `${thread.accountId}:${thread.id}`;

  useEffect(() => {
    setRemindEnabled(false);
    setRemindDays(DEFAULT_NO_REPLY_REMINDER_DAYS);
    // A failed draft belongs to the visit it was asked in: leaving the
    // conversation drops the error, so it is not waiting there next time.
    const { accountId, id } = thread;
    return () => agent.dismissDraftError({ accountId, id });
  }, [threadKey]);

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const activeDraft = store.activeDraft;
  const draftIsThisThread = Boolean(activeDraft && activeDraft.threadId === thread.id && activeDraft.accountId === thread.accountId);
  const { savedDraft } = flow;
  const agentDraft = agent.getAgentDraft(thread);
  const draftsInAdvance = store.settings.ai.proactiveDraftsEnabled === true
    && resolveAccountSetting(store.settings, thread.accountId, 'backgroundSorting').value;
  const canDraft = canDraftOnRequest(
    agent.modelStatus,
    resolveAccountSetting(store.settings, thread.accountId, 'modelMayReadMail').value,
  );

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

  // Only with drafts in advance on: pick up the draft prepared for a thread
  // that needs a reply. Otherwise nothing is asked until `Draft a reply`.
  useEffect(() => {
    if (!draftsInAdvance || agent.modelStatus === 'none' || decision !== 'reply') return;
    // Once per opened thread (the hook is idempotent anyway). Nobody asked for
    // this one, so it runs as background work, on the background model.
    agent.requestAgentDraft(thread, { inAdvance: true });
  }, [threadKey, decision, agent.modelStatus, draftsInAdvance]);

  const recipient = useMemo(
    () => messageCounterparty(messages, thread.accountId),
    [messages, thread.accountId],
  );
  // A draft written by the model answers everyone on the last message, the way
  // the text was written. Who that is, and the signature, are shown before Send.
  const preparedRecipients = useMemo(() => {
    if (!lastMessage) return { to: '', cc: '' };
    const seed = buildReplySeed(lastMessage, thread.accountId, true);
    const emails = (list: { email: string }[]) => list.map(item => item.email).join(', ');
    return { to: emails(seed.to), cc: emails(seed.cc) };
  }, [lastMessage, thread.accountId]);
  const preparedPreview = useMemo(
    () => writtenReplyPreviewPlain(agentDraft.bodyPlain, store.settings.compose, store.settings.profile, thread.accountId),
    [agentDraft.bodyPlain, store.settings.compose, store.settings.profile, thread.accountId],
  );

  const accountAfterSend = resolveAccountSetting(store.settings, thread.accountId, 'afterSend').value;
  const primaryAfterSend = resolveAfterSend(accountAfterSend, 'default');
  const primaryLabel = sendButtonLabel(primaryAfterSend, true);
  const secondaryLabel = primaryAfterSend === 'archive' ? 'Send only' : 'Send and archive';

  // --- actions (read the latest state through refs: called from the keyboard bridge too) ---
  // While there are questions to answer, a draft nobody asked for stays behind a
  // button: it cannot compete with the answers and cannot be sent unseen.
  // The same holds for mail with a serious safety warning.
  const asksFirst = flow.requests.items.length > 0 && !flow.locked && !flow.state.handedOff;
  const draftAside = (asksFirst || flow.unsafe) && !draftAsked && (mode === 'prepared' || mode === 'preparing' || mode === 'unavailable');
  // Going on with the answers puts the draft away again.
  useEffect(() => { setDraftAsked(false); }, [flow.state.answers]);
  useEffect(() => { if (flow.state.reviewing) setDraftAsked(false); }, [flow.state.reviewing]);
  const showModelDraft = () => {
    if (stateRef.current.flow.state.reviewing) stateRef.current.flow.setReviewing(false);
    setDraftAsked(true);
  };
  const live = { mode, lastMessage, agentDraft, remindEnabled, remindDays, canDraft, draftAside, flow };
  const stateRef = useRef(live);
  stateRef.current = live;

  /** Asks the model for a reply draft. The draft is shown in the dock; sending stays a separate step. */
  const draftWithModel = () => {
    if (!stateRef.current.canDraft) return false;
    showModelDraft();
    if (stateRef.current.mode === 'idle') agent.requestAgentDraft(thread);
    return true;
  };
  const retryDraft = () => {
    showModelDraft();
    // Clears the failed attempt first, so the request below is a new one.
    agent.retryModel();
    agent.requestAgentDraft(thread);
  };
  const draftRef = useRef({ draftWithModel, retryDraft, showModelDraft });
  draftRef.current = { draftWithModel, retryDraft, showModelDraft };

  const openPreparedForEditing = () => {
    const { lastMessage: last, agentDraft: prepared } = stateRef.current;
    if (!last || !prepared.bodyPlain.trim()) return null;
    // Reply all: the people in Cc stay on the thread unless the person removes them.
    const draft = storeRef.current.startReplyWithBody(last, prepared.bodyPlain, true);
    if (draft) agentDraftIds.add(draft.id);
    return draft;
  };

  /** Only after a second press: what is in the editor is the person's own text. */
  const replaceWithPrepared = () => {
    setConfirmReplace(false);
    if (openPreparedForEditing()) setFocusSignal(value => value + 1);
  };

  const startManualReply = (replyAll = false) => {
    const last = stateRef.current.lastMessage;
    if (last) storeRef.current.startReply(last, replyAll);
  };

  const sendFromDock = async (intent: SendIntent) => {
    const current = storeRef.current;
    let draft = current.getActiveDraft();
    if (!draft || draft.threadId !== thread.id || draft.accountId !== thread.accountId) {
      if (stateRef.current.mode !== 'prepared' || stateRef.current.draftAside) return;
      draft = openPreparedForEditing();
      if (!draft) return;
    }
    const { remindEnabled: remind, remindDays: days } = stateRef.current;
    const draftId = draft.id;
    const accountId = thread.accountId;
    const threadId = thread.id;
    // "Remind me if no reply" is armed only on positive evidence that the
    // message went out: `onSent` never fires for an undone or failed send.
    await current.sendDraftWithUndo({
      intent,
      onSent: remind
        ? () => {
          const sentAt = new Date();
          armNoReplyReminder({
            accountId,
            threadId,
            draftId,
            sentAt: sentAt.toISOString(),
            remindAt: noReplyReminderAt(sentAt, days).toISOString(),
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
      const { mode: currentMode, lastMessage: last, draftAside: aside, flow: answers } = stateRef.current;
      if (currentMode === 'editing') {
        setFocusSignal(value => value + 1);
        return true;
      }
      if (currentMode !== 'saved' && currentMode !== 'floating' && !answers.locked && answers.progress.step === 'edit') {
        answers.edit();
        return true;
      }
      if (aside && last) {
        storeRef.current.startReply(last);
        return true;
      }
      if (currentMode === 'prepared') {
        return Boolean(openPreparedRef.current());
      }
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
        emitToast({ type: 'info', message: 'Nothing was sent. Review your answers, or open the model’s draft first.' });
        return true;
      }
      void sendRef.current(intent);
      return true;
    },
    draft: () => {
      const { mode: currentMode, draftAside: aside } = stateRef.current;
      if (aside && currentMode !== 'unavailable') {
        // Already written or on its way: show it instead of asking again.
        draftRef.current.showModelDraft();
        return true;
      }
      if (currentMode === 'idle') return draftRef.current.draftWithModel();
      if (currentMode === 'unavailable' && stateRef.current.canDraft) {
        draftRef.current.retryDraft();
        return true;
      }
      return false;
    },
  }), [threadKey]);

  if (mode === 'hidden') return null;

  const remindControl = (
    <div className="flex shrink-0 items-center gap-1.5 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]" data-reply-remind>
      <label className="inline-flex cursor-pointer items-center gap-1.5">
        <input
          type="checkbox"
          checked={remindEnabled}
          onChange={(event) => setRemindEnabled(event.target.checked)}
          data-reply-remind-toggle
          className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)]"
        />
        <span>Remind me if no reply</span>
      </label>
      <label className="sr-only" htmlFor={`remind-days-${thread.id}`}>Remind after</label>
      <select
        id={`remind-days-${thread.id}`}
        value={remindDays}
        disabled={!remindEnabled}
        onChange={(event) => setRemindDays(Number(event.target.value))}
        data-reply-remind-days
        className="h-6 rounded-[var(--control-radius)] border border-[var(--border)] bg-[var(--raised-surface)] px-1 text-[calc(12px*var(--font-scale))] text-[var(--text-primary)] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        {NO_REPLY_REMINDER_DAY_OPTIONS.map(days => (
          <option key={days} value={days}>in {noReplyDaysLabel(days)}</option>
        ))}
      </select>
    </div>
  );

  const undoNote = (
    <span className="ml-auto hidden shrink-0 text-[calc(12px*var(--font-scale))] text-[var(--text-tertiary)] lg:inline">
      Undo send for {Math.max(0, Math.round(store.settings.compose.sendUndoDelay ?? 10))} s. Esc keeps the draft.
    </span>
  );

  const preparedLabel = (
    <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 pb-1.5 text-[calc(12px*var(--font-scale))]" data-agent-draft-label>
      <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--ai-solid)]" />
      <span className="font-semibold text-[var(--ai-solid)]">Draft written by the model</span>
      <span className="text-[var(--text-secondary)]">Nothing is sent until you press Send.</span>
    </div>
  );

  const { step, nextId } = flow.progress;
  const runStep = () => {
    if ((step === 'choose' || step === 'next') && nextId) onShowQuestion(nextId);
    else if (step === 'review') {
      flow.setReviewing(true);
      onShowReview();
    } else if (step === 'edit') flow.edit();
    else startManualReply();
  };

  const draftReady = draftAside && mode === 'prepared';

  /** The plain bar: manual replies on the left, the next step on the right. */
  const bar = (
    <div className="reader-bar" data-reply-idle>
      <button type="button" onClick={() => startManualReply()} className="reader-tool" aria-keyshortcuts="R" title="Reply (R)" data-reply-start>
        <Reply aria-hidden="true" /><span>Reply</span>
      </button>
      <button type="button" onClick={() => startManualReply(true)} className="reader-tool" aria-keyshortcuts="A" aria-label="Reply all" title="Reply all (A)">
        <ReplyAll aria-hidden="true" />
      </button>
      {onMove && <button type="button" onClick={onMove} className="reader-tool" title="Move to another section">Move</button>}
      {((canDraft && mode === 'idle') || draftAside) && (
        <button
          type="button"
          onClick={() => {
            if (mode === 'unavailable') retryDraft();
            else if (draftAside) showModelDraft();
            else draftWithModel();
          }}
          className="reader-tool"
          aria-keyshortcuts="Shift+R"
          title={draftReady
            ? 'See the draft the model wrote (⇧R). Nothing is sent until you press Send.'
            : 'Draft a reply (⇧R). The model writes a draft here. Nothing is sent until you press Send.'}
          aria-label={draftReady ? 'See the model’s draft' : 'Draft a reply'}
          data-agent-draft-request
        >
          <Sparkles aria-hidden="true" className="text-[var(--ai-solid)]" /><span>{draftReady ? 'See draft' : 'Draft a reply'}</span>
        </button>
      )}
      {step !== 'none' && !flow.locked && (
        <button type="button" onClick={runStep} className="reader-primary" data-reply-step={step}>
          {STEP_LABELS[step]} <ArrowRight aria-hidden="true" />
        </button>
      )}
    </div>
  );

  let body: ReactNode;
  switch (draftAside ? 'idle' : mode) {
    case 'editing': {
      const banner = offerPrepared ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 pb-1.5 text-[calc(12px*var(--font-scale))]" role="status" data-agent-draft-offer>
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--ai-solid)]" />
          {confirmReplace ? (
            <>
              <span className="text-[var(--text-secondary)]">Replace everything you wrote with the model’s draft?</span>
              <button type="button" onClick={replaceWithPrepared} className="reader-choice" data-agent-draft-replace>Replace</button>
              <button type="button" onClick={() => setConfirmReplace(false)} className={QUIET_BUTTON}>Keep mine</button>
            </>
          ) : (
            <>
              <span className="text-[var(--text-secondary)]">The model wrote a draft. Your text is kept.</span>
              <button type="button" onClick={() => setConfirmReplace(true)} className={QUIET_BUTTON} data-agent-draft-use>Use the draft…</button>
            </>
          )}
        </div>
      ) : draftCameFromAgent ? preparedLabel : null;
      body = (
        <>
          <div className="reader-edit-head">
            <strong>Your reply</strong>
            <button
              type="button"
              className="reader-icon"
              onClick={() => setLarge(value => !value)}
              aria-pressed={large}
              aria-label="Larger editor"
              title={large ? 'Smaller editor' : 'Larger editor'}
              data-reply-size
            >
              {large ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </button>
            <button type="button" className={QUIET_BUTTON} onClick={() => void store.closeDraftKeepingIt()} title="Close the editor and keep the draft (Esc)" data-reply-close>
              Save and close
            </button>
          </div>
          <InlineReplyComposer
            onSend={(intent) => void sendFromDock(intent)}
            banner={banner}
            footerExtra={<>{remindControl}{undoNote}</>}
            focusSignal={focusSignal}
          />
        </>
      );
      break;
    }
    case 'prepared':
      body = (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 pb-1.5 text-[calc(12px*var(--font-scale))]" data-agent-draft-label>
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--ai-solid)]" />
            <span className="font-semibold text-[var(--ai-solid)]">Draft written by the model</span>
            <span className="text-[var(--text-secondary)]">Nothing is sent until you press Send.</span>
          </div>
          {(preparedRecipients.to || recipient?.email) && (
            <p
              className="min-w-0 shrink-0 truncate pb-1.5 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]"
              title={`To ${preparedRecipients.to || recipient?.email}${preparedRecipients.cc ? `; Cc ${preparedRecipients.cc}` : ''}`}
              data-agent-draft-recipients
            >
              <span className="font-semibold">To</span> {preparedRecipients.to || recipient?.email}
              {preparedRecipients.cc && <> · <span className="font-semibold">Cc</span> {preparedRecipients.cc}</>}
            </p>
          )}
          <div
            role="textbox"
            aria-readonly="true"
            aria-multiline="true"
            aria-label="Prepared reply. Press R or Enter to edit."
            tabIndex={0}
            data-agent-draft-text
            onClick={() => { openPreparedForEditing(); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
                event.preventDefault();
                event.stopPropagation();
                openPreparedForEditing();
              }
            }}
            className="min-h-[64px] flex-1 cursor-text overflow-y-auto whitespace-pre-wrap rounded-[var(--control-radius)] border border-[var(--strong-border)] bg-[var(--raised-surface)] px-4 py-3 text-[calc(13px*var(--font-scale))] leading-relaxed text-[var(--text-primary)] select-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            {preparedPreview || agentDraft.bodyPlain}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 pt-2 select-none" data-reply-footer>
            <button
              type="button"
              onClick={() => void sendFromDock('default')}
              data-reply-send="primary"
              aria-keyshortcuts="Meta+Enter"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--control-radius)] bg-[var(--accent-fill)] px-3 text-[calc(12px*var(--font-scale))] font-semibold text-[var(--on-accent)] hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <Send aria-hidden="true" className="h-3.5 w-3.5" />
              {primaryLabel}
              <Keys keys={['⌘', '↩']} />
            </button>
            <button
              type="button"
              onClick={() => void sendFromDock('alternate')}
              data-reply-send="secondary"
              aria-keyshortcuts="Meta+Shift+Enter"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--control-radius)] border border-[var(--strong-border)] px-3 text-[calc(12px*var(--font-scale))] font-semibold text-[var(--text-primary)] hover:bg-[var(--hover-row)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
            >
              {secondaryLabel}
              <Keys keys={['⌘', '⇧', '↩']} />
            </button>
            <button type="button" onClick={() => { openPreparedForEditing(); }} className={QUIET_BUTTON} data-agent-draft-edit aria-keyshortcuts="R">
              Edit <Keys keys={['R']} />
            </button>
            <button type="button" onClick={() => startManualReply()} className={QUIET_BUTTON}>
              Write my own
            </button>
            {asksFirst && (
              <button type="button" onClick={() => setDraftAsked(false)} className={QUIET_BUTTON} data-agent-draft-hide>
                Back to answers
              </button>
            )}
            {remindControl}
            {undoNote}
          </div>
        </div>
      );
      break;
    case 'preparing':
      body = (
        <>
          <div className="reader-bar-status" role="status" data-agent-draft-loading>
            <LoaderCircle aria-hidden="true" className="animate-spin text-[var(--ai-solid)] motion-reduce:animate-none" />
            <span>Writing a draft…</span>
            <button type="button" onClick={() => agent.cancelFor(thread)} className={QUIET_BUTTON} data-agent-draft-cancel>
              <X aria-hidden="true" /> Cancel
            </button>
          </div>
          {bar}
        </>
      );
      break;
    case 'unavailable':
      body = (
        <>
          <div className="reader-bar-status" role="status" data-agent-draft-error>
            <AlertTriangle aria-hidden="true" className="text-[var(--warning-solid)]" />
            <span><strong>Draft unavailable.</strong> The model did not answer. Your mail is not affected.</span>
            <button type="button" onClick={retryDraft} className={QUIET_BUTTON} data-agent-draft-retry>Retry</button>
            <button type="button" onClick={() => agent.dismissDraftError(thread)} className={QUIET_BUTTON} data-agent-draft-dismiss>
              <X aria-hidden="true" /> Dismiss
            </button>
          </div>
          {bar}
        </>
      );
      break;
    case 'saved':
      body = (
        <div className="reader-bar" data-reply-saved>
          <span className="reader-note">Draft saved</span>
          {onMove && <button type="button" onClick={onMove} className="reader-tool" title="Move to another section">Move</button>}
          <button type="button" onClick={() => { flow.openExisting(); }} aria-keyshortcuts="R" title="Resume draft (R)" className="reader-primary" data-reply-continue>
            Resume draft <ArrowRight aria-hidden="true" />
          </button>
        </div>
      );
      break;
    case 'floating':
      body = (
        <div className="reader-bar">
          <span className="reader-note">The reply is open in a separate window.</span>
          <button type="button" onClick={() => store.setComposeLayout('inline')} className="reader-primary">Show it here</button>
        </div>
      );
      break;
    case 'idle':
    default:
      body = bar;
      break;
  }

  return (
    <section
      aria-label="Reply"
      data-reply-dock={draftAside ? 'idle' : mode}
      data-size={mode === 'editing' && large ? 'large' : undefined}
      className="dm-reply-dock reader-dock print-hidden"
    >
      <div className="reader-dock-inner">{body}</div>
    </section>
  );
}
