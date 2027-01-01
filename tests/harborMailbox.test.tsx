import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Inbox } from 'lucide-react';
import { decisionAttribution } from '../renderer/src/components/mailbox/decisionAttribution';
import {
  SectionHeaderRow,
  SectionThreadRow,
} from '../renderer/src/components/mailbox/SectionRows';
import {
  HandledForYouRow,
  SenderRuleOfferRow,
} from '../renderer/src/components/mailbox/SenderRuleRows';
import { DraftRow } from '../renderer/src/components/mailbox/DraftRow';
import { navigateMailboxFromSwitcher } from '../renderer/src/components/mailbox/MailboxListHeader';
import { preparedStatusPrefix } from '../renderer/src/components/mailbox/ReadingAreaPanes';
import { ThreadRow } from '../renderer/src/components/ThreadRow';
import { MailboxEmptyState } from '../renderer/src/components/MailboxEmptyState';
import {
  buildSectionListItems,
  harborListItemHeight,
  harborRowLayout,
  listItemMetrics,
} from '../renderer/src/lib/inboxListItems';
import { densityMetrics } from '../renderer/src/lib/density';
import { PREPARED_UNTOUCHED_SENTENCE } from '../shared/inboxSections';
import type { Draft, MailThread, SenderRuleHandledItem, ThreadDecision } from '../shared/types';

const noop = () => undefined;

const sampleThread: MailThread = {
  id: 't-atlas',
  accountId: 'alex@northline.example',
  subject: 'Atlas launch plan, final revision',
  snippet: 'Can you confirm Friday, January 15 by 3 pm today?',
  lastMessageAt: '2027-01-01T10:42:00.000Z',
  senderNames: ['John Mercer'],
  senderEmail: 'john@northline.example',
  labelIds: ['INBOX', 'UNREAD'],
  hasAttachments: true,
  isUnread: true,
};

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

describe('Harbor stacked row layout and virtualized heights', () => {
  it('gives action, people, and review sections stacked 3-line heights that scale with density and fontScale', () => {
    const compact = listItemMetrics(densityMetrics('compact').threadRowHeight, 1, 72);
    const comfortable = listItemMetrics(densityMetrics('comfortable').threadRowHeight, 1, 72);
    const spacious = listItemMetrics(densityMetrics('spacious').threadRowHeight, 1, 72);
    const scaled = listItemMetrics(densityMetrics('compact').threadRowHeight, 1.2, 72);

    expect(compact.threeLine).toBeGreaterThan(compact.twoLine);
    expect(comfortable.threeLine).toBeGreaterThan(compact.threeLine);
    expect(spacious.threeLine).toBeGreaterThan(comfortable.threeLine);
    expect(scaled.threeLine).toBeGreaterThan(compact.threeLine);

    const items = buildSectionListItems([
      {
        decision: 'reply',
        entries: [{ thread: sampleThread, decision: { decision: 'reply', reason: 'Needs date', source: 'model', protected: true, laterAt: null } }],
      },
      {
        decision: 'people',
        entries: [{ thread: { ...sampleThread, id: 't-people' }, decision: { decision: 'people', reason: '', source: 'rule', protected: true, laterAt: null } }],
      },
      {
        decision: 'read',
        entries: [{ thread: { ...sampleThread, id: 't-read' }, decision: { decision: 'read', reason: 'Security notice', source: 'rule', protected: true, laterAt: null } }],
      },
      {
        decision: 'event',
        entries: [{ thread: { ...sampleThread, id: 't-event' }, decision: { decision: 'event', reason: 'Invitation awaiting your answer', source: 'rule', protected: true, laterAt: null } }],
      },
      {
        decision: 'later',
        entries: [{ thread: { ...sampleThread, id: 't-later' }, decision: { decision: 'later', reason: 'Follow up tomorrow', source: 'model', protected: false, laterAt: null } }],
      },
      {
        decision: 'automated',
        entries: [{ thread: { ...sampleThread, id: 't-auto' }, decision: { decision: 'automated', reason: '', source: 'rule', protected: false, laterAt: null } }],
      },
    ]);

    const rows = items.filter((item): item is Extract<typeof item, { kind: 'thread' }> => item.kind === 'thread');
    for (const id of ['t-atlas', 't-people', 't-read', 't-event', 't-later']) {
      const row = rows.find(candidate => candidate.thread.id === id)!;
      expect(harborRowLayout(row)).toBe('stacked');
      expect(harborListItemHeight(row, compact)).toBe(compact.threeLine);
    }
    const automatedRow = rows.find(candidate => candidate.thread.id === 't-auto')!;
    expect(harborRowLayout(automatedRow)).toBe('oneLine');
    expect(harborListItemHeight(automatedRow, compact)).toBe(compact.oneLine);
  });
});

describe('SectionThreadRow and SectionHeaderRow', () => {
  it('renders stacked rows with distinct sender, subject, and attribution lines', () => {
    const decision: ThreadDecision = {
      decision: 'reply',
      reason: 'Confirm the launch by 3 pm',
      source: 'model',
      protected: true,
      laterAt: null,
    };
    const html = renderToStaticMarkup(
      <SectionThreadRow
        thread={sampleThread}
        section="reply"
        decision={decision}
        layout="stacked"
        height={75}
        isFocused={false}
        isOpened
        isSelected={false}
        isSelectionModeActive={false}
        positionInSet={1}
        setSize={4}
        onOpen={noop}
        onToggleSelect={noop}
        onContextMenu={noop}
      />,
    );
    expect(html).toContain('height:75px');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('John Mercer');
    expect(html).toContain('Atlas launch plan, final revision');
    expect(html).toContain('data-decision-source="model"');
    expect(html).toContain('>AI<');
    expect(html).toContain('Confirm the launch by 3 pm');
  });

  it('keeps protected rows out of expanded Clear group checkboxes and labels them Protected', () => {
    const decision: ThreadDecision = {
      decision: 'clear',
      reason: '',
      source: 'user',
      protected: true,
      laterAt: null,
    };
    const html = renderToStaticMarkup(
      <SectionThreadRow
        thread={sampleThread}
        section="clear"
        decision={decision}
        layout="oneLine"
        height={33}
        isFocused={false}
        isOpened={false}
        isSelected={false}
        isSelectionModeActive={false}
        positionInSet={1}
        setSize={1}
        group={{ inBatch: false, checked: false }}
        onOpen={noop}
        onToggleSelect={noop}
        onContextMenu={noop}
      />,
    );
    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain('data-protected-row');
    expect(html).toContain('data-decision-source="user"');
    expect(html).toContain('>You<');
  });

  it('renders the Why? disclosure button on the first section header when provided', () => {
    const html = renderToStaticMarkup(
      <SectionHeaderRow
        decision="reply"
        label="Reply"
        count={4}
        height={30}
        why={{ open: false, onToggle: noop }}
      />,
    );
    expect(html).toContain('data-section-why');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Why?');
  });
});

describe('SenderRuleRows (compact offer and direct inspection before recovery)', () => {
  it('renders SenderRuleOfferRow compactly with details collapsed by default', () => {
    const html = renderToStaticMarkup(
      <SenderRuleOfferRow
        offer={{
          accountId: 'alex@northline.example',
          senderEmail: 'weekly@studio.example',
          senderName: 'Studio Weekly',
          confirmations: 3,
          needsAutonomy: false,
          source: 'offer',
        }}
        accountEmail="alex@northline.example"
        busy={false}
        onAccept={noop}
        onDismiss={noop}
      />,
    );
    expect(html).toContain('Always archive mail from Studio Weekly?');
    expect(html).toContain('data-rule-offer-details');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('data-rule-offer-explanation');
    expect(html).toContain('data-rule-offer-accept');
    expect(html).toContain('data-rule-offer-dismiss');
  });

  it('makes handled items directly inspectable before bringing them back', () => {
    const handled: SenderRuleHandledItem[] = [
      {
        actionId: 'a1',
        accountId: 'alex@northline.example',
        threadId: 't-news-1',
        senderEmail: 'digest@harbor.example',
        senderName: 'Harbor Digest',
        subject: 'Weekly product notes',
        ruleId: 'r1',
        handledAt: '2027-01-01T08:00:00.000Z',
      },
      {
        actionId: 'a2',
        accountId: 'alex@northline.example',
        threadId: 't-news-2',
        senderEmail: 'updates@cloud.example',
        senderName: 'Cloud Status',
        subject: 'Monthly summary',
        ruleId: 'r2',
        handledAt: '2027-01-01T07:30:00.000Z',
      },
    ];
    const html = renderToStaticMarkup(
      <HandledForYouRow
        items={handled}
        expanded
        isFocused={false}
        onToggle={noop}
        onInspect={noop}
        inspectedThreadId="t-news-1"
        onBringBack={noop}
        onBringBackAll={noop}
        onMarkReviewed={noop}
      />,
    );
    expect(html).toContain('data-handled-inspect="t-news-1"');
    expect(html).toContain('data-handled-inspect="t-news-2"');
    expect(html).toContain('data-handled-bring-back="t-news-1"');
    expect(html).toContain('data-decision-source="rule"');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('Viewing');
    expect(html).toContain('Open');
    expect(html).toContain('Bring back');
  });
});

describe('PreparedPane truthful status prefix', () => {
  it('never claims nothing changed in Gmail when sender rules archived mail', () => {
    expect(preparedStatusPrefix({ hasTodayActivity: false, handledCount: 0 })).toBe(PREPARED_UNTOUCHED_SENTENCE);
    expect(preparedStatusPrefix({ hasTodayActivity: false, handledCount: 2 })).toBe('');
    expect(preparedStatusPrefix({ hasTodayActivity: true, handledCount: 0 })).toBe('');
    expect(preparedStatusPrefix({ hasTodayActivity: false, handledCount: 0, hasPendingActions: true })).toBe('');
  });
});

describe('DraftRow and flat ThreadRow', () => {
  const baseDraft: Draft = {
    id: 'd1',
    accountId: 'alex@northline.example',
    threadId: null,
    to: [{ name: 'John', email: 'john@northline.example' }],
    cc: [],
    bcc: [],
    subject: 'Follow-up on launch',
    bodyPlain: 'Checking in on the final checklist.',
    attachments: [],
    sendAt: '2027-01-02T09:00:00.000Z',
    updatedAt: '2027-01-01T10:00:00.000Z',
  };

  it('shows scheduled status and Cancel schedule button only for scheduled drafts', () => {
    const scheduledHtml = renderToStaticMarkup(
      <DraftRow draft={baseDraft} onOpen={noop} onDiscard={noop} onCancelSchedule={noop} />,
    );
    expect(scheduledHtml).toContain('data-draft-scheduled');
    expect(scheduledHtml).toContain('data-draft-cancel-schedule="d1"');
    expect(scheduledHtml).toContain('Cancel schedule');

    const unscheduledHtml = renderToStaticMarkup(
      <DraftRow draft={{ ...baseDraft, sendAt: null }} onOpen={noop} onDiscard={noop} />,
    );
    expect(unscheduledHtml).not.toContain('data-draft-scheduled');
    expect(unscheduledHtml).not.toContain('Cancel schedule');
    expect(unscheduledHtml).toContain('To john@northline.example');
  });

  it('renders flat ThreadRow with Harbor semantic match attribution and empty state cleanly', () => {
    const rowHtml = renderToStaticMarkup(
      <ThreadRow
        thread={sampleThread}
        isFocused={false}
        isOpened
        showAvatars={false}
        isSelected={false}
        isSelectionModeActive={false}
        isSemanticMatch
        onClick={noop}
        onToggleSelect={noop}
        onContextMenu={noop}
      />,
    );
    expect(rowHtml).toContain('aria-current="true"');
    expect(rowHtml).toContain('data-semantic-match');
    expect(rowHtml).toContain('Atlas launch plan, final revision');

    const emptyHtml = renderToStaticMarkup(
      <MailboxEmptyState
        icon={Inbox}
        copy={{ title: 'No matching conversations', body: 'Nothing matches.', action: 'clearSearch' }}
        onClearSearch={noop}
      />,
    );
    expect(emptyHtml).toContain('Clear search');
  });
});

describe('MailboxListHeader switcher navigation', () => {
  it('clears search and floats an inline draft when switching to any mailbox including Drafts', () => {
    const calls: string[] = [];
    navigateMailboxFromSwitcher({
      activeDraft: { id: 'd1' },
      composeLayout: 'inline',
      setComposeLayout: (layout) => calls.push(`layout:${layout}`),
      setWorkspaceView: (view) => calls.push(`workspace:${view}`),
      setSearchQuery: (query) => calls.push(`search:${query}`),
      setMailboxView: (view) => calls.push(`mailbox:${view}`),
      setSettingsOpen: (open) => calls.push(`settings:${open}`),
      setCleanupOpen: (open) => calls.push(`cleanup:${open}`),
    }, 'drafts');
    expect(calls).toEqual([
      'layout:floating',
      'workspace:mail',
      'search:',
      'mailbox:drafts',
      'settings:false',
      'cleanup:false',
    ]);
  });
});
