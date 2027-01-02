import { AlertTriangle, HardDrive, Layers, LoaderCircle, Mail, ShieldCheck, Undo2 } from 'lucide-react';
import { useAppStore } from '../stores/AppStore';
import { googleSignInErrorCopy } from '../../../shared/googleSignInErrors';
import { Button } from './ui';
import './common/status.css';

const POINTS = [
  { icon: Layers, text: 'What needs you comes first. Newsletters and promotions wait in Low priority.' },
  { icon: Undo2, text: 'Archiving and moving can be undone with one key.' },
  { icon: ShieldCheck, text: 'Nothing is sent, deleted or unsubscribed without you.' },
  { icon: HardDrive, text: 'Sorting works on this device without AI. You choose which accounts AI can read.' },
];

export function ConnectGmailPanel() {
  const store = useAppStore();
  const error = store.signInError;
  const copy = error ? googleSignInErrorCopy(error) : null;
  const connect = () => void store.onboardAccount('');
  const busy = store.signInBusy;
  // The sidebar is hidden until an account is connected.
  const settings = <Button variant="ghost" onClick={() => store.setSettingsOpen(true)}>Settings</Button>;
  const action = (label: string) => (
    <Button variant="primary" icon={busy ? LoaderCircle : undefined} className={busy ? 'app-spin' : undefined} onClick={connect}>{label}</Button>
  );

  if (error && copy) {
    return (
      <main className="status-screen">
        <div className="status-col">
          <span className="status-mark" data-tone="warning"><AlertTriangle aria-hidden="true" /></span>
          <div role="alert" className="w-full">
            <h1 className="ui-heading">{copy.title}</h1>
            <p className="status-lead">{copy.body}</p>
            {error.expectedPath && (
              <div className="status-path mt-4">
                <p className="ui-label">{error.code === 'GOOGLE_OAUTH_CLIENT_MISSING' ? 'Expected file' : 'File'}</p>
                <code className="ui-inset">{error.expectedPath}</code>
              </div>
            )}
          </div>
          <div className="status-actions">{action('Try again')}{settings}</div>
        </div>
      </main>
    );
  }

  return (
    <main className="status-screen">
      <div className="status-col">
        <span className="status-mark"><Mail aria-hidden="true" /></span>
        <div>
          <h1 className="ui-heading">Welcome to Dumka Mail</h1>
          <p className="status-lead">Connect your Gmail account to get started. Dumka keeps a copy of your mail on this device, so it stays fast.</p>
        </div>
        <ul className="ui-inset status-points" data-first-run-points>
          {POINTS.map(({ icon: Icon, text }) => <li key={text}><Icon aria-hidden="true" /><span>{text}</span></li>)}
        </ul>
        <div>
          <div className="status-actions">{action(busy ? 'Waiting for Google…' : 'Connect Gmail')}{settings}</div>
          <p className="ui-meta mt-3" role="status">
            {busy ? 'Finish signing in with your browser, or click again to start over.' : 'Google sign-in opens in your browser.'}
          </p>
        </div>
      </div>
    </main>
  );
}
