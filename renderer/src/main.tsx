// Establish Tailwind's layer order before component styles are imported.
import './index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { RendererErrorBoundary } from './components/RendererErrorBoundary';
import { startRendererLongTaskMonitor } from './lib/performanceMonitor';

const isMarketingDemo = import.meta.env.VITE_MARKETING_DEMO === '1';

if (import.meta.env.DEV && !isMarketingDemo) {
  startRendererLongTaskMonitor();
}

const root = ReactDOM.createRoot(document.getElementById('root')!);

if (isMarketingDemo) {
  const MarketingDemo = React.lazy(() => import('./marketing/MarketingDemo'));
  root.render(
    <React.StrictMode>
      <React.Suspense fallback={null}>
        <MarketingDemo />
      </React.Suspense>
    </React.StrictMode>,
  );
} else {
  root.render(
    <React.StrictMode>
      <RendererErrorBoundary>
        <App />
      </RendererErrorBoundary>
    </React.StrictMode>,
  );
}
