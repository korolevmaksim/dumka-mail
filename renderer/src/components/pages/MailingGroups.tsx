import { useMemo, useRef, useState } from 'react';
import { Check, Pencil, Plus, SquarePen, Trash2 } from 'lucide-react';
import { contactGroupMembershipCounts, groupRecipients } from '../../../../shared/contacts';
import type { ContactGroup } from '../../../../shared/types';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { Button, Dialog, IconButton } from '../ui';

async function attempt(work: () => Promise<void>, failed: string): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    console.error(failed, error);
    emitToast({ type: 'error', message: failed });
    return false;
  }
}

export function useGroupCounts(): Map<string, number> {
  const { contacts } = useAppStore();
  return useMemo(() => contactGroupMembershipCounts(contacts), [contacts]);
}

export function useEmailGroup() {
  const store = useAppStore();
  return (group: ContactGroup): boolean => {
    const to = groupRecipients(store.contacts, group.id);
    if (to.length === 0) return false;
    if (store.startNewDraft(group.accountId, { to })) return true;
    emitToast({ type: 'error', message: 'Connect an account before composing.' });
    return false;
  };
}

function GroupRow({ group, count, onShow, onClose }: { group: ContactGroup; count: number; onShow: () => void; onClose: () => void }) {
  const store = useAppStore();
  const emailGroup = useEmailGroup();
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [name, setName] = useState(group.name);

  const rename = async () => {
    const next = name.trim();
    if (!next) return;
    if (next === group.name || await attempt(() => store.renameContactGroup(group.id, next, group.accountId), 'Could not rename the group.')) setMode('view');
  };

  if (mode === 'rename') {
    return (
      <form className="ui-row mg-row" onSubmit={event => { event.preventDefault(); void rename(); }}>
        <input autoFocus className="ui-input" aria-label="Group name" value={name} onChange={event => setName(event.target.value)} />
        <IconButton type="submit" icon={Check} label="Save name" disabled={!name.trim()} />
      </form>
    );
  }
  if (mode === 'delete') {
    return (
      <div className="ui-row mg-row">
        <span className="mg-name">Delete “{group.name}”? Its people stay in your contacts.</span>
        <Button size="sm" autoFocus onClick={() => setMode('view')}>Keep</Button>
        <Button size="sm" variant="dangerSolid" onClick={() => void attempt(() => store.deleteContactGroup(group.id, group.accountId), 'Could not delete the group.')}>Delete</Button>
      </div>
    );
  }
  return (
    <div className="ui-row mg-row">
      <button type="button" className="mg-name" title="Show members" onClick={onShow}>
        <b>{group.name}</b><small>{count} {count === 1 ? 'person' : 'people'}</small>
      </button>
      <IconButton icon={SquarePen} label={`Email ${group.name}`} title="Email group" disabled={count === 0} onClick={() => { if (emailGroup(group)) onClose(); }} />
      <IconButton icon={Pencil} label={`Rename ${group.name}`} title="Rename" onClick={() => { setName(group.name); setMode('rename'); }} />
      <IconButton icon={Trash2} label={`Delete ${group.name}`} title="Delete" onClick={() => setMode('delete')} />
    </div>
  );
}

export function MailingGroupsDialog({ accountId, onShow, onClose }: { accountId: string; onShow: (groupId: string) => void; onClose: () => void }) {
  const store = useAppStore();
  const counts = useGroupCounts();
  const [name, setName] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const create = async () => {
    const next = name.trim();
    if (next && await attempt(() => store.saveContactGroup(next, accountId), 'Could not create the group.')) setName('');
  };
  return (
    <Dialog title="Mailing groups" onClose={onClose} initialFocus={input} width={500}>
      <p className="ui-meta mg-intro">Write to several people at once. Add saved contacts to a group from their card.</p>
      <form className="mg-new" onSubmit={event => { event.preventDefault(); void create(); }}>
        <input ref={input} className="ui-input" aria-label="New group name" placeholder="New group" value={name} onChange={event => setName(event.target.value)} />
        <Button type="submit" icon={Plus} disabled={!name.trim()}>Create</Button>
      </form>
      {store.contactGroups.length === 0 ? <p className="ui-meta mg-empty">No groups yet.</p> : (
        <div className="ui-card">
          {store.contactGroups.map(group => (
            <GroupRow key={group.id} group={group} count={counts.get(group.id) ?? group.memberCount} onClose={onClose}
              onShow={() => { onShow(group.id); onClose(); }} />
          ))}
        </div>
      )}
    </Dialog>
  );
}
