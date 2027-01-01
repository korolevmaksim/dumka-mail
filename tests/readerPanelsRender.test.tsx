import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailMessage, MailThread } from '../shared/types';
import { AssistPanel } from '../renderer/src/components/reader/AssistPanel';
import { ReplyDock } from '../renderer/src/components/reader/ReplyDock';
import { answerKey, clearAnswers, getAnswers, setAnswer, updateAnswers } from '../renderer/src/components/reader/reply/answers';
import { useAnswerReply } from '../renderer/src/components/reader/reply/useAnswerReply';
import { MessageCard } from '../renderer/src/components/MessageCard';
import { ThreadMessageList } from '../renderer/src/components/ThreadMessageList';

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
const key = answerKey(ACCOUNT, 't1', 'm1');
const saved = { id: 'd1', accountId: ACCOUNT, threadId: 't1', updatedAt: '2027-01-01T11:00:00Z', to: [], cc: [], bcc: [], subject: '', bodyPlain: 'Mine', attachments: [] };

function setup(patch: Record<string, unknown> = {}, agentDraft: { status: string; bodyPlain: string } = { status: 'ready', bodyPlain: DRAFT }) {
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

function Reader({ messages }: { messages: MailMessage[] }) {
  const flow = useAnswerReply(thread, messages.at(-1) ?? null, 'reply');
  const nothing = () => {};
  return (
    <>
      <AssistPanel
        thread={thread} messages={messages} flow={flow} currentQuestion={null} planning={false} onPlanningChange={nothing}
        decision={{ decision: 'reply', reason: 'Needs an answer', source: 'model', protected: false }}
        onQuestionSource={nothing} onSource={nothing} onMove={nothing}
      />
      <ReplyDock thread={thread} messages={messages} decision="reply" flow={flow} onShowQuestion={nothing} onShowReview={nothing} />
    </>
  );
}
const render = (messages = [message()]) => renderToStaticMarkup(<Reader messages={messages} />);

beforeEach(() => {
  clearAnswers(key);
  setup();
});

describe('questions and the reply dock', () => {
  it('asks first and keeps a draft nobody asked for unseen and unsendable', () => {
    const html = render();
    expect(html).toContain('2 questions');
    expect(html).toContain('data-reply-step="choose"');
    expect(html).toContain('See draft');
    expect(html).not.toContain(DRAFT);
    expect(html).not.toContain('data-reply-send');
    expect(html).toContain('AI · Needs an answer');
  });

  it('shows the prepared draft with its recipients when the message asks nothing', () => {
    const html = render([message({ bodyPlain: 'The launch is done.' })]);
    expect(html).toContain(DRAFT);
    expect(html).toContain('sam@example.test');
    expect(html).toContain('data-reply-send="primary"');
  });

  it('reviews the recipient and the exact text before there is a draft', () => {
    setAnswer(key, '0', { kind: 'choice', id: 'yes', text: 'Yes.' });
    expect(render()).toContain('data-reply-step="next"');
    setAnswer(key, '1', { kind: 'skip' });
    expect(render()).toContain('data-reply-step="review"');
    updateAnswers(key, state => ({ ...state, reviewing: true }));
    const html = render();
    expect(html).toContain('data-reply-review');
    expect(html).toContain('Jo Park &lt;jo@example.test&gt;');
    expect(html).toContain('Reply to everyone (1 more)');
    expect(html).toContain('Yes.');
    expect(html).toContain('1 skipped question is not mentioned.');
    expect(html).toContain('data-reply-step="edit"');
    expect(html).not.toContain('data-reply-send');
  });

  it('offers a saved draft instead of a second reply', () => {
    setup({ draftsList: [saved] });
    const html = render();
    expect(html).toContain('Resume draft');
    expect(html).toContain('You already have a draft');
    expect(html).not.toContain('data-reply-step');
    expect(html).not.toContain('aria-pressed="false" title="Writes');
  });

  it('ignores a draft of the same conversation id on another account', () => {
    setup({ draftsList: [{ ...saved, accountId: 'other@example.test' }] });
    expect(render()).toContain('data-reply-step="choose"');
  });

  it('turns quick answers and the unseen draft off under a serious safety warning', () => {
    setup({ threadAgentInsights: { securityInsights: [{ messageId: 'm1', warnings: [{ kind: 'x', severity: 'danger', title: 'Suspicious', detail: '' }] }] } });
    const html = render();
    expect(html).toContain('quick answers are off');
    expect(html).not.toContain('data-reply-step');
    expect(html).not.toContain('data-reply-send');
  });
});

describe('handing the answers to the editor', () => {
  function flowFor(patch: Record<string, unknown>) {
    const calls = { startReplyWithBody: vi.fn(() => saved), setActiveDraft: vi.fn(), setComposeLayout: vi.fn() };
    setup({ ...calls, ...patch });
    let flow!: ReturnType<typeof useAnswerReply>;
    function Probe() {
      flow = useAnswerReply(thread, message(), 'reply');
      return null;
    }
    renderToStaticMarkup(<Probe />);
    return { flow, calls };
  }
  beforeEach(() => {
    setAnswer(key, '0', { kind: 'choice', id: 'yes', text: 'Yes.' });
    setAnswer(key, '1', { kind: 'skip' });
  });

  it('creates one draft with the reviewed text and recipients', () => {
    const { flow, calls } = flowFor({});
    flow.edit();
    expect(calls.startReplyWithBody).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'm1' }), 'Hi Jo,\n\n> Can you join on Monday?\nYes.', false);
    expect(render()).not.toContain('data-reply-step');
  });

  it('opens a draft that appeared meanwhile and never writes over it', () => {
    const { flow, calls } = flowFor({ draftsList: [saved] });
    flow.edit();
    expect(calls.startReplyWithBody).not.toHaveBeenCalled();
    expect(calls.setActiveDraft).toHaveBeenCalledWith(saved);
    expect(getAnswers(key).answers['0']).toMatchObject({ id: 'yes' });
  });

  it('keeps the text of a draft that is already open', () => {
    const { flow, calls } = flowFor({ activeDraft: saved, getActiveDraft: () => saved });
    flow.edit();
    expect(calls.startReplyWithBody).not.toHaveBeenCalled();
    expect(calls.setActiveDraft).not.toHaveBeenCalled();
  });
});

describe('messages', () => {
  it('marks the exact sentence and says when it cannot', () => {
    const quotes = ['Can you join on Monday?'];
    const html = renderToStaticMarkup(<MessageCard msg={message()} defaultLoadImages={false} quotes={quotes} onQuote={() => {}} onReply={() => {}} />);
    expect(html).toMatch(/role="button"[^>]*>Can you join on Monday\?<\/span>/);
    expect(html).toContain('aria-label="Show original"');
    expect(html).toContain('aria-label="Reply to Jo Park"');
    expect(renderToStaticMarkup(<MessageCard msg={message()} defaultLoadImages={false} currentQuote="Never written" />)).toContain('could not be marked');
  });

  it('tucks read messages behind one line, and reveals one that is asked for', () => {
    const messages = [1, 2, 3, 4, 5, 6, 7].map(index => message({ id: `m${index}` }));
    const list = (collapse: boolean, focus: string | null) => renderToStaticMarkup(
      <ThreadMessageList
        threadKey="k" messages={messages} status="ready" defaultLoadImages={false} collapseReadMessages={collapse}
        focus={focus ? { messageId: focus, quote: null, nonce: 1 } : null}
      />,
    );
    const shown = (html: string) => Array.from(html.matchAll(/data-message-id="(\w+)"/g), match => match[1]);
    expect(shown(list(true, null))).toEqual(['m7']);
    expect(list(true, null)).toContain('6 earlier messages');
    expect(shown(list(false, null))).toEqual(['m5', 'm6', 'm7']);
    expect(shown(list(true, 'm4'))).toEqual(['m4', 'm5', 'm6', 'm7']);
  });
});
