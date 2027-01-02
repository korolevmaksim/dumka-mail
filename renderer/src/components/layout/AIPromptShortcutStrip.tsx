import { Sparkles } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';

/** The person's own prompts (Settings → AI), offered in Ask Dumka. */
export function AIPromptShortcutStrip({ onRun }: { onRun?: () => void } = {}) {
  const store = useAppStore();
  const shortcuts = (store.settings.ai.promptShortcuts || []).filter(shortcut => !shortcut.requiresThread || store.askScopeThread);

  if (shortcuts.length === 0) return null;

  return (
    <div className="ask-prompts" role="group" aria-label="Your prompts">
      <h4 className="ui-label">Your prompts</h4>
      <div>
        {shortcuts.map(shortcut => {
          const hint = shortcut.requiresThread && !store.askThread ? `About the open conversation. ${shortcut.instruction}`
              : store.askThread && !shortcut.requiresThread ? `Does not use this conversation. ${shortcut.instruction}` : shortcut.instruction;
          return (
            <button key={shortcut.id} type="button" className="ui-chip" data-tone="ai" title={hint}
              disabled={store.aiPanelLoading}
              onClick={() => { void store.runAIPromptShortcut(shortcut); onRun?.(); }}>
              <Sparkles aria-hidden="true" />
              <span>{shortcut.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
