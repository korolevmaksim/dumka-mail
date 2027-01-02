import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Inbox } from 'lucide-react';
import { decisionAttribution } from '../renderer/src/components/mailbox/decisionAttribution';
import { SectionHeaderRow, ShowMoreRow } from '../renderer/src/components/mailbox/SectionRows';
import { HandledForYouRow, SenderRuleConsentDialog, SenderRuleOfferRow } from '../renderer/src/components/mailbox/SenderRuleRows';
import { DraftRow } from '../renderer/src/components/mailbox/DraftRow';
import { ThreadRow } from '../renderer/src/components/ThreadRow';
import { MailboxEmptyState } from '../renderer/src/components/MailboxEmptyState';
import { UnsubscribeConfirmSheet } from '../renderer/src/components/UnsubscribeConfirmSheet';
import type { UnsubscribeTarget } from '../shared/unsubscribeConfirm';
import type { Draft, MailThread, ThreadDecision } from '../shared/types';

const noop = () => undefined;

const sampleThread: MailThread = {
  id: 't-atlas',
  accountId: 'alex@northline.example',
  subject: 'Atlas launch plan, final revision',
  snippet: 'Can you confirm Friday?',
  lastMessageAt: '2027-01-01T10:42:00.000Z',
  senderNames: ['John Mercer'],
  senderEmail: 'john@northline.example',
  labelIds: ['INBOX', 'UNREAD', 'IMPORTANT', 'CATEGORY_PERSONAL'],
  hasAttachments: true,
  isUnread: true,
};
const base = {
  thread: sampleThread, context: { view: 'inbox' as const }, height: 64, isFocused: false, isOpened: false,
  showAvatars: true, isSelected: false, isSelectionModeActive: false, onClick: noop, onToggleSelect: noop, onContextMenu: noop,
};
const reply: ThreadDecision = { decision: 'reply', reason: 'Confirm the launch by 3 pm', source: 'model', protected: true, laterAt: null };

describe('decisionAttribution', () => {
  it('distinguishes AI, Rule, and You with truthful reasons and fallbacks', () => {
    const model = decisionAttribution({
      decision: 'reply',
      reason: 'Confirm the launch by 3 pm',
      source: 'model',
      protected: true,
    });
    expect(model).toMatchObject({
      source: 'model',
      badge: 'AI',
      reason: 'Confirm the launch by 3 pm',
      hasExplicitReason: true,
    });
    expect(model.tooltip).toContain('AI · Confirm the launch by 3 pm');
    expect(model.tooltip).toContain('Protected from bulk actions');

    const rulePeople = decisionAttribution({
      decision: 'people',
      reason: '',
      source: 'rule',
      protected: true,
    });
    expect(rulePeople).toMatchObject({
      source: 'rule',
      badge: 'Rule',
      reason: 'From a person',
      hasExplicitReason: false,
    });
    expect(rulePeople.srLabel).not.toMatch(/\bAI\b/);

    const userMove = decisionAttribution({
      decision: 'read',
      reason: '',
      source: 'user',
      protected: false,
    });
    expect(userMove).toMatchObject({
      source: 'user',
      badge: 'You',
      reason: 'Moved here by you',
      hasExplicitReason: false,
    });

    const senderSection = decisionAttribution({
      decision: 'clear',
      reason: 'You always sort this sender here',
      source: 'user',
      protected: false,
    });
    expect(senderSection).toMatchObject({
      source: 'user',
      badge: 'You',
      reason: 'You always sort this sender here',
      hasExplicitReason: true,
    });
  });
});

describe('ThreadRow', () => {
  it('renders the same three lines with an exact height and an accessible name', () => {
    const html = renderToStaticMarkup(<ThreadRow {...base} isOpened context={{ view: 'inbox', decision: reply }} />);
    expect(html).toContain('height:64px');
    expect(html).toContain('aria-current="true"');
    expect(html).toMatch(/aria-label="[^"]*John Mercer[^"]*Atlas launch plan/);
    expect(html).toContain('data-decision-source="model"');
    expect(html).toContain('Confirm the launch by 3 pm');
    expect(html).not.toContain('Can you confirm Friday?');
    expect(html).toContain('ui-avatar');
  });

  it('shows the snippet for rule decisions and no system labels', () => {
    const html = renderToStaticMarkup(<ThreadRow {...base} showAvatars={false} context={{ view: 'inbox', decision: { ...reply, source: 'rule', decision: 'people', reason: '' } }} />);
    expect(html).toContain('Can you confirm Friday?');
    expect(html).not.toMatch(/ui-avatar|data-row-tag|important|personal/i);
  });

  it('keeps protected rows out of review checkboxes', () => {
    const html = renderToStaticMarkup(<ThreadRow {...base} review={{ inBatch: false, checked: false }} context={{ view: 'inbox', keptOut: true }} />);
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain('data-select-check');
    expect(html).toContain('data-protected-row');
    expect(renderToStaticMarkup(<ThreadRow {...base} review={{ inBatch: true, checked: true }} />)).toContain('aria-checked="true"');
  });

  it('offers Yes / No only when the invitation time is shown', () => {
    const rsvp = { busy: false, yesTitle: 'Yes', noTitle: 'No', onAnswer: noop };
    const decision: ThreadDecision = { decision: 'event', reason: '', source: 'rule', protected: true };
    expect(renderToStaticMarkup(<ThreadRow {...base} rsvp={rsvp} context={{ view: 'inbox', decision }} />)).not.toContain('data-rsvp-chip');
    expect(renderToStaticMarkup(<ThreadRow {...base} rsvp={rsvp} context={{ view: 'inbox', decision, inviteAt: new Date() }} />)).toContain('data-rsvp-chip="yes"');
  });

  it('marks related results and hides hover actions while selecting', () => {
    const html = renderToStaticMarkup(<ThreadRow {...base} context={{ view: 'allMail', related: true }} actions={['archive', 'trash']} />);
    expect(html).toContain('data-semantic-match');
    expect(html).toContain('Related');
    expect(html).toContain('data-row-action="archive"');
    expect(renderToStaticMarkup(<ThreadRow {...base} isSelectionModeActive actions={['archive']} />)).not.toContain('data-row-action');
  });
});

describe('group rows', () => {
  it('toggles and carries its actions', () => {
    const html = renderToStaticMarkup(<SectionHeaderRow decision="clear" group="lowPriority" label="Low priority" count={4} height={32}
      expanded={false} summary="A, B" isFocused onToggle={noop} actions={[{ id: 'unsubscribe', label: 'Unsubscribe', icon: Inbox, onRun: noop }, { id: 'archive', label: 'Archive 3', onRun: noop }]} />);
    expect(html).toContain('aria-label="Unsubscribe"');
    expect(html).toContain('data-group-row="clear"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Archive 3');
    expect(renderToStaticMarkup(<ShowMoreRow label="People" hidden={5} height={30} onToggle={noop} />)).toContain('Show 5 more');
  });
});

describe('sender rules', () => {
  const offer = { accountId: 'alex@northline.example', senderEmail: 'weekly@studio.example', senderName: 'Studio Weekly', confirmations: 3, needsAutonomy: true, source: 'offer' as const };
  it('keeps the consent visible on the offer', () => {
    const html = renderToStaticMarkup(<SenderRuleOfferRow offer={offer} accountEmail={offer.accountId} busy={false} onAccept={noop} onDismiss={noop} />);
    expect(html).toContain('Always archive mail from Studio Weekly?');
    expect(html).toContain('Also turns on sender rules for alex@northline.example');
    expect(html).toContain('data-rule-offer-accept');
    expect(html).toContain('data-rule-offer-dismiss');
    expect(renderToStaticMarkup(<SenderRuleConsentDialog consent={offer} onConfirm={noop} onCancel={noop} />)).toContain('ui-dialog');
  });

  it('sums up handled mail in one row', () => {
    expect(renderToStaticMarkup(<HandledForYouRow count={2} isFocused onOpen={noop} />)).toContain('2 archived by your rules');
  });
});

describe('drafts, empty state and unsubscribe', () => {
  const draft: Draft = {
    id: 'd1', accountId: 'alex@northline.example', threadId: null, to: [{ name: '', email: 'john@northline.example' }],
    cc: [], bcc: [], subject: 'Follow-up', bodyPlain: 'Checking in.', attachments: [],
    sendAt: '2027-01-02T09:00:00.000Z', updatedAt: '2027-01-01T10:00:00.000Z',
  };
  it('offers to cancel a schedule only for scheduled drafts', () => {
    const html = renderToStaticMarkup(<DraftRow draft={draft} onOpen={noop} onDiscard={noop} onCancelSchedule={noop} />);
    expect(html).toContain('data-draft-scheduled');
    expect(html).toContain('data-draft-cancel-schedule="d1"');
    const plain = renderToStaticMarkup(<DraftRow draft={{ ...draft, sendAt: null }} onOpen={noop} onDiscard={noop} />);
    expect(plain).not.toContain('data-draft-scheduled');
    expect(plain).toContain('john@northline.example');
  });

  it('renders the empty state action', () => {
    expect(renderToStaticMarkup(<MailboxEmptyState icon={Inbox} copy={{ title: 'No matches', body: 'Nothing.', action: 'clearSearch' }} onClearSearch={noop} />)).toContain('Clear search');
  });

  it('names the receiving account when accounts are mixed', () => {
    const target = (accountId: string): UnsubscribeTarget => ({ accountId, threadId: 't', sourceMessageId: null, senderName: 'Shop', senderEmail: 'shop@x.example', method: { kind: 'httpPost', url: 'https://x.example', isOneClick: true } });
    const render = (targets: UnsubscribeTarget[], showAccounts?: boolean) => renderToStaticMarkup(<UnsubscribeConfirmSheet targets={targets} showAccounts={showAccounts} onConfirm={noop} onCancel={noop} />);
    const mixed = render([target('work@a.example'), target('home@b.example')]);
    expect(mixed).toContain('To work@a.example');
    expect(mixed).toContain('aria-label="Unsubscribe home@b.example from Shop"');
    expect(render([target('work@a.example')], true)).toContain('To work@a.example');
    expect(render([target('work@a.example')])).not.toContain('data-unsubscribe-account');
  });

  it('gives each of several senders a checkbox', () => {
    const target = (id: string): UnsubscribeTarget => ({ accountId: 'a', threadId: id, sourceMessageId: null, senderName: id, senderEmail: `${id}@x.example`, method: { kind: 'httpPost', url: 'https://x.example', isOneClick: true } });
    const several = renderToStaticMarkup(<UnsubscribeConfirmSheet targets={[target('one'), target('two')]} onConfirm={noop} onCancel={noop} />);
    expect(several.match(/aria-label="Unsubscribe from/g)).toHaveLength(2);
    expect(several).toContain('Unsubscribe (2)');
    expect(several).toContain('can’t be undone');
    expect(renderToStaticMarkup(<UnsubscribeConfirmSheet targets={[target('one')]} onConfirm={noop} onCancel={noop} />)).not.toContain('aria-label="Unsubscribe from');
  });
});
