// From something detected in the newest message to a prefilled reply. Nothing
// is sent from here, and a draft that already exists is opened, never replaced.
import { useCallback, useMemo, useRef } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { replyRecipients } from '../../../../../shared/compose';
import { findReusableThreadDraft } from '../../../../../shared/draftLifecycle';
import { selectThreadSecurityWarnings } from '../../threadSecurityWarnings';
import type { Decision, Draft, MailMessage, MailThread } from '../../../../../shared/types';
import { quickReplies, replyWith } from './answers';
import { answerableRequests } from './requests';

export function useQuickReply(thread: MailThread, message: MailMessage | null, decision: Decision | null) {
  const store = useAppStore();
  const storeRef = useRef(store);
  storeRef.current = store;
  const { accountId, id: threadId } = thread;
  const meetingMinutes = store.settings.calendar?.defaultMeetingDurationMinutes || 30;
  const requests = useMemo(
    () => answerableRequests(thread, message, decision, meetingMinutes),
    // The thread object is replaced on every sync; only these parts decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accountId, threadId, thread.signals, thread.labelIds, message, decision, meetingMinutes],
  );
  const slots = useMemo(() => {
    const now = Date.now();
    return requests.slots.filter(slot => slot.start.getTime() > now);
  }, [requests]);

  /** One click must not answer mail that carries a serious warning. */
  const unsafe = useMemo(
    () => selectThreadSecurityWarnings(store.threadAgentInsights?.securityInsights || []).some(warning => warning.severity === 'danger'),
    [store.threadAgentInsights],
  );
  const belongs = useCallback((draft: Draft | null | undefined): draft is Draft => (
    Boolean(draft && draft.threadId === threadId && draft.accountId === accountId)
  ), [accountId, threadId]);
  const draftOpen = belongs(store.activeDraft);
  const savedDraft = useMemo(() => findReusableThreadDraft(store.draftsList, accountId, threadId), [store.draftsList, accountId, threadId]);
  const scheduled = useMemo(
    () => store.draftsList.find(draft => belongs(draft) && draft.sendAt) ?? null,
    [belongs, store.draftsList],
  );
  const locked = unsafe || draftOpen || Boolean(savedDraft);
  const replies = useMemo(
    () => (message && !locked && !scheduled ? quickReplies(message.senderName, { ...requests, slots }) : []),
    [locked, message, requests, scheduled, slots],
  );

  const replyAll = Boolean(store.settings.compose.alwaysReplyAll);
  const recipients = useMemo(() => (message ? replyRecipients(message, accountId, replyAll) : { to: [], cc: [] }), [accountId, message, replyAll]);
  /** Other people on the message who would only get a reply to all. */
  const others = useMemo(() => {
    if (!message || replyAll) return 0;
    const all = replyRecipients(message, accountId, true);
    return Math.max(0, all.to.length + all.cc.length - recipients.to.length - recipients.cc.length);
  }, [accountId, message, recipients, replyAll]);

  /** Opens the draft this conversation already has; false when there is none. */
  const openExisting = useCallback((): boolean => {
    const current = storeRef.current;
    const active = current.getActiveDraft();
    const existing = belongs(active) && !active.sendAt ? active : findReusableThreadDraft(current.draftsList, accountId, threadId);
    if (!existing) return false;
    if (existing !== active) current.setActiveDraft(existing);
    current.setComposeLayout('inline');
    return true;
  }, [accountId, belongs, threadId]);

  /** Opens the editor with `body`. */
  const fill = useCallback((body: string): boolean => {
    if (!message || !body || unsafe) return false;
    if (openExisting()) {
      emitToast({ type: 'info', message: 'This conversation already has a draft. It was opened unchanged.' });
      return false;
    }
    return Boolean(storeRef.current.startReplyWithBody(message, body, replyAll));
  }, [message, openExisting, replyAll, unsafe]);

  const answer = useCallback((text: string) => (message ? fill(replyWith(message.senderName, text)) : false), [fill, message]);

  return { message, requests, slots, replies, locked, unsafe, draftOpen, savedDraft, scheduled, recipients, others, fill, answer, openExisting };
}

export type QuickReplyFlow = ReturnType<typeof useQuickReply>;
