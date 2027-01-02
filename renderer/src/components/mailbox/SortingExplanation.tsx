import { RotateCcw } from 'lucide-react';
import { INBOX_GROUPS, INBOX_GROUP_HINTS, INBOX_GROUP_LABELS } from '../../../../shared/inboxGroups';
import { requestSettingsTab } from '../../lib/settingsNavigation';
import { useAppStore } from '../../stores/AppStore';
import { retryModel } from '../../stores/useAgentPrep';
import { Button, Dialog } from '../ui';
import { INBOX_GROUP_ICONS } from './mailboxIcons';
import './mailbox.css';

export function SortingExplanation({ onClose }: { onClose: () => void }) {
  const store = useAppStore();
  return (
    <Dialog title="How your inbox is sorted" onClose={onClose} footer={<>
      {store.modelSortingPaused && <Button icon={RotateCcw} onClick={() => retryModel()}>Retry AI</Button>}
      <Button onClick={() => { onClose(); requestSettingsTab('ai'); store.setSettingsOpen(true); }}>AI settings</Button>
      <Button variant="primary" onClick={onClose}>Done</Button>
    </>}>
      <div className="ml-dialog-text" data-section-why-panel>
        <ul className="ml-dialog-groups">
          {INBOX_GROUPS.map(group => {
            const Icon = INBOX_GROUP_ICONS[group];
            return <li key={group}><Icon aria-hidden="true" /><span><strong>{INBOX_GROUP_LABELS[group]}</strong><br />{INBOX_GROUP_HINTS[group]}</span></li>;
          })}
        </ul>
        <p>
          {store.modelSortingPaused
            ? 'AI did not answer, so rules on this computer sort your inbox for now. Nothing in your mail changed.'
            : store.hasModel
              ? 'Rules on this computer sort first. AI then refines the groups and explains why. Your own moves always win.'
              : 'Rules on this computer sort your inbox. Background AI sorting is off or not set up.'}
        </p>
        <p>Mail from people, invitations and security notices is never archived together with a group. To move a conversation, choose Move to group in its menu.</p>
      </div>
    </Dialog>
  );
}
