import { Sparkles } from 'lucide-react';
import { useAppStore } from '../../stores/AppStore';

/** The person's own prompts (Settings → AI model), offered in Ask Dumka. */
export function AIPromptShortcutStrip({ onRun }: { onRun?: () => void } = {}) {
  const store = useAppStore();
  const shortcuts = store.settings.ai.promptShortcuts || [];

  if (shortcuts.length === 0) return null;

  return (
    <div className="ask-prompts" role="group" aria-label="Your prompts">
      {shortcuts.map(shortcut => {
        const needsThread = shortcut.requiresThread && !store.openedThread;
        return (
          <button
            key={shortcut.id}
            type="button"
            disabled={store.aiPanelLoading || needsThread}
            onClick={() => {
              void store.runAIPromptShortcut(shortcut);
              onRun?.();
            }}
            title={needsThread ? 'Open a conversation first'
              : store.openedThread && !shortcut.requiresThread ? `Does not use this conversation. ${shortcut.instruction}` : shortcut.instruction}
          >
            <Sparkles aria-hidden="true" />
            <span>{shortcut.title}</span>
          </button>
        );
      })}
    </div>
  );
}
