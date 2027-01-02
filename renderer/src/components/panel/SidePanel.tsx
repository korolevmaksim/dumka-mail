import { useAppStore } from '../../stores/AppStore';
import { AICopilotPanel } from '../layout/AICopilotPanel';

/** The docked right column: Ask Dumka, the contact and the day's schedule. */
export function SidePanel() {
  const store = useAppStore();
  return store.aiPanelOpen ? <AICopilotPanel /> : null;
}
