import { RotateCcw, X } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';
import { retryModel } from '../../stores/useAgentPrep';
import { requestSettingsTab } from '../../lib/settingsNavigation';
import { DecisionSourceBadge } from './SectionRows';

export function SortingExplanation({ onClose }: { onClose: () => void }) {
  const store = useAppStore();
  return (
    <section
      data-section-why-panel
      aria-label="How inbox sorting works"
      className="dm-harbor-band flex max-h-[34vh] shrink-0 overflow-y-auto flex-col gap-2.5 px-[var(--row-px)] py-3 text-[calc(12.5px*var(--font-scale))]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[var(--text-primary)]">How these sections are sorted</p>
          <p className="mt-0.5 leading-snug text-[var(--text-secondary)]">
            {store.modelSortingPaused
              ? 'The AI model did not answer, so local rules sort your inbox for now. Nothing in your mail changed.'
              : store.hasModel
                ? 'Local rules protect people, invitations and security notices. AI can refine sections when enabled for the account. Your moves always win.'
                : 'Local rules on this device sort your inbox. Background AI sorting is off or not set up.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onClose()}
          aria-label="Close sorting explanation"
          className="dm-harbor-icon-btn -mr-1 -mt-1 cursor-pointer"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      <ul className="flex flex-col gap-1.5 text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)]">
        <li className="flex items-baseline gap-2">
          <DecisionSourceBadge source="rule" label="Rule" tooltip="Sorted by local rules on this device" compact />
          <span>Deterministic local rules. People, invitations and security notices stay protected from bulk archive.</span>
        </li>
        <li className="flex items-baseline gap-2">
          <DecisionSourceBadge source="model" label="AI" tooltip="Refined by the configured AI model" compact />
          <span>Model refinement, only when permitted for this account. Never sweeps protected mail.</span>
        </li>
        <li className="flex items-baseline gap-2">
          <DecisionSourceBadge source="user" label="You" tooltip="Moved by you with V or a sender section" compact />
          <span>Your manual move (V) or standing sender section (⇧ in V). Takes priority over rules and AI.</span>
        </li>
      </ul>
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {store.modelSortingPaused && (
          <button type="button" onClick={() => retryModel()} className="dm-harbor-btn-secondary dm-harbor-btn-compact">
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            Retry model
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onClose();
            requestSettingsTab('ai');
            store.setSettingsOpen(true);
          }}
          className="dm-harbor-btn-secondary dm-harbor-btn-compact"
        >
          AI settings
        </button>
        {store.handledItems.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onClose();
              store.toggleHandledExpanded(true);
            }}
            className="dm-harbor-btn-secondary dm-harbor-btn-compact"
          >
            Inspect {store.handledItems.length} rule {store.handledItems.length === 1 ? 'archive' : 'archives'}
          </button>
        )}
      </div>
    </section>
  );
}
