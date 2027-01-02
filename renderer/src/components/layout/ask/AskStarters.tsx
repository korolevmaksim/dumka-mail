import { ArrowUpRight, Inbox, Lock, PenLine, Sparkles } from 'lucide-react';
import { conversationFiles, messagesOfThread } from '../../../lib/askDumka';
import { useShellState } from '../../../lib/shellState';
import { useAppStore } from '../../../stores/AppStore';
import { openSettings } from '../../panel/panelNavigation';
import { Button, EmptyState } from '../../ui';
import { AIPromptShortcutStrip } from '../AIPromptShortcutStrip';
import type { AskView } from './askView';

interface Starter {
  label: string;
  run: () => void;
  /** Starts the question and leaves the rest to the person. */
  fills?: boolean;
}

export function AskStarters({ view, noProvider, onFill, onAsked }: {
  view: AskView;
  noProvider: boolean;
  onFill: (text: string) => void;
  /** The pressed button disappears with the first message: the caller keeps the focus in the panel. */
  onAsked: () => void;
}) {
  const store = useAppStore();
  const page = useShellState(state => state.page);
  const { access, thread } = view;

  if (access.status === 'noAccount') {
    return <EmptyState icon={Inbox} title="No account connected">Connect a Gmail account to ask about your mail.</EmptyState>;
  }
  if (access.status === 'off') {
    const one = access.blocked.length === 1;
    return (
      <div className="ask-blocked" data-ask-access="off">
        <EmptyState icon={Lock} title={one ? 'AI is off for this account' : 'AI is off for these accounts'} actions={access.blocked.map(accountId => (
          <Button key={accountId} data-ask-primary onClick={() => openSettings(store, { accountId })}>
            <span className="truncate">{one ? 'Review AI access' : `Review ${accountId}`}</span>
          </Button>
        ))}>
          Nothing from {one ? access.blocked[0] : 'these accounts'} is sent to AI until you allow it.
        </EmptyState>
      </div>
    );
  }
  if (noProvider) {
    return (
      <div className="ask-blocked">
        <EmptyState icon={Sparkles} title="AI is not set up"
          actions={<Button variant="ai" data-ask-primary onClick={() => openSettings(store, { tab: 'ai' })}>Set up AI</Button>}>
          Nothing is sent until you choose a provider and a model.
        </EmptyState>
      </div>
    );
  }

  const messages = messagesOfThread(thread, store.openedThreadMessages);
  const files = conversationFiles(messages);
  const latest = messages.at(-1);
  const ask = (label: string, text = label): Starter => ({ label, run: () => { void store.sendAIMessage(text); onAsked(); } });
  const fill = (label: string, text: string): Starter => ({ label, run: () => onFill(text), fills: true });
  const act = (label: string, action: 'summarize' | 'draftReply'): Starter => ({ label, run: () => { void store.runAIAction(action); onAsked(); } });
  const inCalendar = store.workspaceView === 'calendar';
  const query = inCalendar || page ? '' : store.searchQuery.trim();
  const hasCalendar = store.calendarLists.length > 0 || store.calendarEvents.length > 0;
  const calendarStarters = hasCalendar
    ? [ask('What is on my calendar today?'), ...(inCalendar ? [ask('When am I free for an hour this week?')] : [])]
    : [];
  const mailStarters = [
    query ? ask(`Find mail matching “${query}”`, `Find mail matching: ${query}`) : fill('Find mail about…', 'Find mail about '),
    fill('What was agreed about…', 'What was agreed about '),
  ];
  const starters: Starter[] = thread ? [
    ask(latest?.senderEmail.toLowerCase() === thread.accountId.toLowerCase() ? 'What am I waiting for?' : 'What does the sender need?'),
    ask(files.length > 0 ? 'Which files are in this conversation?' : 'Which dates or deadlines are mentioned?'),
    ...(messages.length > 3 ? [act('Summarize this conversation', 'summarize')] : []),
    act('Draft a reply for review', 'draftReply'),
  ] : inCalendar ? [...calendarStarters, ...mailStarters] : [...mailStarters, ...calendarStarters];
  const loading = Boolean(thread) && messages.length === 0;
  const scope = [
    `${messages.length} message${messages.length === 1 ? '' : 's'}`,
    files.length > 0 ? `${files.length} file name${files.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(' and ');

  return (
    <section className="ask-start">
      <span className="ask-start-mark"><Sparkles aria-hidden="true" /></span>
      <h3>{thread ? 'Ask about this conversation' : 'What are you looking for?'}</h3>
      <p className="ui-meta">{!thread ? 'Searches the mail stored on this Mac. AI sees only the matching excerpts.'
        : !loading ? `${scope} in scope · Sent to AI when you ask${store.settings.ai.externalToolsEnabled ? '. AI may also check your calendar and use your tools.' : ''}`
          : store.openedThreadMessagesStatus === 'loading' ? 'Loading the messages…' : 'The messages of this conversation are not loaded.'}</p>
      <div className="ask-starters">
        {starters.map(({ label, run, fills }) => (
          <button key={label} type="button" onClick={run} disabled={store.aiPanelLoading || loading}>
            <span>{label}</span>{fills ? <PenLine aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
          </button>
        ))}
      </div>
      <AIPromptShortcutStrip onRun={onAsked} />
    </section>
  );
}
