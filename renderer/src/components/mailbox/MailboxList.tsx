import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';
import { MailX, Tag } from 'lucide-react';
import { withKey } from '../../../../shared/appKeymap';
import type { InboxGroup } from '../../../../shared/inboxGroups';
import { conversationsLabel, laterSectionActionLabel } from '../../../../shared/inboxSections';
import { threadNeedsInviteAnswer } from '../../../../shared/inviteRsvp';
import { mailboxEmptyCopy } from '../../../../shared/mailboxEmptyCopy';
import { MAILBOX_VIEW_LABELS } from '../../../../shared/mailboxNavigation';
import type { MailThread } from '../../../../shared/types';
import { useInviteRsvp } from '../../hooks/useInviteRsvp';
import { actionKeyHints, hintLabel } from '../../lib/actionKeyHints';
import { listItemMetrics, selectableThreadIds, type MailboxListItem, type ThreadListItem } from '../../lib/inboxListItems';
import { NO_LIST_FILTER, nextSelection } from '../../lib/inboxView';
import { requestMessageJump } from '../../lib/messageJump';
import { rowActionTitle, runRowAction } from '../../lib/rowActions';
import { shownInviteStart } from '../../lib/rowInvites';
import { requestSettingsTab } from '../../lib/settingsNavigation';
import { rowActions, type RowAction } from '../../lib/threadRowModel';
import { waitingInfo } from '../../lib/waiting';
import { useAppStore } from '../../stores/AppStore';
import { MailboxEmptyState } from '../MailboxEmptyState';
import { goToPage } from '../shell/navigation';
import { ThreadRow } from '../ThreadRow';
import { DraftList } from './DraftList';
import { MAILBOX_ICONS } from './mailboxIcons';
import { MailboxListSkeleton } from './MailboxListSkeleton';
import { DividerRow, SearchHeaderRow, SectionHeaderRow, ShowMoreRow, type SectionAction } from './SectionRows';
import { HandledForYouRow, SenderRuleOfferRow } from './SenderRuleRows';
import { useListViewport } from './useListViewport';
import { useRowContext } from './useRowContext';
import './mailbox.css';

interface MailboxListProps {
  onThreadContextMenu: (event: { clientX: number; clientY: number }, thread: MailThread) => void;
}

/**
 * The scrollable mailbox list. Owns its viewport state so scrolling only
 * re-renders this component, not the whole app shell.
 */
export function MailboxList({ onThreadContextMenu }: MailboxListProps) {
  const store = useAppStore();
  const inviteRsvp = useInviteRsvp();
  const rows = useRowContext(store);
  const anchorRef = useRef<string | null>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const view = store.mailboxView;
  const isDrafts = view === 'drafts';
  const searching = Boolean(store.searchQuery.trim());
  // Search reaches beyond the mailbox it started in.
  const rowView = searching ? 'allMail' : view;
  const items = store.mailboxListItems;
  const { density, fontScale = 1, showAvatars } = store.settings.appearance;
  const metrics = useMemo(() => listItemMetrics(density, fontScale), [density, fontScale]);
  const hints = useMemo(() => actionKeyHints(store.settings.shortcuts), [store.settings.shortcuts]);
  const order = useMemo(() => selectableThreadIds(items), [items]);
  const reviewOpen = Boolean(store.groupViewStates.clear?.expanded);
  const handledFocused = store.handledRowFocused && !store.openedThread;

  const { listRef, viewport, syncViewport, heights, virtualWindow } = useListViewport({
    items, metrics,
    targetThreadId: store.openedThread?.id || store.focusedThreadId,
    focusedThreadId: store.focusedThreadId,
    hasOpened: Boolean(store.openedThread),
    grouped: store.inboxGrouped,
    reviewOpen,
    focus: id => { store.setHandledRowFocused(false); store.setFocusedThreadId(id); },
  });

  useEffect(() => {
    if (handledFocused) footRef.current?.scrollIntoView({ block: 'nearest' });
  }, [handledFocused]);

  const openThread = (thread: MailThread, key?: string) => {
    const excerpt = key ? rows.excerpts.get(key) : undefined;
    if (excerpt && excerpt.messageId !== thread.signals?.lastMessageId) requestMessageJump(excerpt);
    store.setWorkspaceView('mail');
    void store.openThread(thread);
  };

  const toggleSelect = (event: MouseEvent, id: string) => {
    const selected = store.selectedThreadIds;
    const anchor = anchorRef.current && selected.has(anchorRef.current)
      ? anchorRef.current
      : selected.size === 0 ? store.openedThread?.id || null : Array.from(selected).pop() || null;
    store.setSelectedThreadIds(nextSelection(selected, order, id, anchor, event.shiftKey));
    anchorRef.current = id;
  };

  const groupActions = (group: InboxGroup): SectionAction[] => {
    switch (group) {
      case 'needsYou':
      case 'people':
        return [];
      case 'updates': {
        const later = store.laterBatchEntries;
        if (later.length === 0) return [];
        return [{
          id: 'snooze', label: `Snooze ${later.length}`,
          title: withKey(`${laterSectionActionLabel(later)} (only what can wait)`, hintLabel(hints.remindLaterSection)),
          shortcut: hints.remindLaterSection.aria,
          onRun: () => void store.remindLaterGroup(),
        }];
      }
      case 'lowPriority': {
        const actions: SectionAction[] = [];
        const count = store.clearBatchThreads.length;
        if (store.unsubscribeBatchEntries.length > 0) {
          actions.push({
            id: 'unsubscribe', label: 'Unsubscribe', icon: MailX, title: 'Choose senders to unsubscribe from',
            busy: store.unsubscribeReviewBusy, onRun: () => void store.reviewUnsubscribeGroup(),
          });
        }
        if (count > 0 || (reviewOpen && store.decisionSections.some(section => section.decision === 'clear'))) {
          actions.push({
            id: 'archive', label: `Archive ${count}`, primary: reviewOpen, disabled: reviewOpen && count === 0,
            title: withKey(reviewOpen ? `Archive ${conversationsLabel(count)}` : 'Review before archiving', hintLabel(hints.archiveClearSection)),
            shortcut: hints.archiveClearSection.aria,
            onRun: () => void store.runClearGroupAction(),
          });
        }
        return actions;
      }
      default: { const never: never = group; return never; }
    }
  };

  const actionTitle = (action: RowAction) => rowActionTitle(action, hints);

  const renderThread = (item: ThreadListItem, height: number) => {
    const { thread, key, group, decision } = item;
    const waiting = rowView === 'waiting' ? waitingInfo(thread, store.followUpRadar) : null;
    const invite = decision ? rows.invites.get(key) : undefined;
    const inviteAt = shownInviteStart(invite, thread.accountId, store.calendarEvents);
    const answers = inviteAt && threadNeedsInviteAnswer(thread) && inviteRsvp.calendarConnected(thread.accountId);
    return (
      <ThreadRow
        key={key}
        thread={thread}
        height={height}
        section={item.section}
        context={{
          view: rowView, decision, waiting, inviteAt, inviteAllDay: invite?.isAllDay,
          hasDraft: rows.drafted.has(key),
          related: store.semanticMatchThreadIds.has(thread.id),
          excerpt: rows.excerpts.get(key)?.snippet,
          keptOut: Boolean(group && !group.inBatch && decision?.protected),
        }}
        isFocused={!handledFocused && !store.openedThread && store.focusedThreadId === thread.id}
        isOpened={store.openedThread?.id === thread.id && store.openedThread.accountId === thread.accountId}
        showAvatars={showAvatars}
        avatarSize={metrics.avatar}
        isSelected={store.selectedThreadIds.has(thread.id)}
        isSelectionModeActive={store.selectedThreadIds.size > 0}
        accountName={rows.accountNames.get(thread.accountId)}
        accountTag={rows.accountTags.get(thread.accountId)}
        label={rows.labelOf(thread)}
        terms={rows.terms}
        positionInSet={item.position}
        setSize={order.length}
        review={group}
        rsvp={answers ? {
          busy: inviteRsvp.isBusy(thread),
          yesTitle: withKey('Accept and archive', hintLabel(hints.acceptInvite)),
          noTitle: withKey('Decline and archive', hintLabel(hints.declineInvite)),
          onAnswer: answer => void inviteRsvp.answer(thread, answer),
        } : undefined}
        actions={rowActions(thread, rowView, waiting)}
        actionTitle={actionTitle}
        onAction={action => runRowAction(store, action, thread, waiting)}
        onClick={() => openThread(thread, key)}
        onToggleSelect={event => toggleSelect(event, thread.id)}
        onToggleChecked={group ? checked => store.setGroupRowChecked(group.decision, thread, checked) : undefined}
        onContextMenu={event => onThreadContextMenu(event, thread)}
      />
    );
  };

  const renderItem = (item: MailboxListItem, index: number) => {
    const height = heights[virtualWindow.startIndex + index];
    switch (item.kind) {
      case 'thread':
        return renderThread(item, height);
      case 'searchHeader':
        return <SearchHeaderRow key={item.key} label={item.label} height={height} />;
      case 'sectionHeader':
        return (
          <SectionHeaderRow key={item.key} decision={item.decision} group={item.group} label={item.label} count={item.count}
            height={height} expanded actions={groupActions(item.group)}
            onToggle={() => store.toggleSectionGroup(item.decision, false)} />
        );
      case 'collapsedGroup':
        return (
          <SectionHeaderRow key={item.key} decision={item.decision} group={item.group} label={item.label} count={item.count}
            height={height} expanded={false} summary={item.summary}
            isFocused={!store.openedThread && !handledFocused && item.entries.some(entry => entry.thread.id === store.focusedThreadId)}
            // Snoozing acts at once, so it is offered only while its rows are shown.
            actions={item.group === 'updates' ? [] : groupActions(item.group)}
            onToggle={() => {
              if (item.entries[0] && !store.openedThread) store.setFocusedThreadId(item.entries[0].thread.id);
              store.toggleSectionGroup(item.decision, true);
            }} />
        );
      case 'showMore':
        return <ShowMoreRow key={item.key} label={item.label} hidden={item.hidden} height={height}
          onToggle={() => store.setGroupUncapped(item.group, item.hidden > 0)} />;
      case 'asideDivider':
        return <DividerRow key={item.key} height={height} text={`Not archived with the others (${item.count}) · use Unsubscribe`} />;
      case 'lateDivider':
        return <DividerRow key={item.key} height={height} text={`Arrived after you opened this group (${item.count}) · not included`} />;
      default: { const never: never = item; return never; }
    }
  };

  const filteredEmpty = store.listFiltered && !isDrafts && store.visibleThreads.length > 0;
  const emptyCopy = mailboxEmptyCopy(view, isDrafts ? '' : store.searchQuery, store.settings.shortcuts, {
    fetchingInbox: store.fetchingInbox && !isDrafts,
    loadFailed: store.mailboxListStatus === 'failed' && !isDrafts,
    filtered: filteredEmpty,
    label: isDrafts ? undefined : rows.browsed?.name,
  });
  const draftCount = store.draftsList.length;
  const hasRows = isDrafts ? draftCount > 0 : items.length > 0;
  const listLabel = `${searching ? 'Results' : MAILBOX_VIEW_LABELS[view]}, ${isDrafts ? `${draftCount} ${draftCount === 1 ? 'draft' : 'drafts'}` : conversationsLabel(order.length)}`;
  const accountEmail = store.activeAccount && store.activeAccount.id !== 'unified' ? store.activeAccount.email : '';
  const showWaitingNote = view === 'waiting' && !searching && store.mailboxListStatus === 'ready';
  const style = {
    '--ml-line': `${metrics.line}px`,
    '--ml-pad': `${(metrics.row - metrics.line * 3) / 2}px`,
    ...(showAvatars ? { '--ml-av': `${metrics.avatar}px` } : {}),
  } as CSSProperties;

  return (
    <div className="ml-list" style={style} data-no-avatars={showAvatars ? undefined : 'true'}>
      {!isDrafts && store.senderRuleOffer && (
        <SenderRuleOfferRow offer={store.senderRuleOffer} accountEmail={accountEmail} busy={store.senderRuleOfferBusy}
          onAccept={() => void store.acceptSenderRuleOffer()} onDismiss={() => void store.dismissSenderRuleOffer()} />
      )}
      <div ref={listRef} data-mailbox-list={view} className="ml-scroll" onScroll={event => syncViewport(event.currentTarget)}>
        {isDrafts ? (
          draftCount === 0
            ? <MailboxEmptyState icon={MAILBOX_ICONS[view]} copy={emptyCopy} onClearSearch={() => store.setSearchQuery('')} />
            : <div role="list" aria-label={listLabel} className="contents"><DraftList metrics={metrics} accountTags={rows.accountTags} /></div>
        ) : items.length === 0 ? (
          // An empty list says "nothing here" only once its rows are known.
          store.mailboxListStatus === 'loading'
            ? <MailboxListSkeleton sectioned={store.inboxGrouped} metrics={metrics} viewportHeight={viewport.height} showAvatars={showAvatars} />
            : <MailboxEmptyState icon={rows.browsed ? Tag : MAILBOX_ICONS[view]} copy={emptyCopy} onClearSearch={() => store.setSearchQuery('')}
                onRetryLoad={store.retryMailboxLoad} onClearFilter={() => store.setListFilter(NO_LIST_FILTER)} />
        ) : (
          <div role="list" aria-label={hasRows ? listLabel : undefined} className="ml-track" style={{ height: virtualWindow.totalHeight }}>
            <div role="presentation" className="ml-window" style={{ transform: `translateY(${virtualWindow.offsetTop}px)` }}>
              {items.slice(virtualWindow.startIndex, virtualWindow.endIndex).map(renderItem)}
            </div>
          </div>
        )}
        <div ref={footRef} className="ml-foot">
          {showWaitingNote && (
            <p className="ml-note" data-waiting-note>
              {!store.settings.inbox.enableFollowUps
                ? 'Finding unanswered questions is off, so only mail with a reminder appears here. '
                : hasRows ? 'Only mail where you asked for something or set a reminder. ' : ''}
              Change this in{' '}
              <button type="button" className="ui-link" onClick={() => { requestSettingsTab('inbox'); store.setSettingsOpen(true); }}>Settings</button>.
            </p>
          )}
          {!isDrafts && store.handledItems.length > 0 && (
            <HandledForYouRow count={store.handledItems.length} isFocused={handledFocused}
              onOpen={() => { store.setHandledRowFocused(false); goToPage(store, 'activity'); }} />
          )}
        </div>
      </div>
    </div>
  );
}
