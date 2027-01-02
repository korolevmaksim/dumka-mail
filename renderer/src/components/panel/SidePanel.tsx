import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { askableThread, askThreadKey, conversationOnScreen } from '../../lib/askDumka';
import { counterpartOf } from '../../lib/people';
import { closeSideTab, getShellState, onShellRequest, setShellState, useShellState, type SidePanelTab } from '../../lib/shellState';
import { activePanelTab, EMPTY_MEMORY, panelTabs, rememberPanel, type PanelMemory } from '../../lib/sidePanel';
import { useAppStore } from '../../stores/AppStore';
import { AICopilotPanel } from '../layout/AICopilotPanel';
import { IconButton } from '../ui';
import { ContactCard } from './ContactCard';
import { closeSidePanel, PANEL_OVERLAY_QUERY } from './panelNavigation';
import { ScheduleTab } from './ScheduleTab';
import './panel.css';

const LABELS: Record<SidePanelTab, string> = { ask: 'Ask', contact: 'Contact', schedule: 'Schedule' };

/** The docked right column: Ask Dumka, the contact and the day's schedule. */
export function SidePanel() {
  const store = useAppStore();
  const storeRef = useRef(store);
  storeRef.current = store;

  // Registered here, outside the open panel, so a request works while it is closed.
  useEffect(() => onShellRequest(request => {
    if (request.type !== 'ask') return false;
    setShellState({ sideTab: null });
    storeRef.current.requestAsk({ scope: request.scope, text: request.text });
    return true;
  }), []);

  const mailOnScreen = useShellState(state => conversationOnScreen(store.workspaceView, state));
  const sideTab = useShellState(state => state.sideTab);
  const sideContact = useShellState(state => state.sideContact);
  const scheduleDay = useShellState(state => state.scheduleDay);
  const scheduleProposal = useShellState(state => state.scheduleProposal);
  const open = store.aiPanelOpen || sideTab !== null;

  const thread = askableThread(store.openedThread, mailOnScreen);
  const owner = store.openedThread ? askThreadKey(store.openedThread) : null;
  const [kept, setKept] = useState<PanelMemory>(EMPTY_MEMORY);
  const memory = open || sideContact || scheduleProposal || scheduleDay
    ? rememberPanel(kept, { sideTab, sideContact, scheduleDay, scheduleProposal }, owner)
    : EMPTY_MEMORY;
  if (memory !== kept) setKept(memory);

  // What belonged to another conversation leaves the shared state too.
  const stale = Boolean((sideContact && sideContact !== memory.contact) || (scheduleProposal && scheduleProposal !== memory.proposal)
    || (scheduleDay && scheduleDay !== memory.day));
  useEffect(() => {
    if (stale) setShellState({ sideContact: memory.contact, scheduleDay: memory.day, scheduleProposal: memory.proposal });
  }, [stale, memory]);

  const counterpart = useMemo(() => (open && thread ? counterpartOf(thread, store.openedThreadMessages, store.accounts) : null),
    [open, thread, store.openedThreadMessages, store.accounts]);
  const contact = memory.contact ?? counterpart;
  // While the messages load, the counterpart may still turn up.
  const pending = Boolean(thread) && !contact && store.openedThreadMessagesStatus === 'loading';
  const tab = activePanelTab(store.aiPanelOpen, sideTab, Boolean(contact) || pending, Boolean(thread));

  useEffect(() => {
    if (sideTab === 'contact' && !tab && getShellState().sideTab === 'contact') closeSideTab();
  }, [sideTab, tab]);

  if (!tab) return null;
  return <OpenPanel tab={tab} memory={memory} contact={contact} hasContact={Boolean(contact) || pending} />;
}

function OpenPanel({ tab, memory, contact, hasContact }: {
  tab: SidePanelTab; memory: PanelMemory; contact: PanelMemory['contact']; hasContact: boolean;
}) {
  const store = useAppStore();
  const overlay = useMediaQuery(PANEL_OVERLAY_QUERY);
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const [byKeyboard, setByKeyboard] = useState(false);
  const tabs = panelTabs(hasContact);

  // Closing the panel returns focus to where it was opened from.
  useEffect(() => {
    const panel = root.current;
    const active = document.activeElement;
    const previous = active instanceof HTMLElement && active !== document.body && !panel?.contains(active) ? active : null;
    return () => {
      const now = document.activeElement;
      if (previous?.isConnected && (!now || now === document.body || panel?.contains(now))) previous.focus({ preventScroll: true });
    };
  }, []);

  const select = (next: SidePanelTab) => {
    if (next === tab) return;
    switch (next) {
      case 'ask':
        setShellState({ sideTab: null });
        store.setAiPanelOpen(true);
        return;
      case 'contact':
      case 'schedule':
        store.setAiPanelOpen(false);
        setShellState({ sideTab: next, sideContact: memory.contact, scheduleDay: memory.day, scheduleProposal: memory.proposal });
        return;
      default: {
        const never: never = next;
        return never;
      }
    }
  };

  const onTabKey = (event: KeyboardEvent) => {
    const index = tabs.indexOf(tab);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    setByKeyboard(true);
    select(tabs[next]);
    root.current?.querySelector<HTMLElement>(`[data-tab="${tabs[next]}"]`)?.focus();
  };

  // Keys pressed in the panel never act on the mail or the calendar beside it.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return;
    const command = event.metaKey || event.ctrlKey;
    if (command ? event.key === 'Enter' : store.workspaceView === 'calendar') event.stopPropagation();
  };

  return (
    <aside ref={root} className="sp" data-side-panel-root data-overlay={overlay || undefined} aria-label="Side panel" onKeyDown={onKeyDown}>
      <div className="sp-head">
        <div role="tablist" aria-label="Side panel" className="sp-tabs" onKeyDown={onTabKey}>
          {tabs.map(item => (
            <button key={item} type="button" role="tab" id={`${id}-${item}`} data-tab={item} aria-selected={item === tab}
              aria-controls={`${id}-body`} tabIndex={item === tab ? 0 : -1}
              onClick={() => { setByKeyboard(false); select(item); }}>
              {item === 'ask' && <Sparkles aria-hidden="true" />}{LABELS[item]}
            </button>
          ))}
        </div>
        <IconButton icon={X} label="Close panel" title="Close panel (Esc)" onClick={() => closeSidePanel(store)} />
      </div>
      <div className="sp-body" role="tabpanel" id={`${id}-body`} aria-labelledby={`${id}-${tab}`}>
        {tab === 'ask' && <AICopilotPanel autoFocus={!byKeyboard} />}
        {tab === 'contact' && <div className="sp-scroll">{contact && <ContactCard contact={contact} />}</div>}
        {tab === 'schedule' && <ScheduleTab initialDay={memory.day} proposal={memory.proposal} />}
      </div>
    </aside>
  );
}
