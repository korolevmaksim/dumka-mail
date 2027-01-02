import { CalendarDays, CalendarOff, TriangleAlert } from 'lucide-react';
import { Banner, Button, EmptyState } from '../components/ui';

export function CalendarSyncBanner({ message, isSyncing, onRetry, onReconnect }: {
  message: string; isSyncing: boolean; onRetry: () => void; onReconnect?: () => void;
}) {
  return (
    <Banner tone="warning" icon={TriangleAlert} role="status" className="cal-banner" actions={<>
      {onReconnect && <Button size="sm" variant="ghost" onClick={onReconnect}>Reconnect</Button>}
      <Button size="sm" disabled={isSyncing} onClick={onRetry}>Try again</Button>
    </>}>{message}</Banner>
  );
}

export function CalendarConflictBanner({ count, onReview }: { count: number; onReview: () => void }) {
  return (
    <Banner tone="warning" icon={TriangleAlert} role="status" className="cal-banner"
      actions={<Button size="sm" onClick={onReview}>Review</Button>}>
      {count === 1 ? 'An event changed both here and in Google Calendar.' : `${count} events changed both here and in Google Calendar.`}
    </Banner>
  );
}

export function CalendarConnectState({ account, onConnect, onRetry }: { account: string; onConnect: () => void; onRetry?: () => void }) {
  return (
    <div className="cal-center">
      {account ? (
        <EmptyState icon={CalendarDays} title="Connect Google Calendar"
          actions={<>
            <Button variant="primary" onClick={onConnect}>Connect calendar</Button>
            {onRetry && <Button variant="ghost" onClick={onRetry}>Try again</Button>}
          </>}>
          Allow access for {account} to see your events next to your mail.
        </EmptyState>
      ) : (
        <EmptyState icon={CalendarOff} title="No account connected"
          actions={<Button variant="primary" onClick={onConnect}>Open settings</Button>}>
          Connect a Gmail account in Settings to sync Google Calendar.
        </EmptyState>
      )}
    </div>
  );
}
