import { TriangleAlert } from 'lucide-react';
import { detectReplyDraftPlaceholders } from '../../../../shared/replyPipeline';
import { Banner } from '../ui';

export function DraftPlaceholderWarning({ bodyPlain, bodyHtml }: { bodyPlain: string; bodyHtml?: string | null }) {
  const placeholders = detectReplyDraftPlaceholders(bodyPlain, bodyHtml);
  if (placeholders.length === 0) return null;
  const visible = placeholders.slice(0, 3).join(', ');
  const remaining = placeholders.length - 3;
  return (
    <Banner tone="warning" icon={TriangleAlert} role="alert" className="compose-warning">
      Replace {visible}{remaining > 0 ? ` and ${remaining} more` : ''} before sending.
    </Banner>
  );
}
