import { useEffect, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { contactListFieldToText, contactTextToList, toggledContactGroupIds } from '../../../../shared/contacts';
import type { ContactCard as Contact } from '../../../../shared/types';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { Button, Dialog } from '../ui';

type SaveContact = (patch: Partial<Contact>) => Promise<void>;

function useSaveContact(contact: Contact): SaveContact {
  const store = useAppStore();
  return async patch => {
    try {
      await store.updateContactLocal(contact.id, patch, contact.accountId);
    } catch (error) {
      console.error('Could not save the contact:', error);
      emitToast({ type: 'error', message: 'Could not save this contact.' });
      throw error;
    }
  };
}

const NOTE_DELAY_MS = 700;

/** Saved while typing, on leaving the field and when the card goes away. */
export function ContactNote({ contact }: { contact: Contact }) {
  const save = useSaveContact(contact);
  const [text, setText] = useState(contact.notes || '');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const pending = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const saveRef = useRef(save);
  saveRef.current = save;

  const flush = useRef(() => {
    window.clearTimeout(timer.current);
    const notes = pending.current;
    if (notes === null) return;
    pending.current = null;
    setStatus('saving');
    saveRef.current({ notes }).then(() => setStatus('saved'), () => {
      pending.current ??= notes;
      setStatus('failed');
    });
  }).current;
  useEffect(() => flush, [flush]);

  return (
    <section>
      <h3 className="ui-label">
        <span className="flex-1">Private note</span>
        <span className="cc-saved" role="status">{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'failed' ? 'Not saved' : ''}</span>
      </h3>
      <textarea className="ui-input cc-note" rows={3} value={text} placeholder="Only visible to you" aria-label="Private note"
        onChange={event => {
          setText(event.target.value);
          pending.current = event.target.value;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(flush, NOTE_DELAY_MS);
        }}
        onBlur={flush} />
    </section>
  );
}

export function ContactGroups({ contact, onCreate }: { contact: Contact; onCreate?: () => void }) {
  const store = useAppStore();
  const save = useSaveContact(contact);
  const groups = store.contactGroups.filter(group => group.accountId === contact.accountId);
  if (groups.length === 0 && !onCreate) return null;
  return (
    <section>
      <h3 className="ui-label">Mailing groups</h3>
      <div className="cc-chips">
        {groups.map(group => {
          const member = contact.groupIds.includes(group.id);
          return (
            <button key={group.id} type="button" className="ui-chip" aria-pressed={member} title={`${member ? 'Remove from' : 'Add to'} ${group.name}`}
              onClick={() => { save({ groupIds: toggledContactGroupIds(contact.groupIds, group.id) }).catch(() => undefined); }}>
              {member && <Check aria-hidden="true" />}<span className="truncate">{group.name}</span>
            </button>
          );
        })}
        {onCreate && <button type="button" className="ui-chip" onClick={onCreate}><Plus aria-hidden="true" />{groups.length ? 'Manage' : 'New group'}</button>}
      </div>
    </section>
  );
}

export function EditContactDialog({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  const save = useSaveContact(contact);
  const [name, setName] = useState(contact.displayName);
  const [phones, setPhones] = useState(contactListFieldToText(contact.phoneNumbers));
  const [work, setWork] = useState(contactListFieldToText(contact.organizations));
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const submit = async () => {
    setBusy(true);
    try {
      await save({
        displayName: name.trim() || contact.email,
        phoneNumbers: contactTextToList(phones),
        organizations: contactTextToList(work),
      });
      onClose();
    } catch {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Edit contact" onClose={onClose} initialFocus={first} footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={busy} onClick={() => void submit()}>Save</Button>
    </>}>
      <form className="cc-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label><span className="ui-label">Name</span>
          <input ref={first} className="ui-input" value={name} onChange={event => setName(event.target.value)} /></label>
        <label><span className="ui-label">Work</span>
          <textarea className="ui-input" rows={2} value={work} placeholder="Role or company, one per line" onChange={event => setWork(event.target.value)} /></label>
        <label><span className="ui-label">Phone numbers</span>
          <textarea className="ui-input" rows={2} value={phones} placeholder="One per line" onChange={event => setPhones(event.target.value)} /></label>
        <p className="ui-meta">Changes stay on this Mac. Google Contacts is not changed.</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
