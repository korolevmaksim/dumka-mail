import { Search, SearchX, Sparkles, Tag } from 'lucide-react';
import { conversationsLabel } from '../../../../shared/inboxSections';
import { browsedLabel } from '../../../../shared/labels';
import { parseSearchQuery } from '../../../../shared/search';
import { firstListedThread } from '../../lib/inboxListItems';
import { useAppStore } from '../../stores/AppStore';
import { askAboutMailboxText, canAskAboutMailbox } from '../mailbox/ReadingAreaPanes';
import { Button, EmptyState } from '../ui';
import '../mailbox/mailbox.css';

/** The reading pane while search results are listed and none is open. */
export function SearchFindings() {
  const store = useAppStore();
  const result = store.visibleMailResult;
  if (!result || store.mailboxListStatus !== 'ready') return <div className="ml-idle" aria-hidden="true" />;
  const query = result.query || store.searchQuery.trim();
  const label = browsedLabel(parseSearchQuery(query), store.labelDefinitions);
  const count = store.listedThreads.length;
  const first = firstListedThread(store.mailboxListItems);
  const canAsk = canAskAboutMailbox(store);
  const topic = label ? label.name : query;
  const ask = canAsk && (
    <Button variant="ai" icon={Sparkles} className="ml-ask" disabled={store.aiPanelLoading}
      onClick={() => askAboutMailboxText(store, `Find mail matching: ${query}`)}>
      <span>Ask Dumka about “{topic}”</span>
    </Button>
  );
  const open = first && <Button onClick={() => void store.openThread(first)}>Open first</Button>;

  return (
    <section className="ml-idle" aria-label="Search overview" data-search-idle>
      {label ? (
        <EmptyState icon={Tag} title={count > 0 ? `${conversationsLabel(count)} in ${label.name}` : label.name} actions={count > 0 && <>{open}{ask}</>}>
          {count > 0 ? 'Choose a conversation from the list.' : 'Nothing to show for this label.'}
        </EmptyState>
      ) : (
        <EmptyState icon={count > 0 ? Search : SearchX} title={count > 0 ? `${conversationsLabel(count)} found` : 'No matches'}
          actions={<>
            {open}{ask}
            {canAsk && count > 0 && (
              <Button variant="ghost" icon={Sparkles} disabled={store.aiPanelLoading}
                onClick={() => askAboutMailboxText(store, `Find mail matching "${query}". What was requested and by when? Cite the messages and flag any uncertainty.`)}>
                What was requested?
              </Button>
            )}
          </>}>
          {count > 0 ? 'Choose a conversation from the list.' : 'Try fewer words or remove a filter.'}
        </EmptyState>
      )}
    </section>
  );
}
