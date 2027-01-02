// What the rows of the current list need beyond their own conversation.
import { useEffect, useMemo, useState } from 'react';
import { buildAccountTags, type AccountTag } from '../../../../shared/accountTags';
import type { SearchExcerpt } from '../../../../shared/attachmentShelf';
import type { DecisionEntry } from '../../../../shared/decision';
import { threadEntryKey } from '../../../../shared/inboxSections';
import { browsableLabels, browsedLabel, labelDotColor, labelLeafName, labelMatchesSearchQuery } from '../../../../shared/labels';
import { DUMKA_MUTED_LABEL_NAME } from '../../../../shared/mailboxView';
import { parseSearchQuery } from '../../../../shared/search';
import type { MailLabelDefinition, MailThread } from '../../../../shared/types';
import { useRowInvites } from '../../lib/rowInvites';
import type { useAppStore } from '../../stores/AppStore';
import type { VisibleMailResult } from '../../stores/useMailState';
import type { RowLabelMark } from '../ThreadRow';

type Store = ReturnType<typeof useAppStore>;

const NO_ENTRIES: DecisionEntry[] = [];
const NO_EXCERPTS: ReadonlyMap<string, SearchExcerpt> = new Map();
/** The most conversations one excerpt request may ask about. */
const EXCERPT_ROWS = 5;

async function readExcerpts(result: VisibleMailResult, labels: MailLabelDefinition[]): Promise<SearchExcerpt[]> {
  const { query, matchLists } = result;
  const { label } = parseSearchQuery(query);
  const threads = result.threads.slice(0, EXCERPT_ROWS);
  const groups = await Promise.all([...new Set(threads.map(thread => thread.accountId))].map(accountId => {
    const threadIds = threads.filter(thread => thread.accountId === accountId).map(thread => thread.id);
    const messageIds = matchLists.filter(list => list.accountId === accountId)
      .flatMap(list => list.entries.filter(match => threadIds.includes(match.threadId)).map(match => match.messageId));
    const labelIds = label ? labels.filter(l => l.accountId === accountId && labelMatchesSearchQuery(l.id, label, [l])).map(l => l.id) : [];
    return window.electronAPI.searchExcerpts({ accountId, threadIds, query, messageIds, labelIds });
  }));
  return groups.flat();
}

/** The matching message of the top results. */
function useSearchExcerpts(result: VisibleMailResult | null, labels: MailLabelDefinition[], enabled: boolean) {
  const [found, setFound] = useState<{ query: string; excerpts: ReadonlyMap<string, SearchExcerpt> } | null>(null);
  const query = enabled && result ? result.query : '';
  useEffect(() => {
    if (!query || !result?.threads.length) return;
    let active = true;
    const timer = window.setTimeout(() => {
      readExcerpts(result, labels).then(excerpts => {
        if (active) setFound({ query, excerpts: new Map(excerpts.map(e => [threadEntryKey({ accountId: e.accountId, id: e.threadId }), e])) });
      }).catch(error => { if (active) console.error('Could not read search excerpts:', error); });
    }, 100);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, result, labels]);
  return query && found?.query === query ? found.excerpts : NO_EXCERPTS;
}

export function useRowContext(store: Store) {
  const { accounts, labelDefinitions, draftsList, searchQuery } = store;
  const unified = store.activeAccount?.id === 'unified';
  const accountNames = useMemo(() => new Map(accounts.map(account => [account.email, account.displayName] as const)), [accounts]);
  // Rows carry an account marker only where accounts are mixed.
  const accountTags = useMemo(
    () => (unified ? buildAccountTags(accounts.map(account => account.email)) : new Map<string, AccountTag>()),
    [accounts, unified],
  );
  const drafted = useMemo(() => new Set(draftsList.flatMap(draft => (
    draft.threadId ? [threadEntryKey({ accountId: draft.accountId, id: draft.threadId })] : []))), [draftsList]);

  const parsed = useMemo(() => parseSearchQuery(searchQuery), [searchQuery]);
  const browsed = useMemo(() => browsedLabel(parsed, labelDefinitions), [parsed, labelDefinitions]);
  const labels = useMemo(() => {
    const map = new Map<string, MailLabelDefinition>();
    for (const label of browsableLabels(labelDefinitions, DUMKA_MUTED_LABEL_NAME)) {
      if (label !== browsed) map.set(threadEntryKey(label), label);
    }
    return map;
  }, [labelDefinitions, browsed]);
  const labelOf = (thread: MailThread): RowLabelMark | null => {
    if (labels.size === 0) return null;
    const own = thread.labelIds.flatMap(id => labels.get(threadEntryKey({ accountId: thread.accountId, id })) || []);
    if (own.length === 0) return null;
    return { name: labelLeafName(own[0].name), color: labelDotColor(own[0]), title: own.map(label => label.name).join(', ') };
  };

  const invites = useRowInvites(store.decisionSections.find(section => section.decision === 'event')?.entries || NO_ENTRIES);
  const excerpts = useSearchExcerpts(store.visibleMailResult, labelDefinitions, parsed.textTerms.length > 0 && store.mailboxListStatus === 'ready');
  return { accountNames, accountTags, drafted, labelOf, invites, excerpts, terms: parsed.textTerms, browsed };
}
