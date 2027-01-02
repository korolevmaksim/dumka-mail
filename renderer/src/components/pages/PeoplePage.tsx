import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ContactRound, RefreshCw, Search, SquarePen, Users, X } from 'lucide-react';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { addressKey, findPerson, listPeople, searchPeople, type Person } from '../../lib/people';
import { useShellState } from '../../lib/shellState';
import { useAppStore } from '../../stores/AppStore';
import { ContactCard, PersonAvatar } from '../panel/ContactCard';
import { contactsOf, useCorrespondents } from '../panel/usePeople';
import { Button, EmptyState, IconButton } from '../ui';
import { MailingGroupsDialog, useEmailGroup, useGroupCounts } from './MailingGroups';
import { useContactsSync } from './useContactsSync';
import './pages.css';

const PAGE = 100;

export function PeoplePage() {
  const store = useAppStore();
  const requested = useShellState(state => state.pageContact);
  const sync = useContactsSync();
  const index = useCorrespondents();
  const counts = useGroupCounts();
  const emailGroup = useEmailGroup();
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(requested ? addressKey(requested.email) : null);
  const [limit, setLimit] = useState(PAGE);
  const [managing, setManaging] = useState(false);
  const [searching, setSearching] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  const [followed, setFollowed] = useState(requested);
  if (followed !== requested) {
    setFollowed(requested);
    if (requested) { setSelected(addressKey(requested.email)); setQuery(''); setGroupId(null); }
  }

  const contacts = useMemo(() => contactsOf(store.contacts, sync.accountId), [store.contacts, sync.accountId]);
  const people = useMemo(() => listPeople(contacts, index, store.accounts), [contacts, index, store.accounts]);
  const group = store.contactGroups.find(item => item.id === groupId) ?? null;
  const found = useMemo(() => searchPeople(people, query, group?.id ?? null), [people, query, group?.id]);
  const asked = requested && selected === addressKey(requested.email) && !query && !group ? requested : null;
  const current: Person | null = found.find(person => person.key === selected)
    ?? (asked ? findPerson(asked, contacts, index) : found[0] ?? null);
  const currentRef = useMemo(() => (current ? { email: current.email, name: current.name, accountId: current.accountId } : null), [current]);

  useEscapeLayer(searching && query !== '', () => setQuery(''));
  useEffect(() => setLimit(PAGE), [query, groupId]);

  const onListKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const at = found.findIndex(person => person.key === current?.key);
    const next = found[Math.max(0, Math.min(found.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))];
    if (!next) return;
    event.preventDefault();
    if (at + 2 >= limit) setLimit(limit + PAGE);
    setSelected(next.key);
    requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>('[aria-current="true"]');
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    });
  };

  const rows = found.slice(0, limit);
  const tabStop = rows.some(person => person.key === current?.key) ? current?.key : rows[0]?.key;
  const loading = store.mailboxListStatus === 'loading' && people.length === 0;
  const several = store.accounts.length > 1;

  return (
    <div className="pp" data-people-page>
      <section className="pp-list" aria-label="People">
        <div className="shell-search">
          <label className="ui-search">
            <Search aria-hidden="true" />
            <input type="text" value={query} placeholder="Search people" aria-label="Search people"
              onChange={event => setQuery(event.target.value)} onFocus={() => setSearching(true)} onBlur={() => setSearching(false)}
              onKeyDown={event => { if (event.key === 'ArrowDown') onListKey(event); }} />
            {query && <IconButton size="sm" icon={X} label="Clear search" onClick={() => setQuery('')} />}
          </label>
        </div>
        <header className="pp-head">
          <h1 className="ui-title">People</h1>
          <span className="ui-meta flex-1">{loading ? '' : found.length}</span>
          {sync.enabled && <IconButton icon={RefreshCw} label="Sync Google Contacts" title={`Sync Google Contacts of ${sync.accountId}`}
            className={sync.busy ? 'pp-busy' : undefined} disabled={sync.busy} onClick={() => void sync.sync()} />}
          <IconButton icon={Users} label="Mailing groups" onClick={() => setManaging(true)} />
        </header>
        {store.contactGroups.length > 0 && (
          <div className="pp-groups" role="group" aria-label="Filter by mailing group">
            <button type="button" className="ui-chip" aria-pressed={!group} onClick={() => setGroupId(null)}>Everyone</button>
            {store.contactGroups.map(item => (
              <button key={item.id} type="button" className="ui-chip" aria-pressed={group?.id === item.id} onClick={() => setGroupId(group?.id === item.id ? null : item.id)}>
                <span className="truncate">{item.name}</span><span className="cc-count">{counts.get(item.id) ?? 0}</span>
              </button>
            ))}
          </div>
        )}
        {group && (counts.get(group.id) ?? 0) > 0 && (
          <div className="pp-group-action"><Button size="sm" icon={SquarePen} onClick={() => emailGroup(group)}><span className="truncate">Email {group.name}</span></Button></div>
        )}
        <div className="pp-rows" ref={list} onKeyDown={onListKey}>
          {rows.map(person => {
            const on = person.key === current?.key;
            return (
              <button key={person.key} type="button" className="pp-row" aria-current={on || undefined} tabIndex={person.key === tabStop ? 0 : -1}
                onClick={() => setSelected(person.key)}>
                <PersonAvatar person={person} size={32} />
                <span className="sp-item-text">
                  <b>{person.name}</b>
                  {(person.contact?.organizations.length || person.name !== person.email)
                    ? <small>{person.contact?.organizations.join(' · ') || person.email}</small> : null}
                </span>
              </button>
            );
          })}
          {found.length > limit && <Button variant="ghost" size="sm" className="pp-more" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
        </div>
        {sync.enabled === false && (
          <div className="pp-connect">
            <p className="ui-meta">Connect Google Contacts{several ? ` for ${sync.accountId}` : ''} to add saved contacts, notes and groups.</p>
            <Button size="sm" icon={ContactRound} disabled={sync.busy} onClick={() => void sync.connect()}>{sync.busy ? 'Connecting…' : 'Connect contacts'}</Button>
          </div>
        )}
      </section>
      <section className="pp-detail" aria-label="Contact details">
        {current && currentRef ? (
          <ContactCard key={current.key} contact={currentRef} person={current} wide onManageGroups={() => setManaging(true)} />
        ) : loading ? null : store.mailboxListStatus === 'failed' && people.length === 0 ? (
          <EmptyState icon={Users} title="Could not load your mail" actions={<Button onClick={store.retryMailboxLoad}>Try again</Button>} />
        ) : query ? (
          <EmptyState icon={Search} title="No one found">Nobody matches “{query.trim()}”.</EmptyState>
        ) : group ? (
          <EmptyState icon={Users} title="This group is empty">Open a saved contact and add them to {group.name}.</EmptyState>
        ) : (
          <EmptyState icon={Users} title="No people yet">People you write with appear here.</EmptyState>
        )}
      </section>
      {managing && <MailingGroupsDialog accountId={sync.accountId} onShow={id => { setQuery(''); setGroupId(id); }} onClose={() => setManaging(false)} />}
    </div>
  );
}
