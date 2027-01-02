import { Archive, Settings2 } from 'lucide-react';
import { groupLabelForDecision } from '../../../../shared/inboxGroups';
import { senderSectionCreatedMessage } from '../../../../shared/senderSections';
import type { SenderSectionTarget } from '../../../../shared/types';
import type { Person } from '../../lib/people';
import { senderSorting } from '../../lib/senderSorting';
import { emitToast } from '../../lib/toastBus';
import { useAppStore } from '../../stores/AppStore';
import { MenuItem, MenuLabel, MenuSeparator, Popover, usePopover } from '../ui';
import { openSettings } from './panelNavigation';

const TARGETS: readonly SenderSectionTarget[] = ['people', 'automated', 'clear'];

export function ContactSorting({ person }: { person: Person }) {
  const store = useAppStore();
  const menu = usePopover();
  const sorting = senderSorting(store.settings, person.accountId, person.email, person.threads);
  const { sample, section } = sorting;
  const rules = () => { menu.close(); openSettings(store, { tab: 'rules' }); };

  const choose = async (target: SenderSectionTarget) => {
    menu.close();
    if (sample && await store.alwaysSortSender(sample, target)) {
      emitToast({ type: 'success', message: senderSectionCreatedMessage(person.name, target) });
    }
  };
  const clear = async () => {
    menu.close();
    if (!section) return;
    try {
      await store.removeSenderSection(person.accountId, section.id);
    } catch (error) {
      console.error('Could not remove the sender choice:', error);
      emitToast({ type: 'error', message: 'Could not change sorting for this sender.' });
    }
  };
  const current = section ? groupLabelForDecision(section.section) : null;

  return (
    <section>
      <h3 className="ui-label">Sorting</h3>
      <div className="cc-sorting">
        <span>{sorting.text}</span>
        {sample ? (
          <button type="button" className="ui-link" aria-haspopup="menu" {...menu.triggerProps}>{sorting.custom ? 'Change' : 'Add rule'}</button>
        ) : (
          <button type="button" className="ui-link" onClick={rules}>{sorting.custom ? 'Edit rule' : 'Rules'}</button>
        )}
      </div>
      {menu.anchor && sample && (
        <Popover anchor={menu.anchor} onClose={menu.close} label="Sorting for this sender" align="end" width={250} menu>
          <MenuLabel>Always sort this sender into</MenuLabel>
          {section && <MenuItem checked={false} onSelect={() => void clear()}>Automatic</MenuItem>}
          {TARGETS.map(target => (
            <MenuItem key={target} checked={current === groupLabelForDecision(target)} onSelect={() => void choose(target)}>
              {groupLabelForDecision(target)}
            </MenuItem>
          ))}
          {store.senderRuleMenuState(sample) === 'available' && (
            <MenuItem icon={Archive} onSelect={() => { menu.close(); store.requestSenderRule(sample); }}>Archive on arrival…</MenuItem>
          )}
          <MenuSeparator />
          <MenuItem icon={Settings2} onSelect={rules}>Manage rules</MenuItem>
        </Popover>
      )}
    </section>
  );
}
