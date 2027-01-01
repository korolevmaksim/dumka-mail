import { parseMailActionPayload } from '../../../shared/mailActionFeedback';
import { ACTION_KIND_META, type MailActionLog } from '../../../shared/types';

export function describeActivity(entry: MailActionLog, now: number) {
  const payload = parseMailActionPayload(entry.payloadJson);
  const provenance = payload.provenance;
  const origin = provenance && typeof provenance === 'object' && 'origin' in provenance ? provenance.origin : null;
  const actor = origin === 'senderRule' ? 'Sender rule' : origin === 'aiAssistant' ? 'AI suggestion'
    : payload.auto === true ? 'Automatic' : payload.undo === true ? 'Undo' : '';
  const pending = entry.status === 'pending_sync';
  const deferred = pending && entry.kind === 'send' && typeof payload.sendAt === 'string'
    && Date.parse(payload.sendAt) > now;
  const status = deferred ? payload.undoSend === true ? 'Undo window' : 'Scheduled'
    : pending ? 'Waiting for Gmail' : entry.status === 'completed' ? 'Completed'
    : entry.status === 'failed' ? 'Stopped' : entry.status === 'queued' ? 'Queued' : 'In progress';
  return {
    actor, status, waiting: pending && !deferred,
    date: deferred ? String(payload.sendAt) : entry.createdAt,
    title: entry.status === 'completed' ? ACTION_KIND_META[entry.kind]?.title || entry.kind
      : entry.kind.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase()),
  };
}
