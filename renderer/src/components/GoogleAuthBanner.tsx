import { LoaderCircle, ShieldAlert } from 'lucide-react';
import { useAppStore } from '../stores/AppStore';
import { Banner, Button } from './ui';
import './common/status.css';

export function GoogleAuthBanner() {
  const store = useAppStore();
  const issue = store.googleAuthIssues[0];
  if (!issue) return null;

  const account = store.accounts.find(candidate => candidate.email === issue.accountId);
  const accountLabel = account?.displayName && account.displayName !== issue.accountId
    ? `${account.displayName} (${issue.accountId})`
    : issue.accountId;
  const extraIssueCount = store.googleAuthIssues.length - 1;
  const isReauthorizing = store.reauthorizingAccountId === issue.accountId;
  const explanation = issue.reason === 'missing_credentials'
    ? 'Saved Google credentials are missing.'
    : issue.reason === 'permissions_changed'
      ? 'The Google permissions granted to Dumka Mail have changed.'
      : 'Google no longer accepts the saved authorization.';

  return (
    <section className="app-banner" role="alert" aria-live="assertive">
      <Banner tone="warning" icon={ShieldAlert} actions={
        <Button variant="primary" size="sm" icon={isReauthorizing ? LoaderCircle : undefined}
          className={isReauthorizing ? 'app-spin' : undefined}
          onClick={() => void store.reauthorizeAccount(issue.accountId)}
          disabled={store.reauthorizingAccountId !== null}>
          {isReauthorizing ? 'Opening Google…' : 'Reconnect account'}
        </Button>
      }>
        <strong>Reconnect Gmail for {accountLabel}.</strong>{' '}
        <span className="app-banner-text">
          {explanation} Downloaded mail is still available, but sync and sending are paused.
          {extraIssueCount > 0 ? ` ${extraIssueCount} more ${extraIssueCount === 1 ? 'account also needs' : 'accounts also need'} attention.` : ''}
        </span>
      </Banner>
    </section>
  );
}
