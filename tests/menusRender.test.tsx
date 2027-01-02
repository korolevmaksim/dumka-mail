import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SnoozeMenu } from '../renderer/src/components/SnoozeMenu';
import { ThreadLabelMoveMenu } from '../renderer/src/components/ThreadLabelMoveMenu';
import { SearchableSelect } from '../renderer/src/components/common/SearchableSelect';
import { MailboxSyncBanner } from '../renderer/src/components/MailboxSyncBanner';
import { ConnectGmailPanel } from '../renderer/src/components/ConnectGmailPanel';
import { RendererErrorBoundary } from '../renderer/src/components/RendererErrorBoundary';
import { buildLabelTree } from '../shared/labels';

const { useStore } = vi.hoisted(() => ({ useStore: vi.fn() }));
vi.mock('../renderer/src/stores/AppStore', () => ({ useAppStore: useStore }));
const noop = () => undefined;

describe('menus', () => {
  it('renders the snooze menu in both placements with 24-hour times', () => {
    for (const floating of [false, true]) {
      const html = renderToStaticMarkup(<SnoozeMenu floating={floating} targetSubject="Budget" onPick={noop} onClose={noop} />);
      expect(html).toContain('aria-label="Snooze"');
      expect(html).toContain('Budget');
      expect(html).toContain('09:00');
      expect(html).not.toMatch(/\d [AP]M/);
      expect(html).toContain('Pick date and time');
    }
  });

  it('shows which labels apply', () => {
    const nodes = buildLabelTree(['A', 'B', 'C/D'].map(name => ({ id: name, accountId: 'me', name, type: 'user' as const })));
    const html = renderToStaticMarkup(<ThreadLabelMoveMenu nodes={nodes} onSyncLabels={noop} onApply={noop} onMove={noop} onRemove={noop}
      labelPresenceById={{ A: 'all', B: 'some' }} className="absolute" />);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="mixed"');
    expect(html).toContain('Remove B from all');
    expect(html).toContain('Move to C/D');
    expect(html).toContain('absolute');
    expect(renderToStaticMarkup(<ThreadLabelMoveMenu nodes={[]} onSyncLabels={noop} />)).toContain('Sync Gmail labels');
  });

  it('renders the select trigger', () => {
    expect(renderToStaticMarkup(<SearchableSelect value="" options={['x']} onChange={noop} placeholder="Pick" />)).toContain('>Pick<');
  });
});

describe('status screens', () => {
  it('keeps the exact Connect Gmail label', () => {
    useStore.mockReturnValue({ signInError: null, signInBusy: false });
    expect(renderToStaticMarkup(<ConnectGmailPanel />)).toContain('>Connect Gmail</button>');
  });

  it('shows a failed sync', () => {
    useStore.mockReturnValue({ syncHealth: 'failed', syncStatusText: 'Offline', isSyncing: false });
    expect(renderToStaticMarkup(<MailboxSyncBanner />)).toContain('Offline. Downloaded mail is still available.');
    useStore.mockReturnValue({ syncHealth: 'ok' });
    expect(renderToStaticMarkup(<MailboxSyncBanner />)).toBe('');
  });

  it('offers a reload after a render failure', () => {
    const boundary = new RendererErrorBoundary({ children: null });
    boundary.state = RendererErrorBoundary.getDerivedStateFromError();
    expect(renderToStaticMarkup(<>{boundary.render()}</>)).toContain('Reload window');
  });
});
