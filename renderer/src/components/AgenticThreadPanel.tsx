import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../stores/AppStore';
import type { MailSecuritySeverity } from '../../../shared/types';
import { selectThreadSecurityWarnings } from './threadSecurityWarnings';
import { Banner, type Tone } from './ui';

const TONES: Record<MailSecuritySeverity, Tone> = { danger: 'danger', warning: 'warning', info: 'neutral' };

/** Safety and privacy warnings above the messages of the open conversation. */
export function AgenticThreadPanel() {
  const store = useAppStore();
  const warnings = selectThreadSecurityWarnings(store.threadAgentInsights?.securityInsights || []);
  if (warnings.length === 0) return null;
  const threat = warnings.some(warning => warning.severity !== 'info');
  return (
    <div className="reader-banners print-hidden" role="group" aria-label={threat ? 'Mail safety' : 'Mail privacy'} data-email-search-skip="">
      {warnings.map((warning, index) => (
        <Banner key={`${warning.messageId}:${warning.kind}:${index}`} tone={TONES[warning.severity]}
          icon={warning.severity === 'info' ? ShieldCheck : ShieldAlert} className="reader-warning">
          <strong>{warning.title}</strong>{warning.detail && <span className="reader-warning-detail">{warning.detail}</span>}
        </Banner>
      ))}
    </div>
  );
}
