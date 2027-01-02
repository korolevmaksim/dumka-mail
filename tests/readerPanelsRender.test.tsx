import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailMessage, MailThread } from '../shared/types';
import { Brief } from '../renderer/src/components/reader/Brief';
import { ReplyDock } from '../renderer/src/components/reader/ReplyDock';
import { ThreadHeader } from '../renderer/src/components/reader/ThreadHeader';
import { ReaderToolbar } from '../renderer/src/components/reader/ReaderToolbar';
import { useQuickReply } from '../renderer/src/components/reader/reply/useQuickReply';
import { MessageCard, messageMenu } from '../renderer/src/components/MessageCard';
import { ThreadMessageList } from '../renderer/src/components/ThreadMessageList';
import { actionKeyHints } from '../renderer/src/lib/actionKeyHints';

const { useStore, useAgent } = vi.hoisted(() => ({ useStore: vi.fn(), useAgent: vi.fn() }));
vi.mock('../renderer/src/stores/AppStore', () => ({ useAppStore: useStore }));
vi.mock('../renderer/src/stores/useAgentPrep', () => ({ useAgentPrep: useAgent }));
vi.mock('../renderer/src/hooks/useInviteRsvp', () => ({ useInviteRsvp: () => ({ calendarConnected: () => null }) }));

const ACCOUNT = 'me@example.test';
const DRAFT = 'Model draft text';
const thread = {
  id: 't1', accountId: ACCOUNT, subject: 'Plan', snippet: '', lastMessageAt: '2027-01-01T10:42:00Z', senderNames: ['Jo Park'],
  senderEmail: 'jo@example.test', labelIds: ['INBOX'], hasAttachments: false, isUnread: false,
} as MailThread;
const message = (patch: Partial<MailMessage> = {}): MailMessage => ({
  id: 'm1', threadId: 't1', accountId: ACCOUNT, senderName: 'Jo Park', senderEmail: 'jo@example.test', subject: 'Plan', snippet: '',
  receivedAt: '2027-01-01T10:42:00Z', labelIds: ['INBOX'], hasAttachments: false, isUnread: false,
  to: [{ name: 'Me', email: ACCOUNT }], cc: [{ name: 'Sam Lee', email: 'sam@example.test' }], bcc: [],
  bodyPlain: 'Can you join on Monday?\n\nWho will call the customers?', attachments: [], ...patch,
});
const saved = { id: 'd1', accountId: ACCOUNT, threadId: 't1', updatedAt: '2027-01-01T11:00:00Z', to: [], cc: [], bcc: [], subject: '', bodyPlain: 'Mine', attachments: [] };
const idle = { status: 'idle', bodyPlain: '' };
const nothing = () => {};

function setup(patch: Record<string, unknown> = {}, agentDraft: { status: string; bodyPlain: string; sourceMessageId?: string } = { status: 'ready', bodyPlain: DRAFT, sourceMessageId: 'm1' }) {
  useStore.mockReturnValue({
    activeDraft: null, getActiveDraft: () => null, draftsList: [], composeLayout: 'inline', threadAgentInsights: null,
    calendarLists: [], calendarEvents: [],
    settings: {
      ai: { allowMailBodyContext: true }, accountOverrides: {}, calendar: {}, profile: { fullName: 'Alex Reed', title: '', company: '', website: '' },
      compose: { alwaysReplyAll: false, afterSend: 'archive', signaturePlain: '', signatureHtml: '', signatureFormat: 'plain' },
    },
    ...patch,
  });
  useAgent.mockReturnValue({ modelStatus: 'ok', getAgentDraft: () => agentDraft });
}

function Reader({ messages, of = thread }: { messages: MailMessage[]; of?: MailThread }) {
  const thread = of;
  const flow = useQuickReply(thread, messages.at(-1) ?? null, 'people');
  return (
    <>
      <Brief thread={thread} messages={messages} decision="people" flow={flow} planning={false} onPlanningChange={nothing} onSource={nothing} />
      <ReplyDock thread={thread} messages={messages} decision="people" flow={flow} onArchive={nothing} />
    </>
  );
}
const render = (messages = [message()]) => renderToStaticMarkup(<Reader messages={messages} />);

beforeEach(() => setup());

describe('the reply dock', () => {
  it('offers quick replies and an AI draft in one step, with nothing to send', () => {
    setup({}, idle);
    const html = render();
    expect(html).toContain('Draft with AI');
    expect(html).toContain('data-quick-reply="yes"');
    expect(html).toContain('Reply to Jo…');
    expect(html).toContain('aria-label="Forward"');
    expect(html).toContain('aria-label="Reply all"');
    expect(html).not.toContain('data-reply-send');
    expect(html).not.toContain('Choose answers');
  });

  it('shows the prepared draft with its recipients', () => {
    const html = render();
    expect(html).toContain(DRAFT);
    expect(html).toContain('sam@example.test');
    expect(html).toContain('data-reply-send="primary"');
    expect(html).toContain('Send and archive');
    expect(html).toContain('aria-label="Remind me if no reply"');
  });

  it('withholds an AI draft written for a message that is not loaded', () => {
    setup({}, { status: 'ready', bodyPlain: DRAFT, sourceMessageId: 'm2' });
    const newer = { ...thread, signals: { lastMessageId: 'm2' } as MailThread['signals'] };
    for (const html of [render(), renderToStaticMarkup(<Reader messages={[message()]} of={newer} />)]) {
      expect(html).not.toContain(DRAFT);
      expect(html).not.toContain('data-reply-send');
      expect(html).not.toContain('data-agent-draft-request');
      expect(html).toContain('Show new message');
    }
    setup({}, idle);
    expect(renderToStaticMarkup(<Reader messages={[message()]} of={newer} />)).not.toContain('data-agent-draft-request');
  });

  it('offers a saved draft instead of a second reply', () => {
    setup({ draftsList: [saved] });
    const html = render();
    expect(html).toContain('Continue draft');
    expect(html).toContain('Mine');
    expect(html).not.toContain('data-quick-reply');
  });

  it('ignores a draft of the same conversation id on another account', () => {
    setup({ draftsList: [{ ...saved, accountId: 'other@example.test' }] }, idle);
    expect(render()).toContain('data-quick-reply');
  });

  it('turns quick replies and the unseen draft off under a serious safety warning', () => {
    setup({ threadAgentInsights: { securityInsights: [{ messageId: 'm1', warnings: [{ kind: 'x', severity: 'danger', title: 'Suspicious', detail: '' }] }] } });
    const html = render();
    expect(html).toContain('quick replies are off');
    expect(html).not.toContain('data-quick-reply');
    expect(html).not.toContain(DRAFT);
    expect(html).not.toContain('data-reply-send');
  });

  it('is a quiet bar for senders that read no replies', () => {
    setup({}, idle);
    const html = render([message({ senderName: 'Trackline', senderEmail: 'noreply@trackline.test', cc: [], bodyPlain: 'Done.' })]);
    expect(html).toContain('Trackline doesn’t read replies');
    expect(html).toContain('Archive');
    expect(html).not.toContain('data-reply-start');
  });
});

describe('the overview', () => {
  it('is absent when it adds nothing', () => {
    expect(render([message({ bodyPlain: 'The launch is done.' })])).not.toContain('reader-brief');
  });

  it('shows a deadline with a way to block time', () => {
    const html = render([message({ bodyPlain: 'Please send the numbers by January 20, 2099.' })]);
    expect(html).toContain('Due ');
    expect(html).toContain('Block time');
  });

  it('claims no availability without a loaded calendar', () => {
    const html = render([message({ receivedAt: new Date().toISOString(), bodyPlain: 'Are you free tomorrow at 2pm?' })]);
    expect(html).toContain('data-availability="unknown"');
    expect(html).toContain('data-slot-answer="accept"');
    expect(html).not.toContain('free<');
  });
});

describe('filling the editor', () => {
  function flowFor(patch: Record<string, unknown>) {
    const calls = { startReplyWithBody: vi.fn(() => saved), setActiveDraft: vi.fn(), setComposeLayout: vi.fn(), sendDraftWithUndo: vi.fn() };
    setup({ ...calls, ...patch });
    let flow!: ReturnType<typeof useQuickReply>;
    function Probe() {
      flow = useQuickReply(thread, message(), 'reply');
      return null;
    }
    renderToStaticMarkup(<Probe />);
    return { flow, calls };
  }

  it('creates one draft and sends nothing', () => {
    const { flow, calls } = flowFor({});
    flow.answer('Yes.');
    expect(calls.startReplyWithBody).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'm1' }), 'Hi Jo,\n\nYes.', false);
    expect(calls.sendDraftWithUndo).not.toHaveBeenCalled();
  });

  it('opens a draft that appeared meanwhile and never writes over it', () => {
    const { flow, calls } = flowFor({ draftsList: [saved] });
    flow.fill('Yes.');
    expect(calls.startReplyWithBody).not.toHaveBeenCalled();
    expect(calls.setActiveDraft).toHaveBeenCalledWith(saved);
  });

  it('keeps the text of a draft that is already open', () => {
    const { flow, calls } = flowFor({ activeDraft: saved, getActiveDraft: () => saved });
    flow.fill('Yes.');
    expect(calls.startReplyWithBody).not.toHaveBeenCalled();
    expect(calls.setActiveDraft).not.toHaveBeenCalled();
  });
});

describe('header and toolbar', () => {
  it('names the group and who chose it', () => {
    const html = renderToStaticMarkup(<ThreadHeader subject="Plan" attachments={2} placement={{
      placement: { group: 'needsYou', reason: 'Asks for numbers' },
      decision: { decision: 'reply', reason: 'Asks for numbers', source: 'model', protected: true }, onMove: nothing,
    }} />);
    expect(html).toContain('ui-heading');
    expect(html).toContain('Needs you');
    expect(html).toContain('>Sorted by AI<');
    expect(html).toContain('2 attachments');
  });

  it('shows Back only when the list is hidden', () => {
    const hints = actionKeyHints({ mode: 'superhuman', singleKeyShortcuts: true } as Parameters<typeof actionKeyHints>[0]);
    const bar = (showBack: boolean) => renderToStaticMarkup(<ReaderToolbar title={null} showBack={showBack} backLabel="Back to list" onClose={nothing}
      primary="notSpam" onPrimary={nothing} onSnooze={nothing} reminderAt={null} labelMenuOpen={false} onLabels={nothing} unread={false}
      onToggleRead={nothing} onTrash={nothing} panelOpen={false} onTogglePanel={nothing} hints={hints} moreItems={[]} />);
    expect(bar(true)).toContain('Back to list');
    expect(bar(false)).not.toContain('Back to list');
    for (const label of ['Not spam', 'Snooze', 'Label', 'Mark unread', 'Move to Trash', 'More actions', 'Side panel']) expect(bar(false)).toContain(`aria-label="${label}"`);
    expect(bar(false)).not.toContain('Summarize');
  });
});

describe('messages', () => {
  it('marks the exact sentence and says when it cannot', () => {
    const quotes = ['Can you join on Monday?'];
    const html = renderToStaticMarkup(<MessageCard msg={message()} defaultLoadImages={false} quotes={quotes} onQuote={() => {}} onReply={() => {}} />);
    expect(html).toMatch(/role="button"[^>]*>Can you join on Monday\?<\/span>/);
    expect(html).toContain('aria-label="Actions for the message from Jo Park"');
    expect(html).toContain('title="About Jo Park"');
    expect(renderToStaticMarkup(<MessageCard msg={message()} defaultLoadImages={false} currentQuote="Never written" />)).toContain('could not be marked');
  });

  it('keeps every per-message action in its menu', () => {
    const items = messageMenu(message(), { onReply: nothing, actions: { replyAll: nothing, forward: nothing }, onCopy: nothing, onOriginal: nothing });
    expect(items.map(item => item.id)).toEqual(['reply', 'replyAll', 'forward', 'copy', 'original']);
  });

  it('folds earlier messages, and reveals one that is asked for', () => {
    const messages = [1, 2, 3, 4, 5, 6, 7].map(index => message({ id: `m${index}` }));
    const list = (collapse: boolean, focus: string | null) => renderToStaticMarkup(
      <ThreadMessageList
        threadKey="k" messages={messages} status="ready" defaultLoadImages={false} collapseReadMessages={collapse}
        focus={focus ? { messageId: focus, quote: null, nonce: 1 } : null}
      />,
    );
    const shown = (html: string) => Array.from(html.matchAll(/data-message-id="(\w+)"/g), match => match[1]);
    const folded = (html: string) => Array.from(html.matchAll(/data-message-id="(\w+)" data-collapsed/g), match => match[1]);
    expect(shown(list(true, null))).toEqual(['m7']);
    expect(list(true, null)).toContain('6 earlier messages');
    expect(shown(list(false, null))).toEqual(['m5', 'm6', 'm7']);
    expect(folded(list(false, null))).toEqual(['m5', 'm6']);
    expect(shown(list(true, 'm4'))).toEqual(['m4', 'm5', 'm6', 'm7']);
    expect(folded(list(true, 'm4'))).toEqual(['m5', 'm6']);
  });
});
