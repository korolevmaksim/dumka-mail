import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './ui/controls';
import './common/status.css';

interface RendererErrorBoundaryProps {
  children: ReactNode;
}

interface RendererErrorBoundaryState {
  hasError: boolean;
}

/**
 * Keeps a React render failure from unmounting the whole tree into a blank
 * (black, in dark theme) window. Reload restores a clean document.
 */
export class RendererErrorBoundary extends Component<
  RendererErrorBoundaryProps,
  RendererErrorBoundaryState
> {
  state: RendererErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RendererErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Renderer error boundary captured a UI failure:', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="status-screen status-screen-full">
        <div className="status-drag" aria-hidden="true" />
        <div className="status-col" data-center role="alert">
          <span className="status-mark" data-tone="warning"><AlertTriangle aria-hidden="true" /></span>
          <div>
            <h1 className="ui-heading">Something went wrong</h1>
            <p className="status-lead">Dumka Mail could not show this window. Reload to get back to your mailbox. Your mail and saved drafts are safe.</p>
          </div>
          <div className="status-actions">
            <Button variant="primary" icon={RefreshCw} autoFocus onClick={() => window.location.reload()}>Reload window</Button>
          </div>
        </div>
      </main>
    );
  }
}
