import { ArrowRight, ArrowUpRight, CalendarDays, FilePenLine, Handshake, ListChecks, MailSearch, MessagesSquare, Paperclip, PenLine, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';
import { AI_NO_PROVIDER_PROMPT } from '../../../../../shared/aiErrors';
import { conversationFiles, messagesOfThread, type AskAccess } from '../../../lib/askDumka';
import { requestSettingsAccount, requestSettingsTab } from '../../../lib/settingsNavigation';
import { useAppStore } from '../../../stores/AppStore';
import { AIPromptShortcutStrip } from '../AIPromptShortcutStrip';

interface Starter {
  icon: LucideIcon;
  label: string;
  run: () => void;
  /** Starts the question and leaves the rest to the person. */
  fills?: boolean;
}

export function AskStarters({ access, noProvider, onFill, onAsked }: {
  access: AskAccess;
  noProvider: boolean;
  onFill: (text: string) => void;
  /** The pressed button disappears with the first message: the caller keeps the focus in the panel. */
  onAsked: () => void;
}) {
  const store = useAppStore();
  const thread = store.openedThread;

  const openSettings = (accountId?: string) => {
    if (accountId) requestSettingsAccount(accountId);
    else requestSettingsTab('ai');
    store.setAiPanelOpen(false);
    store.setWorkspaceView('mail');
    store.setCleanupOpen(false);
    store.setSettingsOpen(true);
  };

  if (access.status === 'noAccount') {
    return <section className="ask-start"><h3>No account connected</h3><p>Connect a Gmail account to ask about your mail.</p></section>;
  }
  if (access.status === 'off') {
    return (
      <section className="ask-start" data-ask-access="off">
        <ShieldCheck aria-hidden="true" className="ask-start-mark" />
        <h3>Mail access is off</h3>
        <p>Nothing from {access.blocked.length === 1 ? access.blocked[0] : 'these accounts'} is sent to a model until you allow it.</p>
        {access.blocked.map(accountId => (
          <button key={accountId} type="button" data-ask-primary onClick={() => openSettings(accountId)}>
            <ShieldCheck aria-hidden="true" /><span>Review access{access.blocked.length > 1 ? ` for ${accountId}` : ''}</span><ArrowRight aria-hidden="true" />
          </button>
        ))}
      </section>
    );
  }
  if (noProvider) {
    return (
      <section className="ask-start">
        <h3>No model is set up</h3>
        <p>Nothing is sent until you choose a provider and a model.</p>
        <button type="button" data-ask-primary onClick={() => openSettings()}>
          <Sparkles aria-hidden="true" /><span>{AI_NO_PROVIDER_PROMPT}</span><ArrowRight aria-hidden="true" />
        </button>
      </section>
    );
  }

  const messages = messagesOfThread(thread, store.openedThreadMessages);
  const files = conversationFiles(messages);
  const latest = messages.at(-1);
  const ask = (text: string) => () => { void store.sendAIMessage(text); onAsked(); };
  const query = store.searchQuery.trim();
  const starters: Starter[] = thread ? [
    { icon: MessagesSquare, label: latest?.senderEmail.toLowerCase() === thread.accountId.toLowerCase() ? 'What am I waiting for?' : 'What does the sender need?' },
    files.length > 0
      ? { icon: Paperclip, label: 'Which files are in this thread?' }
      : { icon: CalendarDays, label: 'Which dates or deadlines are mentioned?' },
    ...(messages.length > 3 ? [{ icon: ListChecks, label: 'Summarize this thread', run: () => { void store.runAIAction('summarize'); onAsked(); } }] : []),
    { icon: FilePenLine, label: 'Draft a reply for review', run: () => { void store.runAIAction('draftReply'); onAsked(); } },
  ].map(item => ({ run: ask(item.label), ...item })) : [
    query
      ? { icon: MailSearch, label: `Find mail matching “${query}”`, run: ask(`Find mail matching: ${query}`) }
      : { icon: MailSearch, label: 'Find mail about…', run: () => onFill('Find mail about '), fills: true },
    { icon: Handshake, label: 'What was agreed about…', run: () => onFill('What was agreed about '), fills: true },
    ...(store.calendarLists.length > 0 || store.calendarEvents.length > 0
      ? [{ icon: CalendarDays, label: 'What is on my calendar today?', run: ask('What is on my calendar today?') }] : []),
  ];
  const loading = Boolean(thread) && messages.length === 0;
  const scope = [
    `${messages.length} message${messages.length === 1 ? '' : 's'}`,
    files.length > 0 ? `${files.length} file name${files.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(' and ');

  return (
    <section className="ask-start">
      <h3>{thread ? 'Start with the message' : 'Ask about your mail'}</h3>
      <p>{!thread ? 'The model sees only the matching excerpts.'
        : !loading ? `${scope} in scope · Sent to the model when you ask`
          : store.openedThreadMessagesStatus === 'loading' ? 'Loading the messages…' : 'The messages of this conversation are not loaded.'}</p>
      {starters.map(({ icon: Icon, label, run, fills }) => (
        <button key={label} type="button" onClick={run} disabled={store.aiPanelLoading || loading}>
          <Icon aria-hidden="true" /><span>{label}</span>{fills ? <PenLine aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
        </button>
      ))}
      <AIPromptShortcutStrip onRun={onAsked} />
      <button type="button" className="ask-access" onClick={() => openSettings(access.accountIds.length === 1 ? access.accountIds[0] : undefined)}>
        <ShieldCheck aria-hidden="true" /><span>Review AI permissions</span>
      </button>
    </section>
  );
}
