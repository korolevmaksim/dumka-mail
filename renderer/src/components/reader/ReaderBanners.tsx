// What the open conversation is waiting for, or what kind of mail it is.
import { useState } from 'react';
import { Clock, Hourglass, MailX, Reply, ShieldAlert, Sparkles } from 'lucide-react';
import { formatDateTime, formatTime, formatWeekdayDay } from '../../../../shared/dateFormat';
import { isSecurityDecision } from '../../../../shared/inboxGroups';
import { laterTimeFor } from '../../../../shared/inboxSections';
import { hasFutureReminder, threadHasLabel } from '../../../../shared/mailboxView';
import type { MailThread, ThreadDecision } from '../../../../shared/types';
import type { UnsubscribeTarget } from '../../../../shared/unsubscribeConfirm';
import { useAppStore } from '../../stores/AppStore';
import { stopWaiting, type WaitingInfo } from '../../lib/waiting';
import { Banner, Button } from '../ui';

interface ReaderBannersProps {
  thread: MailThread;
  decision: ThreadDecision;
  waiting: WaitingInfo | null;
  /** Who the reply is awaited from. */
  waitingFor: string;
  followUpWithAI: boolean;
  /** Absent while there is nothing to reply to. */
  onFollowUp?: () => void;
  followUpBusy?: boolean;
  unsubscribe: UnsubscribeTarget | null;
  onUnsubscribe: (target: UnsubscribeTarget) => void;
  onArchive: () => void;
}

export function snoozeSuggestion(at: Date, now: Date = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (at.toDateString() === now.toDateString()) return `today, ${formatTime(at)}`;
  if (at.toDateString() === tomorrow.toDateString()) return `tomorrow, ${formatTime(at)}`;
  return `${formatWeekdayDay(at, now)}, ${formatTime(at)}`;
}

export function ReaderBanners({
  thread, decision, waiting, waitingFor, followUpWithAI, onFollowUp, followUpBusy, unsubscribe, onUnsubscribe, onArchive,
}: ReaderBannersProps) {
  const store = useAppStore();
  const [busy, setBusy] = useState(false);
  const inInbox = threadHasLabel(thread, 'INBOX');
  const discarded = threadHasLabel(thread, 'SPAM') || threadHasLabel(thread, 'TRASH');
  const security = !discarded && !thread.signals?.fromUser && isSecurityDecision(thread, decision);
  const later = inInbox && decision.decision === 'later' && !hasFutureReminder(thread) ? laterTimeFor(decision) : null;
  const list = !discarded ? unsubscribe : null;
  if (!waiting && !security && !later && !list) return null;

  const once = (task: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    void task().finally(() => setBusy(false));
  };

  return (
    <div className="reader-banners print-hidden" data-email-search-skip="">
      {waiting && (
        <div data-reader-banner="waiting">
          <Banner tone="warning" icon={Hourglass} actions={<>
            <Button size="sm" disabled={busy} onClick={() => once(() => stopWaiting(store, thread, waiting))}>Stop waiting</Button>
            {onFollowUp && (
              <Button size="sm" variant="primary" icon={followUpWithAI ? Sparkles : Reply} disabled={followUpBusy} onClick={onFollowUp}
                title={followUpWithAI ? 'Draft a follow-up with AI. Nothing is sent until you send it.' : 'Open a follow-up reply'}>
                Follow up
              </Button>
            )}
          </>}>
            No reply{waitingFor && ` from ${waitingFor}`}{waiting.days > 0 ? <> for <strong>{waiting.label}</strong></> : ' yet'}
            {waiting.remindAt && <span className="reader-banner-aside"> · Reminder {formatDateTime(waiting.remindAt)}</span>}
          </Banner>
        </div>
      )}
      {security && (
        <div data-reader-banner="security">
          <Banner tone="danger" icon={ShieldAlert} actions={inInbox && <Button size="sm" onClick={onArchive}>Archive</Button>}>
            Security notice. Check that this activity was yours.
          </Banner>
        </div>
      )}
      {later && (
        <div data-reader-banner="later">
          <Banner icon={decision.source === 'model' ? Sparkles : Clock} className={decision.source === 'model' ? 'reader-banner-ai' : undefined}
            actions={<Button size="sm" disabled={busy} onClick={() => once(() => store.snoozeThread(thread, laterTimeFor(decision)))}>
              Snooze until {snoozeSuggestion(later)}
            </Button>}>
            This can probably wait.
          </Banner>
        </div>
      )}
      {list && (
        <div data-reader-banner="list">
          <Banner icon={MailX} actions={
            <Button size="sm" title="Unsubscribe (asks for confirmation)" onClick={() => onUnsubscribe(list)}>Unsubscribe</Button>
          }>
            Mailing list from {list.senderName || list.senderEmail}
          </Banner>
        </div>
      )}
    </div>
  );
}
