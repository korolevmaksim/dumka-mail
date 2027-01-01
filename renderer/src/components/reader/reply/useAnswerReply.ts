// The path from questions to a reply: choose or skip, review who gets it and
// what it says, then edit it as the conversation's one draft. Nothing is sent
// from here, and a draft that already exists is opened, never replaced.
import { useCallback, useMemo, useRef } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { replyRecipients } from '../../../../../shared/compose';
import { findReusableThreadDraft } from '../../../../../shared/draftLifecycle';
import { writtenReplyPreviewPlain } from '../../../../../shared/draftHtml';
import { selectThreadSecurityWarnings } from '../../threadSecurityWarnings';
import type { Decision, Draft, MailMessage, MailThread } from '../../../../../shared/types';
import {
  answerKey, answerProgress, buildAnswerReply, clearAnswers, EMPTY_ANSWERS, getAnswers, protectLastAnswer, setAnswer, updateAnswers, useAnswers,
  type Answer,
} from './answers';
import { answerableRequests } from './requests';

function belongsTo(draft: Draft | null | undefined, thread: MailThread): draft is Draft {
  return Boolean(draft && draft.threadId === thread.id && draft.accountId === thread.accountId);
}

export function useAnswerReply(thread: MailThread, message: MailMessage | null, decision: Decision | null) {
  const store = useAppStore();
  const storeRef = useRef(store);
  storeRef.current = store;
  const { accountId, id: threadId } = thread;
  const requests = useMemo(
    () => answerableRequests(thread, message, decision),
    // The thread object is replaced on every sync; only these parts decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accountId, threadId, thread.signals, thread.labelIds, message, decision],
  );
  const key = answerKey(accountId, threadId, message?.id ?? '');
  const state = useAnswers(key);
  const progress = useMemo(() => answerProgress(requests.items, state), [requests, state]);

  /** One click must not answer mail that carries a serious warning. */
  const unsafe = useMemo(
    () => selectThreadSecurityWarnings(store.threadAgentInsights?.securityInsights || []).some(warning => warning.severity === 'danger'),
    [store.threadAgentInsights],
  );
  const draftOpen = belongsTo(store.activeDraft, thread);
  const savedDraft = useMemo(() => findReusableThreadDraft(store.draftsList, accountId, threadId), [store.draftsList, accountId, threadId]);
  const scheduled = useMemo(
    () => store.draftsList.find(draft => draft.accountId === accountId && draft.threadId === threadId && draft.sendAt) ?? null,
    [store.draftsList, accountId, threadId],
  );
  const locked = unsafe || draftOpen || Boolean(savedDraft);

  const alwaysReplyAll = store.settings.compose.alwaysReplyAll;
  const replyAll = alwaysReplyAll || state.replyAll === true;
  const recipients = useMemo(() => (message ? replyRecipients(message, accountId, replyAll) : { to: [], cc: [] }), [accountId, message, replyAll]);
  /** Other people on the message who would only get a reply to all. */
  const others = useMemo(() => {
    if (!message) return 0;
    const count = (list: { to: unknown[]; cc: unknown[] }) => list.to.length + list.cc.length;
    return count(replyRecipients(message, accountId, true)) - count(replyRecipients(message, accountId, false));
  }, [accountId, message]);

  const { compose, profile } = store.settings;
  const preview = useCallback((text: string) => writtenReplyPreviewPlain(text, compose, profile, accountId), [accountId, compose, profile]);
  const body = useMemo(() => {
    const text = message ? buildAnswerReply(message.senderName, requests.items, state.answers) : '';
    return text && protectLastAnswer(text, preview);
  }, [message, preview, requests, state.answers]);

  const answer = useCallback((requestId: string, value: Answer | null) => setAnswer(key, requestId, value), [key]);
  const setReplyAll = useCallback((value: boolean) => updateAnswers(key, current => ({ ...current, replyAll: value })), [key]);
  const setReviewing = useCallback((value: boolean) => updateAnswers(key, current => ({ ...current, reviewing: value })), [key]);
  const reopen = useCallback(() => updateAnswers(key, current => ({ ...current, handedOff: false, reviewing: false })), [key]);

  const discard = useCallback(() => {
    const previous = getAnswers(key);
    if (previous === EMPTY_ANSWERS) return;
    clearAnswers(key);
    emitToast({ type: 'info', message: 'Answers cleared.', actionLabel: 'Undo', onAction: () => updateAnswers(key, () => previous) });
  }, [key]);

  /** Opens the draft this conversation already has; false when there is none. */
  const openExisting = useCallback((): boolean => {
    const current = storeRef.current;
    const active = current.getActiveDraft();
    const existing = belongsTo(active, { accountId, id: threadId } as MailThread) && !active.sendAt
      ? active
      : findReusableThreadDraft(current.draftsList, accountId, threadId);
    if (!existing) return false;
    if (existing !== active) current.setActiveDraft(existing);
    current.setComposeLayout('inline');
    return true;
  }, [accountId, threadId]);

  /** The reviewed answers become the draft. */
  const edit = useCallback(() => {
    if (!message || !body) return;
    if (openExisting()) {
      emitToast({ type: 'info', message: 'This conversation already has a draft. It was opened and your answers were kept.' });
      return;
    }
    if (!storeRef.current.startReplyWithBody(message, body, replyAll)) return;
    updateAnswers(key, current => ({ ...current, handedOff: true, reviewing: false }));
  }, [body, key, message, openExisting, replyAll]);

  return {
    message, requests, state, progress, locked, unsafe, draftOpen, savedDraft, scheduled,
    recipients, others, replyAll, alwaysReplyAll, previewText: body && preview(body),
    started: !state.handedOff && progress.answered + progress.skipped > 0,
    answer, setReplyAll, setReviewing, reopen, discard, edit, openExisting,
  };
}

export type AnswerReply = ReturnType<typeof useAnswerReply>;
