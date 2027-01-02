// Finds how to unsubscribe from the senders of some conversations.
import { parseUnsubscribeCandidate } from '../../../shared/mailSecurity';
import { senderKey, unsubscribeTargetFromCandidate, type UnsubscribeTarget } from '../../../shared/unsubscribeConfirm';
import type { MailMessage, MailThread } from '../../../shared/types';

const PROBE_MESSAGES = 5;

/** One target per sender, read from the newest messages of its conversations. */
export async function findUnsubscribeTargets(
  threads: readonly MailThread[],
  load: (accountId: string, threadId: string) => Promise<MailMessage[]>,
): Promise<UnsubscribeTarget[]> {
  const seen = new Set<string>();
  const targets: UnsubscribeTarget[] = [];
  for (const thread of threads) {
    const key = senderKey(thread.accountId, thread.senderEmail);
    if (seen.has(key)) continue;
    const messages = await load(thread.accountId, thread.id);
    const newestFirst = [...messages].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt)).slice(0, PROBE_MESSAGES);
    for (const message of newestFirst) {
      const target = unsubscribeTargetFromCandidate(parseUnsubscribeCandidate(message));
      if (!target) continue;
      seen.add(key);
      targets.push({
        ...target,
        accountId: thread.accountId,
        threadId: thread.id,
        senderName: target.senderName || thread.senderNames[0] || thread.senderEmail,
        senderEmail: target.senderEmail || thread.senderEmail,
      });
      break;
    }
  }
  return targets;
}
