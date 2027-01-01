import { isAIProviderUnavailable } from '../../../../shared/aiErrors';
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, type MouseEvent as ReactMouseEvent } from 'react';
import { Pin, PinOff, Plus, Send, X } from 'lucide-react';
import type { MailboxSearchSource, MailThread } from '../../../../shared/types';
import { messagesOfThread, resolveAskAccess } from '../../lib/askDumka';
import { requestMessageJump } from '../../lib/messageJump';
import { useAppStore } from '../../stores/AppStore';
import { AskMessages, StreamingAnswer } from './ask/AskMessages';
import { AskScope } from './ask/AskScope';
import { AskStarters } from './ask/AskStarters';
import { ModelControls } from './ask/ModelControls';
import { placeAskPanel } from './ask/placement';
import { Wave } from './HarborArt';
import './ask/ask.css';

type ResizeMode = 'dockedWidth' | 'floatingSize' | null;

const MIN_AI_WIDTH = 300;
const MAX_AI_WIDTH = 560;
const MIN_AI_HEIGHT = 420;
const AI_INPUT_MAX_LINES = 4;
const AI_PANEL_WIDTH_SETTING_KEY = 'aiAssistantPanelWidth';
const DEFAULT_AI_PANEL_SIZE = { width: 340, height: 600 };
/** Under the window bar when the workspace cannot be measured. */
const FALLBACK_TOP = 60;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function maxAIPanelWidth(): number {
  return Math.min(MAX_AI_WIDTH, window.innerWidth - 72);
}

function saveAIPanelWidth(width: number) {
  window.electronAPI.setSetting(AI_PANEL_WIDTH_SETTING_KEY, String(Math.round(width))).catch(err => {
    console.error('Failed to save AI assistant panel width to SQLite:', err);
  });
}

function fallbackThreadFromSource(source: MailboxSearchSource): MailThread {
  return {
    id: source.threadId,
    accountId: source.accountId,
    subject: source.subject,
    snippet: source.snippet,
    lastMessageAt: source.lastMessageAt || source.receivedAt || new Date(0).toISOString(),
    senderNames: [source.sender],
    senderEmail: source.senderEmail || source.sender,
    labelIds: [],
    hasAttachments: false,
    isUnread: false,
  };
}

function boxOf(selector: string): DOMRect | null {
  const rect = document.querySelector(selector)?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

interface AICopilotPanelProps {
  /**
   * The mail screen has no copilot column any more (SPEC §2): ⌘J opens the
   * assistant as a floating panel, without a dock option.
   */
  floatingOnly?: boolean;
}

export function AICopilotPanel({ floatingOnly = false }: AICopilotPanelProps = {}) {
  const store = useAppStore();
  const { openedThread } = store;
  const [aiInput, setAiInput] = useState('');
  const [isAiUndocked, setIsAiUndocked] = useState(floatingOnly);
  const [aiPanelSize, setAiPanelSize] = useState(DEFAULT_AI_PANEL_SIZE);
  const [aiPosition, setAiPosition] = useState({ x: 0, y: FALLBACK_TOP });
  /** Height that keeps the reply visible; the person's own size otherwise. */
  const [fittedHeight, setFittedHeight] = useState<number | null>(null);
  /** Moved or resized by the person: it stays where it was put. */
  const [placedByHand, setPlacedByHand] = useState(false);
  const [isAiDragging, setIsAiDragging] = useState(false);
  const [resizeMode, setResizeMode] = useState<ResizeMode>(null);
  const aiDragStartRef = useRef({ x: 0, y: 0 });
  const aiResizeStartRef = useRef({ x: 0, y: 0, ...DEFAULT_AI_PANEL_SIZE });
  const aiMessagesRef = useRef<HTMLDivElement>(null);
  const aiInputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const access = resolveAskAccess(store);
  const canAsk = access.status === 'ready' && store.aiProvider !== 'disabled';
  const threadKey = openedThread ? `${openedThread.accountId}:${openedThread.id}` : null;

  /** The conversation opened from a mailbox answer, until the person leaves it. */
  const [sourceKey, setSourceKey] = useState<string | null>(null);
  if (sourceKey !== null && sourceKey !== threadKey) setSourceKey(null);

  // Closing the panel (Esc, ×, ⌘J) returns focus to where it was opened from
  // when focus was inside the panel, instead of dropping it on <body>.
  useEffect(() => {
    const panel = panelRef.current;
    const previous = document.activeElement instanceof HTMLElement && !panel?.contains(document.activeElement)
      ? document.activeElement
      : null;
    // Opening the panel is a request to ask something: put the cursor in the
    // question field, or on the one thing that makes asking possible.
    const focusTimer = window.setTimeout(() => {
      const input = aiInputRef.current;
      if (input && !input.disabled) input.focus();
      else panel?.querySelector<HTMLElement>('[data-ask-primary]')?.focus();
    }, 0);
    return () => {
      window.clearTimeout(focusTimer);
      const active = document.activeElement;
      const focusWasInPanel = !active || active === document.body || Boolean(panel?.contains(active));
      if (previous && previous.isConnected && focusWasInPanel) previous.focus();
    };
  }, []);

  // Beside the conversation being asked about, not over its reply.
  useLayoutEffect(() => {
    if (!isAiUndocked || placedByHand) return;
    const place = () => {
      const frame = panelRef.current?.offsetParent?.getBoundingClientRect();
      if (!frame) return;
      const top = (boxOf('.dm-thread-list') ?? boxOf('.dm-workspace'))?.top ?? frame.top + FALLBACK_TOP;
      const next = placeAskPanel({
        frame,
        top,
        reader: threadKey ? boxOf('#thread-reader-pane') : null,
        reply: threadKey ? boxOf('[data-reply-dock]') : null,
        size: aiPanelSize,
      });
      setAiPosition({ x: next.x - frame.left, y: next.y - frame.top });
      setFittedHeight(next.height);
    };
    place();
    // The reader and its reply editor lay out after this commit.
    const frameId = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', place);
    };
  }, [isAiUndocked, placedByHand, threadKey, aiPanelSize, store.activeDraft?.id, store.workspaceView, store.settingsOpen]);

  const focusInput = () => window.setTimeout(() => aiInputRef.current?.focus(), 0);

  const submitAIInput = () => {
    if (!aiInput.trim() || store.aiPanelLoading || !canAsk) return;
    // Nothing would be sent yet: keep what was typed.
    if (openedThread && messagesOfThread(openedThread, store.openedThreadMessages).length === 0) return;
    void store.sendAIMessage(aiInput);
    setAiInput('');
  };

  const openMailboxSource = async (source: MailboxSearchSource) => {
    const thread = store.threads.find(item => item.accountId === source.accountId && item.id === source.threadId)
      || fallbackThreadFromSource(source);
    if (source.messageId) {
      requestMessageJump({ accountId: source.accountId, threadId: source.threadId, messageId: source.messageId });
    }
    // A reply open in another conversation stays on screen.
    if (store.activeDraft && store.composeLayout === 'inline') store.setComposeLayout('floating');
    if (!openedThread) setSourceKey(`${thread.accountId}:${thread.id}`);
    store.setSettingsOpen(false);
    store.setCleanupOpen(false);
    store.setWorkspaceView('mail');
    await store.openThread(thread);
  };

  useEffect(() => {
    let active = true;
    window.electronAPI.getSetting(AI_PANEL_WIDTH_SETTING_KEY).then(rawWidth => {
      if (!active || rawWidth === null) return;
      const parsedWidth = Number.parseInt(rawWidth, 10);
      if (!Number.isFinite(parsedWidth)) return;
      setAiPanelSize(prev => ({
        ...prev,
        width: clamp(parsedWidth, MIN_AI_WIDTH, maxAIPanelWidth()),
      }));
    }).catch(err => {
      console.error('Failed to load AI assistant panel width from SQLite:', err);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAiDragging) return;

    const handleMouseMove = (e: globalThis.MouseEvent) => {
      const panel = panelRef.current;
      const frame = panel?.offsetParent;
      if (!panel || !frame) return;
      setAiPosition({
        x: clamp(e.clientX - aiDragStartRef.current.x, 0, Math.max(0, frame.clientWidth - panel.offsetWidth)),
        y: clamp(e.clientY - aiDragStartRef.current.y, 0, Math.max(0, frame.clientHeight - panel.offsetHeight)),
      });
    };
    const handleMouseUp = () => setIsAiDragging(false);

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isAiDragging]);

  useEffect(() => {
    if (!resizeMode) return;

    const handleMouseMove = (e: globalThis.MouseEvent) => {
      const dx = e.clientX - aiResizeStartRef.current.x;
      const dy = e.clientY - aiResizeStartRef.current.y;
      const maxWidth = maxAIPanelWidth();

      if (resizeMode === 'dockedWidth') {
        setAiPanelSize(prev => ({
          ...prev,
          width: clamp(aiResizeStartRef.current.width + dx, MIN_AI_WIDTH, maxWidth),
        }));
      } else {
        setAiPanelSize({
          width: clamp(aiResizeStartRef.current.width + dx, MIN_AI_WIDTH, maxWidth),
          height: clamp(aiResizeStartRef.current.height + dy, MIN_AI_HEIGHT, window.innerHeight - 40),
        });
      }
    };

    const handleMouseUp = (e: globalThis.MouseEvent) => {
      const dx = e.clientX - aiResizeStartRef.current.x;
      const dy = e.clientY - aiResizeStartRef.current.y;
      const nextWidth = clamp(aiResizeStartRef.current.width + dx, MIN_AI_WIDTH, maxAIPanelWidth());
      if (resizeMode === 'dockedWidth') {
        setAiPanelSize(prev => ({ ...prev, width: nextWidth }));
      } else {
        setAiPanelSize({
          width: nextWidth,
          height: clamp(aiResizeStartRef.current.height + dy, MIN_AI_HEIGHT, window.innerHeight - 40),
        });
      }
      saveAIPanelWidth(nextWidth);
      setResizeMode(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizeMode]);

  // Follow the conversation, including a streaming answer (the streaming
  // bubble calls `scrollMessagesToEnd` as it grows).
  const lastMessage = store.activeAIMessages[store.activeAIMessages.length - 1];
  const scrollMessagesToEnd = useCallback(() => {
    const container = aiMessagesRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, []);
  useEffect(() => {
    // The suggestions start at their top; only a conversation is followed.
    if (store.activeAIMessages.length > 0) scrollMessagesToEnd();
  }, [store.activeAIMessages.length, lastMessage?.text, scrollMessagesToEnd]);
  const committedMessageIds = useMemo(
    () => new Set(store.activeAIMessages.map(message => message.id)),
    [store.activeAIMessages],
  );

  useLayoutEffect(() => {
    const input = aiInputRef.current;
    if (!input) return;

    input.style.height = 'auto';
    const styles = window.getComputedStyle(input);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 16;
    const paddingTop = Number.parseFloat(styles.paddingTop) || 0;
    const paddingBottom = Number.parseFloat(styles.paddingBottom) || 0;
    const maxHeight = lineHeight * AI_INPUT_MAX_LINES + paddingTop + paddingBottom;
    const nextHeight = Math.min(input.scrollHeight, maxHeight);
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [aiInput]);

  const startResize = (mode: Exclude<ResizeMode, null>, event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const height = panelRef.current?.offsetHeight ?? aiPanelSize.height;
    aiResizeStartRef.current = { x: event.clientX, y: event.clientY, width: aiPanelSize.width, height };
    setAiPanelSize(size => ({ ...size, height }));
    setFittedHeight(null);
    setPlacedByHand(true);
    setResizeMode(mode);
  };

  const startDrag = (event: ReactMouseEvent) => {
    if (!isAiUndocked || (event.target as Element).closest('button')) return;
    event.preventDefault();
    setPlacedByHand(true);
    setIsAiDragging(true);
    aiDragStartRef.current = { x: event.clientX - aiPosition.x, y: event.clientY - aiPosition.y };
  };

  return (
    <div
      ref={panelRef}
      data-ask-dumka-panel
      role="region"
      aria-label="Ask Dumka"
      className={`dm-ai-panel ask-panel ${isAiUndocked ? 'dm-overlay absolute z-50' : 'relative h-full shrink-0'}`}
      style={isAiUndocked ? {
        left: aiPosition.x,
        top: aiPosition.y,
        width: aiPanelSize.width,
        height: fittedHeight ?? aiPanelSize.height,
      } : { width: aiPanelSize.width }}
    >
      <header className={`ask-head ${isAiUndocked ? 'cursor-move' : ''}`} onMouseDown={startDrag}>
        <Wave /><h2>Ask Dumka</h2>
        {!floatingOnly && (
          <button
            type="button"
            onClick={() => setIsAiUndocked(!isAiUndocked)}
            title={isAiUndocked ? 'Dock to left' : 'Undock panel'}
            aria-label={isAiUndocked ? 'Dock to left' : 'Undock panel'}
          >
            {isAiUndocked ? <Pin aria-hidden="true" /> : <PinOff aria-hidden="true" />}
          </button>
        )}
        <button type="button" title="New chat" aria-label="New chat" onClick={() => { store.startNewAIConversation(); focusInput(); }}>
          <Plus aria-hidden="true" />
        </button>
        <button type="button" title="Close Ask Dumka (Esc or ⌘J)" aria-label="Close Ask Dumka" onClick={() => store.setAiPanelOpen(false)}>
          <X aria-hidden="true" />
        </button>
      </header>

      <AskScope access={access} onBack={sourceKey && sourceKey === threadKey ? () => { void store.openThread(null); focusInput(); } : null}>
        <ModelControls />
      </AskScope>

      <div ref={aiMessagesRef} className="ask-messages" role="log" aria-label="Questions and answers" data-chat-scroll>
        {store.activeAIMessages.length === 0 && !store.aiPanelLoading && (
          <AskStarters
            access={access}
            noProvider={isAIProviderUnavailable(store.aiProviderDesc) || store.aiProvider === 'disabled'}
            onFill={text => {
              setAiInput(text);
              focusInput();
            }}
            onAsked={focusInput}
          />
        )}
        <AskMessages onOpenSource={source => void openMailboxSource(source)} />
        <StreamingAnswer
          messageId={store.aiStreamingMessageId}
          committedIds={committedMessageIds}
          loading={store.aiPanelLoading}
          onGrow={scrollMessagesToEnd}
        />
      </div>

      <form
        className="ask-form"
        onSubmit={event => {
          event.preventDefault();
          submitAIInput();
        }}
      >
        {/* Stays enabled while an answer is on its way: a disabled field drops
            the focus to the page, where the next letters are mail shortcuts. */}
        <textarea
          ref={aiInputRef}
          aria-label={openedThread ? 'Ask about this conversation' : 'Ask about your mail'}
          disabled={!canAsk}
          rows={1}
          placeholder={canAsk ? 'Ask a question…' : 'Asking is off'}
          value={aiInput}
          onChange={event => setAiInput(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submitAIInput();
          }}
        />
        <button type="submit" aria-label="Send question" title="Send question" disabled={store.aiPanelLoading || !canAsk || !aiInput.trim()}>
          <Send aria-hidden="true" />
        </button>
      </form>

      {isAiUndocked ? (
        <div role="separator" aria-orientation="horizontal" title="Resize Ask Dumka" className="ask-corner"
          onMouseDown={event => startResize('floatingSize', event)} />
      ) : (
        <div role="separator" aria-orientation="vertical" title="Resize Ask Dumka"
          onMouseDown={event => startResize('dockedWidth', event)}
          className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-[var(--ai-accent)]/20" />
      )}
    </div>
  );
}
