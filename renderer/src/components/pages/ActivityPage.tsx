import { useState } from 'react';
import type { ActivityOwner } from '../../lib/mailActivity';
import { MailActivity } from '../layout/MailActivity';
import { Segmented } from '../ui';
import './pages.css';

const TABS: ReadonlyArray<{ value: ActivityOwner; label: string }> = [
  { value: 'auto', label: 'Done for you' },
  { value: 'you', label: 'Your actions' },
];

export function ActivityPage() {
  const [owner, setOwner] = useState<ActivityOwner>('auto');
  return (
    <section className="ui-page act" aria-label="Activity">
      <header className="ui-toolbar">
        <h1 className="ui-title flex-1">Activity</h1>
        <Segmented label="Whose activity" value={owner} options={TABS} onChange={setOwner} />
      </header>
      <div className="ui-page-body">
        <div className="ui-page-col"><MailActivity owner={owner} /></div>
      </div>
    </section>
  );
}
