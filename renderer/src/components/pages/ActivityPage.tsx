import { MailActivity } from '../layout/MailActivity';

export function ActivityPage() {
  return (
    <section className="ui-page harbor-dialog" style={{ width: 'auto', maxHeight: 'none' }}>
      <header className="ui-toolbar"><h1 className="ui-title">Activity</h1></header>
      <div className="ui-page-body"><div className="ui-page-col"><MailActivity /></div></div>
    </section>
  );
}
