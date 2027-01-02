import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, AtSign, CalendarDays, ChevronRight, Inbox, PenLine, Search, Settings2, Shield, Sparkles, Workflow, X, type LucideIcon } from 'lucide-react';
import { consumeRequestedSettingsTarget, subscribeSettingsTargetRequests, type SettingsTarget } from '../../lib/settingsNavigation';
import { useAppStore } from '../../stores/AppStore';
import { SETTINGS_PAGES, accountMatchesSettingsQuery, settingsNavItem, settingsPageInfo, type SettingsPageId } from '../../../../shared/settingsNav';
import { searchSettings } from '../../../../shared/settingsSearch';
import { EmptyState, IconButton } from '../ui';
import { AccountMark, accountKey, connectedAccounts } from './accountActions';
import { AccountSettingsPage } from './AccountSettingsPage';
import { SettingsNavigationContext, type SettingsNavigation, type SettingsReveal } from './settingsContext';
import { SystemLogViewer } from './SystemLogViewer';
import { AccountsPage } from './tabs/AccountProfileTabs';
import { AIPage } from './tabs/AIModelTab';
import { CalendarPage } from './tabs/CalendarSettingsPage';
import { WritingPage } from './tabs/ComposeSettingsTab';
import { GeneralPage } from './tabs/GeneralSettingsTabs';
import { InboxPage } from './tabs/InboxSettingsPage';
import { PrivacyDataPage } from './tabs/PrivacyDataPage';
import { RulesPage } from './tabs/RulesSettingsPage';
import { SettingsCard } from './tabs/SettingsPageParts';
import { useSettingsFocus } from './useSettingsFocus';
import './settings.css';

const ICONS: Record<SettingsPageId, LucideIcon> = {
  general: Settings2, accounts: AtSign, inbox: Inbox, ai: Sparkles, rules: Workflow, writing: PenLine, calendar: CalendarDays, data: Shield,
};

type View = { page: SettingsPageId; accountId?: string; logs?: boolean };

function PageContent({ page }: { page: SettingsPageId }) {
  switch (page) {
    case 'general': return <GeneralPage />;
    case 'accounts': return <AccountsPage />;
    case 'inbox': return <InboxPage />;
    case 'ai': return <AIPage />;
    case 'rules': return <RulesPage />;
    case 'writing': return <WritingPage />;
    case 'calendar': return <CalendarPage />;
    case 'data': return <PrivacyDataPage />;
    default: { const never: never = page; return never; }
  }
}

let revealCount = 0;
const revealOf = (target: string | undefined): SettingsReveal | null => (target ? { target, nonce: ++revealCount } : null);

function resolve(target: SettingsTarget | null): { view: View; reveal: SettingsReveal | null } {
  if (!target) return { view: { page: 'general' }, reveal: null };
  if (target.kind === 'account') return { view: { page: 'accounts', accountId: target.accountId }, reveal: null };
  const item = settingsNavItem(target.tab);
  return { view: { page: item.page }, reveal: revealOf(item.anchor) };
}

function findTarget(root: HTMLElement, target: string): HTMLElement | null {
  const escaped = CSS.escape(target);
  // The last match wins: a part shown twice is looked for in Advanced, where it always is.
  const matches = root.querySelectorAll<HTMLElement>(`[data-settings-anchor="${escaped}"], [data-setting-row="${escaped}"]`);
  return matches[matches.length - 1] ?? null;
}

export function SettingsPanel() {
  const store = useAppStore();
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState(() => resolve(consumeRequestedSettingsTarget()));
  const [query, setQuery] = useState('');
  useSettingsFocus(rootRef);

  useEffect(() => {
    const take = (target: SettingsTarget) => {
      consumeRequestedSettingsTarget();
      setQuery('');
      setState(resolve(target));
    };
    const missed = consumeRequestedSettingsTarget();
    if (missed) take(missed);
    return subscribeSettingsTargetRequests(take);
  }, []);

  const go = useCallback((view: View, target?: string) => {
    setQuery('');
    setState({ view, reveal: revealOf(target) });
  }, []);
  const navigation = useMemo<SettingsNavigation>(() => ({
    reveal: state.reveal,
    openPage: (page, target) => go({ page }, target),
    openAccount: accountId => go({ page: 'accounts', accountId }),
    openLogs: () => go({ page: 'data', logs: true }),
  }), [go, state.reveal]);

  const accounts = connectedAccounts(store.accounts);
  const account = state.view.accountId ? accounts.find(item => accountKey(item) === state.view.accountId) : undefined;
  const { page, logs } = state.view;
  const searching = query.trim().length > 0;
  const results = useMemo(() => searchSettings(query), [query]);
  const foundAccounts = searching ? accounts.filter(item => accountMatchesSettingsQuery(query, item.email, item.displayName)) : [];

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    const reveal = state.reveal;
    if (!reveal) return;
    let frame = 0;
    let tries = 0;
    let marked: HTMLElement | null = null;
    let timer = 0;
    // Collapsed parts open in an effect of their own, so look again for a moment.
    const look = () => {
      const element = findTarget(body, reveal.target);
      if (!element) {
        if (++tries < 20) frame = window.setTimeout(look, 25);
        return;
      }
      element.scrollIntoView({ block: element.hasAttribute('data-setting-row') ? 'center' : 'start' });
      marked = element;
      element.setAttribute('data-settings-revealed', '');
      timer = window.setTimeout(() => element.removeAttribute('data-settings-revealed'), 1600);
    };
    frame = window.setTimeout(look, 0);
    return () => {
      window.clearTimeout(frame);
      window.clearTimeout(timer);
      marked?.removeAttribute('data-settings-revealed');
    };
  }, [state]);

  /** After a jump from search or a sub-page the pressed control is gone; keep focus in the window. */
  const keepFocus = () => window.setTimeout(() => {
    if (!rootRef.current?.contains(document.activeElement) || document.activeElement === searchRef.current) {
      rootRef.current?.focus({ preventScroll: true });
    }
  }, 0);
  const open = (view: View, target?: string) => { go(view, target); keepFocus(); };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      if (results[0]) open({ page: results[0].page }, results[0].target);
      else if (foundAccounts[0]) open({ page: 'accounts', accountId: accountKey(foundAccounts[0]) });
    } else if (event.key === 'ArrowDown' && searching) {
      event.preventDefault();
      bodyRef.current?.querySelector<HTMLElement>('.st-result')?.focus();
    }
  };
  const onResultsKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.st-result'));
    const index = items.findIndex(item => item === document.activeElement);
    event.preventDefault();
    if (event.key === 'ArrowUp' && index <= 0) searchRef.current?.focus();
    else items[Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))]?.focus();
  };

  const counts = new Map<SettingsPageId, number>();
  for (const result of results) counts.set(result.page, (counts.get(result.page) ?? 0) + 1);
  if (foundAccounts.length) counts.set('accounts', (counts.get('accounts') ?? 0) + foundAccounts.length);
  const navPages = searching ? SETTINGS_PAGES.filter(item => counts.has(item.id)) : SETTINGS_PAGES;

  const back = searching ? null : account ? () => open({ page: 'accounts' }) : logs ? () => open({ page: 'data' }, 'logs') : null;
  const title = searching ? 'Results' : account ? account.email : logs ? 'Logs' : settingsPageInfo(page).name;
  const nothing = searching && results.length === 0 && foundAccounts.length === 0;

  return (
    <SettingsNavigationContext.Provider value={navigation}>
      <div ref={rootRef} className="dm-settings st-root st-scope" tabIndex={-1}>
        <nav aria-label="Settings" className="dm-settings-sidebar st-nav">
          <div className="ui-search">
            <Search aria-hidden="true" />
            <input ref={searchRef} type="text" role="searchbox" value={query} onKeyDown={onSearchKey}
              onChange={event => {
                setQuery(event.target.value);
                if (state.reveal) setState({ view: state.view, reveal: null });
              }}
              placeholder="Search settings" aria-label="Search settings" spellCheck={false} />
            {query && <IconButton icon={X} size="sm" label="Clear search" onClick={() => { setQuery(''); searchRef.current?.focus(); }} />}
          </div>
          {nothing && <p className="st-nav-empty">No matching settings</p>}
          {navPages.map(item => {
            const Icon = ICONS[item.id];
            return (
              <button key={item.id} type="button" className="st-nav-row" data-settings-tab={item.tab} data-settings-nav={item.id}
                aria-current={!searching && page === item.id ? 'page' : undefined} onClick={() => go({ page: item.id })}>
                <Icon aria-hidden="true" />
                <span>{item.name}</span>
                {searching && <small>{counts.get(item.id)}</small>}
              </button>
            );
          })}
        </nav>

        <div className="st-main">
          <header className="st-head" data-back={back ? '' : undefined}>
            {back && <IconButton icon={ArrowLeft} label={logs ? 'Back to Privacy & data' : 'Back to accounts'} onClick={back} />}
            <h2 className="ui-title" title={title}>{title}</h2>
            <IconButton icon={X} label="Close settings" onClick={() => store.setSettingsOpen(false)} />
          </header>

          {searching ? (
            <div className="dm-settings-content st-body" ref={bodyRef} key="results" onKeyDown={onResultsKey}>
              {nothing ? (
                <EmptyState icon={Search} title="No settings found">Nothing matches “{query.trim()}”.</EmptyState>
              ) : (
                <div className="st-page">
                  <SettingsCard label="Search results">
                    {results.map(result => {
                      const Icon = ICONS[result.page];
                      const pageName = settingsPageInfo(result.page).name;
                      return (
                        <button key={`${result.page}:${result.target ?? ''}:${result.title}`} type="button" className="st-result" data-settings-result={result.target ?? result.page}
                          onClick={() => open({ page: result.page }, result.target)}>
                          <Icon aria-hidden="true" />
                          <span className="st-row-text">
                            <span className="st-title">{result.title}</span>
                            <span className="st-desc">{result.where === 'Page' ? 'Settings page' : result.where === pageName ? pageName : `${pageName} · ${result.where}`}</span>
                          </span>
                          <ChevronRight aria-hidden="true" />
                        </button>
                      );
                    })}
                    {foundAccounts.map(item => (
                      <button key={item.id} type="button" className="st-result" data-settings-account={accountKey(item)}
                        onClick={() => open({ page: 'accounts', accountId: accountKey(item) })}>
                        <AccountMark account={item} />
                        <span className="st-row-text">
                          <span className="st-title">{item.email}</span>
                          <span className="st-desc">Account settings</span>
                        </span>
                        <ChevronRight aria-hidden="true" />
                      </button>
                    ))}
                  </SettingsCard>
                </div>
              )}
            </div>
          ) : logs && back ? (
            <div className="dm-settings-content st-body" data-fill ref={bodyRef} key="logs">
              <SystemLogViewer onClose={back} />
            </div>
          ) : (
            <div className="dm-settings-content st-body" ref={bodyRef} key="page">
              <section className="st-page" aria-label={title} data-settings-page={page}>
                {account ? <AccountSettingsPage key={account.id} account={account} /> : <PageContent key={page} page={page} />}
              </section>
            </div>
          )}
        </div>
      </div>
    </SettingsNavigationContext.Provider>
  );
}
