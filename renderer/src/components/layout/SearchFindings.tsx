import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { parseSearchQuery } from '../../../../shared/search';
import { labelMatchesSearchQuery } from '../../../../shared/labels';
import type { SearchExcerpt } from '../../../../shared/attachmentShelf';
import type { MailLabelDefinition } from '../../../../shared/types';
import type { VisibleMailResult } from '../../stores/useMailState';
import { askAboutMailbox, resolveAskAccess } from '../../lib/askDumka';
import { messageRequests } from '../reader/reply/requests';
import { useAppStore } from '../../stores/AppStore';
import { requestMessageJump } from '../../lib/messageJump';

async function readExcerpts(result: VisibleMailResult, labels: MailLabelDefinition[]) {
  const { query, matchLists } = result;
  const { label } = parseSearchQuery(query);
  const threads = result.threads.slice(0, 5);
  const groups = await Promise.all([...new Set(threads.map(t => t.accountId))].map(accountId => {
    const threadIds = threads.filter(t => t.accountId === accountId).map(t => t.id);
    const messageIds = matchLists.filter(list => list.accountId === accountId)
      .flatMap(list => list.entries.filter(m => threadIds.includes(m.threadId)).map(m => m.messageId));
    const labelIds = label ? labels.filter(l => l.accountId === accountId && labelMatchesSearchQuery(l.id, label, [l])).map(l => l.id) : [];
    return window.electronAPI.searchExcerpts({ accountId, threadIds, query, messageIds, labelIds });
  }));
  return groups.flat();
}

export function SearchFindings() {
  const store = useAppStore();
  const { visibleMailResult: result, labelDefinitions, mailboxListStatus } = store;
  const [requestsOnly, setRequestsOnly] = useState(false);
  const [sources, setSources] = useState<{ forResult: VisibleMailResult; excerpts: SearchExcerpt[] }>();
  useEffect(() => {
    setRequestsOnly(false);
    if (!result?.threads.length || mailboxListStatus !== 'ready') return;
    let active = true;
    const timer = window.setTimeout(() => {
      readExcerpts(result, labelDefinitions).then(excerpts => {
        if (active) setSources({ forResult: result, excerpts });
      }).catch(error => {
        if (active) console.error('Could not read local excerpts', error);
      });
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [result, labelDefinitions, mailboxListStatus]);

  if (!result || mailboxListStatus !== 'ready') return <div className="flex-1 bg-[var(--panel-bg)]" />;
  const access = resolveAskAccess(store);
  const previews = result.threads.slice(0, 5).map(thread => {
    const source = sources?.forResult === result ? sources.excerpts.find(
      m => m.threadId === thread.id && m.accountId === thread.accountId,
    ) : undefined;
    const questions = source && source.senderEmail.toLowerCase() !== source.accountId.toLowerCase()
      ? messageRequests({ ...source, id: source.messageId, bodyPlain: source.snippet }).items
      : [];
    return { source, thread, questions };
  });
  const requests = previews.filter(row => row.questions.length);
  const showRequests = requestsOnly && requests.length > 0;
  return (
    <section className="harbor-findings" aria-label="Search highlights">
      <h2>{previews.length ? 'From the results' : 'No matches'}</h2>
      <p>{previews.length ? 'Local previews from the top matches' : 'Try a different sender or remove a filter.'}</p>
      {previews.length > 0 && <div className="harbor-result-tools">
        {requests.length > 0 && <>
          <button aria-pressed={!showRequests} onClick={() => setRequestsOnly(false)}>All {previews.length}</button>
          <button aria-pressed={showRequests} onClick={() => setRequestsOnly(true)}>With requests {requests.length}</button>
        </>}
        <button disabled={store.aiPanelLoading} onClick={() => {
          if (access.status !== 'ready') store.setAiPanelOpen(true);
          else askAboutMailbox(`Find mail matching "${result.query}". What was requested and by when? Cite the messages and flag any uncertainty.`);
        }}>{access.status === 'ready' ? 'Ask about requests' : 'Review AI access'} <ArrowUpRight size={14} /></button>
      </div>}
      {(showRequests ? requests : previews).map(({ thread, source, questions }) => {
        return <button className="harbor-source" key={JSON.stringify([thread.accountId, thread.id])} onClick={() => {
          if (source) requestMessageJump(source);
          void store.openThread(thread);
        }}>
          <strong>{thread.subject || '(no subject)'}<ArrowUpRight size={16} /></strong>
          <span>{questions.length ? questions.map(item => item.quote).join(' ') : source ? source.snippet : thread.snippet}</span>
          <small>{source ? source.senderName || source.senderEmail : 'Conversation preview'}
            {' · '}{new Date(source ? source.receivedAt : thread.lastMessageAt).toLocaleDateString()}
            {store.activeAccount?.id === 'unified' && ' · ' + thread.accountId}
          </small>
        </button>;
      })}
    </section>
  );
}
