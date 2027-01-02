import { useEffect, useMemo, useState } from 'react';
import { Folder, Pencil, Plus, RefreshCw } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { Button, IconButton, Tag } from '../../ui';
import { DeleteButton, LinkButton, Select, TextInput } from '../SettingsControls';
import { countLabel } from '../settingsValues';
import { SettingRow, SettingsBlock, SettingsCard, SettingsEmpty, SettingsGroup } from './SettingsPageParts';
import { emitToast } from '../../../lib/toastBus';
import {
  buildLabelTree,
  composeNestedLabelName,
  flattenLabelTree,
  isDescendantLabel,
  labelDefinitionsForAccount,
  labelDotColor,
  labelLeafName,
  labelParentName,
} from '../../../../../shared/labels';

/** "CATEGORY_PROMOTIONS" → "Promotions". */
function systemLabelName(name: string): string {
  const words = name.replace(/^CATEGORY_/, '').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function LabelsSection() {
  const store = useAppStore();
  const preferredLabelEmail = store.activeAccount && store.activeAccount.id !== 'unified'
    ? store.activeAccount.email
    : store.accounts[0]?.email || '';
  const [selectedLabelEmail, setSelectedLabelEmail] = useState(preferredLabelEmail);
  const [newLabelName, setNewLabelName] = useState('');
  const [newParentName, setNewParentName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingParentName, setEditingParentName] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [labelsSyncing, setLabelsSyncing] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  const accountLabels = useMemo(
    () => labelDefinitionsForAccount(store.labelDefinitions, selectedLabelEmail),
    [selectedLabelEmail, store.labelDefinitions],
  );
  const userLabels = accountLabels.filter(label => label.type !== 'system');
  const systemLabels = accountLabels.filter(label => label.type === 'system');
  const labelTree = useMemo(() => buildLabelTree(userLabels), [userLabels]);
  const flattenedLabels = useMemo(() => flattenLabelTree(labelTree), [labelTree]);
  const selectedAccount = store.accounts.find(account => account.email === selectedLabelEmail) || null;
  const parentOptions = useMemo(() => {
    const editingLabel = editingId ? userLabels.find(label => label.id === editingId) : null;
    return flattenedLabels
      .filter(node => !editingLabel || (node.label?.id !== editingId && !isDescendantLabel(node.fullName, editingLabel.name)))
      .map(node => node.fullName);
  }, [editingId, flattenedLabels, userLabels]);

  useEffect(() => {
    if (!selectedLabelEmail && preferredLabelEmail) {
      setSelectedLabelEmail(preferredLabelEmail);
      return;
    }

    if (
      selectedLabelEmail
      && store.accounts.length > 0
      && !store.accounts.some(account => account.email === selectedLabelEmail)
    ) {
      setSelectedLabelEmail(preferredLabelEmail);
    }
  }, [preferredLabelEmail, selectedLabelEmail, store.accounts]);

  useEffect(() => {
    if (!selectedLabelEmail) return;
    void store.loadLabels(selectedLabelEmail).catch(err => {
      console.error('Label cache load failed:', err);
    });
  }, [selectedLabelEmail, store.loadLabels]);

  useEffect(() => {
    setNewParentName('');
    setEditingId(null);
    setEditingName('');
    setEditingParentName('');
    setPendingDeleteId(null);
    setDeletingId(null);
  }, [selectedLabelEmail]);

  const create = async () => {
    const labelName = composeNestedLabelName(newParentName, newLabelName);
    if (!selectedLabelEmail || !labelName) return;
    try {
      await store.createLabel(labelName, selectedLabelEmail);
      setNewLabelName('');
      emitToast({ type: 'success', message: 'Label created.' });
    } catch (err) {
      console.error('Label create failed:', err);
      emitToast({ type: 'error', message: 'Could not create Gmail label.' });
    }
  };

  const saveEdit = async () => {
    const labelName = composeNestedLabelName(editingParentName, editingName);
    if (!selectedLabelEmail || !editingId || !labelName) return;
    try {
      await store.updateLabel(editingId, { name: labelName }, selectedLabelEmail);
      setEditingId(null);
      setEditingName('');
      setEditingParentName('');
      emitToast({ type: 'success', message: 'Label renamed.' });
    } catch (err) {
      console.error('Label rename failed:', err);
      emitToast({ type: 'error', message: 'Could not rename Gmail label.' });
    }
  };

  const syncSelectedLabels = async () => {
    if (!selectedLabelEmail || labelsSyncing) return;
    setLabelsSyncing(true);
    try {
      await store.syncLabels(selectedLabelEmail);
      emitToast({ type: 'success', message: `Labels synced for ${selectedLabelEmail}.` });
    } catch (err) {
      console.error('Label sync failed:', err);
      emitToast({ type: 'error', message: `Could not sync labels for ${selectedLabelEmail}.` });
    } finally {
      setLabelsSyncing(false);
    }
  };

  const deleteLabel = async (labelId: string) => {
    if (!selectedLabelEmail || deletingId) return;
    setDeletingId(labelId);
    try {
      await store.deleteLabel(labelId, selectedLabelEmail);
      setPendingDeleteId(null);
    } catch (err) {
      console.error('Label delete failed:', err);
      emitToast({ type: 'error', message: 'Could not delete Gmail label.' });
    } finally {
      setDeletingId(null);
    }
  };

  useEscapeLayer(editingId !== null, () => setEditingId(null));
  useEscapeLayer(pendingDeleteId !== null && !deletingId, () => setPendingDeleteId(null));

  const parentChoices = [{ value: '', label: 'Top level' }, ...parentOptions.map(parent => ({ value: parent, label: parent }))];

  return (
    <SettingsGroup title="Labels" anchor="labels" note="Gmail labels for each account. Type Clients/Acme to put one inside another."
      actions={(
        <Button size="sm" variant="ghost" icon={RefreshCw} className={labelsSyncing ? 'st-spin' : undefined}
          disabled={!selectedLabelEmail || labelsSyncing} onClick={() => void syncSelectedLabels()}>
          {labelsSyncing ? 'Syncing…' : 'Sync from Gmail'}
        </Button>
      )}>
      <SettingsCard>
        {!selectedLabelEmail ? <SettingsEmpty>Connect a Gmail account to manage labels.</SettingsEmpty> : (
          <>
            <SettingRow rowKey="labelsAccount" title={store.accounts.length > 1 ? 'Account' : selectedLabelEmail}
              description={selectedAccount ? countLabel(userLabels.length, 'label') : 'Choose a Gmail account'}
              control={store.accounts.length > 1 ? () => (
                <Select aria-label="Gmail account" value={selectedLabelEmail} onChange={setSelectedLabelEmail}
                  options={store.accounts.map(account => ({ value: account.email, label: account.email }))} />
              ) : undefined} />
            <SettingsBlock>
              <form className="st-line" onSubmit={event => { event.preventDefault(); void create(); }}>
                {parentOptions.length > 0 && (
                  <Select aria-label="Put inside" title="Put inside" value={newParentName} options={parentChoices} onChange={setNewParentName} />
                )}
                <TextInput width="grow" aria-label="New label name" value={newLabelName} onChange={setNewLabelName}
                  placeholder={newParentName ? `New label inside ${newParentName}` : 'New label'} />
                <Button type="submit" icon={Plus} disabled={!newLabelName.trim()}>Create</Button>
              </form>
            </SettingsBlock>
            {userLabels.length === 0 ? <SettingsEmpty>No labels of your own yet.</SettingsEmpty> : (
              <div className="st-scroll">
                {flattenedLabels.map(node => {
                  const label = node.label;
                  const editing = Boolean(label && editingId === label.id);
                  const confirming = Boolean(label && pendingDeleteId === label.id);
                  const deleting = Boolean(label && deletingId === label.id);
                  return (
                    <div key={node.fullName} className="st-row" data-compact data-danger={confirming || undefined}
                      style={{ paddingLeft: 14 + node.depth * 20 }}>
                      <div className="st-row-main">
                        <div className="st-row-lead">
                          {label ? <span className="st-dot" style={{ background: labelDotColor(label) }} /> : <Folder aria-hidden="true" />}
                          {editing ? (
                            <div className="st-line st-fill">
                              <Select aria-label="Put inside" value={editingParentName} options={parentChoices} onChange={setEditingParentName} />
                              <TextInput autoFocus width="grow" aria-label="Label name" value={editingName} onChange={setEditingName}
                                onKeyDown={event => { if (event.key === 'Enter') void saveEdit(); }} />
                            </div>
                          ) : <span className="st-path">{node.segment}</span>}
                        </div>
                        <div className="st-ctl">
                          {!label ? <Tag>Folder</Tag> : confirming ? (
                            <div className="st-line" role="group" aria-label={`Confirm deletion of ${label.name}`}>
                              <span className="st-status" data-tone="error">Delete this label?</span>
                              <Button size="sm" autoFocus disabled={deleting} onClick={() => setPendingDeleteId(null)}>Cancel</Button>
                              <Button size="sm" variant="dangerSolid" disabled={deleting} onClick={() => void deleteLabel(label.id)}>
                                {deleting ? 'Deleting…' : 'Delete'}
                              </Button>
                            </div>
                          ) : editing ? (
                            <>
                              <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
                              <Button size="sm" variant="primary" disabled={!editingName.trim()} onClick={() => void saveEdit()}>Save</Button>
                            </>
                          ) : (
                            <>
                              <IconButton icon={Pencil} label={`Rename ${label.name}`} onClick={() => {
                                setPendingDeleteId(null);
                                setEditingId(label.id);
                                setEditingName(labelLeafName(label.name));
                                setEditingParentName(labelParentName(label.name));
                              }} />
                              <DeleteButton label={`Delete ${label.name}`} onClick={() => { setEditingId(null); setPendingDeleteId(label.id); }} />
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {systemLabels.length > 0 && (
              <SettingRow rowKey="systemLabels" title="Gmail’s own labels" compact description={`${countLabel(systemLabels.length, 'label')} that cannot be changed`}
                control={() => <LinkButton aria-expanded={showSystem} onClick={() => setShowSystem(!showSystem)}>{showSystem ? 'Hide' : 'Show'}</LinkButton>}>
                {showSystem && <div className="st-tags">{systemLabels.map(label => <Tag key={label.id}>{systemLabelName(label.name)}</Tag>)}</div>}
              </SettingRow>
            )}
          </>
        )}
      </SettingsCard>
    </SettingsGroup>
  );
}
