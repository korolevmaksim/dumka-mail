import { useId, useRef, useState, type ReactNode } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, CalendarPlus, ChevronDown, Clock, Eraser, Image, Italic, Link, List, ListOrdered,
  Palette, Paperclip, Send, Sparkles, Strikethrough, TextQuote, Trash2, Type, Underline, type LucideIcon,
} from 'lucide-react';
import { escapeHtml } from '../../../../shared/draftHtml';
import { useAppStore } from '../../stores/AppStore';
import { SnoozeMenu } from '../SnoozeMenu';
import { Button, IconButton } from '../ui';
import { canUseComposeAI } from './composeAI';
import { composeActions } from './ComposeActions';
import { ComposeMenuItem } from './ComposeMenuItem';
import { ComposePopover } from './ComposePopover';
import { ComposeSchedulingMenu } from './ComposeSchedulingMenu';
import { ComposeTemplatesMenu } from './ComposeTemplatesMenu';
import { LinkPopover } from './LinkPopover';
import { SendLaterMenu } from './SendLaterMenu';
import type { DraftEditorProps } from './DraftBody';
import './compose.css';

type Popup = 'link' | 'templates' | 'schedule' | 'later' | 'reminder';

export function ComposeTool({ title, icon, active, onClick, expanded, disabledReason, tone, controls, children, ...data }: {
  title: string;
  icon: LucideIcon;
  active?: boolean;
  onClick: () => void;
  expanded?: boolean;
  disabledReason?: string;
  tone?: 'ai' | 'danger';
  controls?: string;
  children?: ReactNode;
  [attribute: `data-${string}`]: string | boolean | undefined;
}) {
  return (
    <div className="compose-tool-slot">
      <IconButton {...data} icon={icon} label={title} aria-expanded={expanded} aria-controls={controls}
        title={disabledReason ? `${title}: ${disabledReason}` : title}
        aria-description={disabledReason} disabled={Boolean(disabledReason)}
        active={active} data-tone={tone}
        onMouseDown={event => event.preventDefault()} onClick={onClick} />
      {children}
    </div>
  );
}

export interface SendControls {
  label: string;
  title: string;
  onSend: () => void;
  /** The other way to send, offered in the menu beside the button. */
  alternate?: { label: string; icon: LucideIcon; onSend: () => void };
}

interface ComposeToolbarProps extends DraftEditorProps {
  inline?: boolean;
  send: SendControls;
  insertImage?: () => void;
  aiOpen: boolean;
  toggleAI: () => void;
  /** More tools, after scheduling. */
  extra?: ReactNode;
}

export function ComposeToolbar({ draft, editorRef, inline, send, insertImage, aiOpen, toggleAI, extra }: ComposeToolbarProps) {
  const store = useAppStore();
  const [popup, setPopup] = useState<Popup | null>(null);
  const [formatting, setFormatting] = useState(false);
  const formatId = useId();
  const [linkSelection, setLinkSelection] = useState<Range | null>(null);
  const close = () => setPopup(null);
  const toggle = (id: Popup) => setPopup(value => value === id ? null : id);
  const calendarBusy = useRef(false);
  const actions = composeActions(store, { draft, editorRef }, close);
  const calendarAction = async (action: () => Promise<void>) => {
    if (calendarBusy.current) return;
    calendarBusy.current = true;
    try {
      await action();
    } finally {
      calendarBusy.current = false;
    }
  };
  const defaultProvider = store.settings.calendar.defaultConferenceProvider;
  const quickLink = inline && (defaultProvider === 'calendly' || defaultProvider === 'calCom');
  const reminderThread = draft.threadId
    ? (store.openedThread?.id === draft.threadId && store.openedThread.accountId === draft.accountId
      ? store.openedThread
      : store.threads.find(thread => thread.id === draft.threadId && thread.accountId === draft.accountId))
    : null;
  const access = { draft, settings: store.settings, getActiveDraft: store.getActiveDraft };
  const aiReason = !canUseComposeAI(access) ? 'Mail access is off for this account'
    : store.aiProvider === 'disabled' ? 'AI is disabled' : undefined;

  const execute = (command: string) => editorRef.current?.execute(command);
  const format = (title: string, icon: LucideIcon, command: string) => <ComposeTool title={title} icon={icon} onClick={() => execute(command)} />;
  const insertLink = (url: string) => {
    if (linkSelection) editorRef.current?.restoreSelectionRange(linkSelection);
    if (linkSelection?.toString().trim()) {
      editorRef.current?.execute('createLink', url);
    } else {
      const escaped = escapeHtml(url);
      editorRef.current?.insertHtml(`<a href="${escaped}" target="_blank" rel="noreferrer">${escaped}</a>`);
    }
    close();
  };
  const { alternate } = send;
  const laterLabel = alternate ? 'More send options' : 'Send later';

  return (
    <div className="compose-foot" data-reply-footer={inline || undefined}>
      {formatting && (
        <div id={formatId} className="compose-format" role="toolbar" aria-label="Formatting">
          {format('Bold', Bold, 'bold')}
          {format('Italic', Italic, 'italic')}
          {format('Underline', Underline, 'underline')}
          {format('Strikethrough', Strikethrough, 'strikeThrough')}
          {format('Bullet list', List, 'insertUnorderedList')}
          {format('Numbered list', ListOrdered, 'insertOrderedList')}
          <ComposeTool title="Link" icon={Link} expanded={popup === 'link'} onClick={() => {
            setLinkSelection(editorRef.current?.getSelectionRange() ?? null);
            toggle('link');
          }}>
            {popup === 'link' && (
              <ComposePopover onClose={close}>
                <LinkPopover selectedText={linkSelection?.toString() || ''} onSubmit={insertLink} onCancel={close} />
              </ComposePopover>
            )}
          </ComposeTool>
          {!inline && <>
            {format('Align left', AlignLeft, 'justifyLeft')}
            {format('Align center', AlignCenter, 'justifyCenter')}
            {format('Align right', AlignRight, 'justifyRight')}
            <label title="Text color" className="ui-icon-btn compose-color">
              <Palette aria-hidden="true" />
              <input type="color" aria-label="Text color" className="sr-only"
                onChange={event => editorRef.current?.execute('foreColor', event.target.value)} />
            </label>
          </>}
          {format('Clear formatting', Eraser, 'removeFormat')}
        </div>
      )}
      <div className="compose-toolbar" role="toolbar" aria-label="Send and attachments">
        <div className="compose-split">
          <Button variant="primary" icon={Send} onClick={send.onSend} aria-keyshortcuts="Meta+Enter"
            data-reply-send={inline ? 'primary' : undefined} title={send.title}>{send.label}</Button>
          <div className="compose-tool-slot">
            <Button variant="primary" className="compose-caret" aria-label={laterLabel} title={laterLabel}
              aria-haspopup="menu" aria-expanded={popup === 'later'} onClick={() => toggle('later')} data-send-options>
              <ChevronDown aria-hidden="true" />
            </Button>
            {popup === 'later' && (
              <ComposePopover onClose={close}>
                <SendLaterMenu onSchedule={date => void store.scheduleDraftSend(date)} onClose={close} before={(alternate || reminderThread) && <>
                  {alternate && (
                    <ComposeMenuItem icon={alternate.icon} shortcut="⌘⇧↩" data-reply-send="secondary"
                      onSelect={() => { close(); alternate.onSend(); }}>{alternate.label}</ComposeMenuItem>
                  )}
                  {reminderThread && (
                    <ComposeMenuItem icon={Clock} hint={reminderThread.reminderAt ? 'Snoozed' : undefined}
                      onSelect={() => setPopup('reminder')}>Snooze conversation…</ComposeMenuItem>
                  )}
                </>} />
              </ComposePopover>
            )}
            {popup === 'reminder' && reminderThread && (
              <ComposePopover onClose={close} bare>
                <SnoozeMenu targetSubject={reminderThread.subject} onPick={date => store.snoozeThread(reminderThread, date)} onClose={close} />
              </ComposePopover>
            )}
          </div>
        </div>
        <div className="compose-tools" role="group" aria-label="Draft actions">
          <ComposeTool title="Formatting" icon={Type} expanded={formatting} controls={formatting ? formatId : undefined}
            onClick={() => setFormatting(value => !value)} />
          <ComposeTool title="Attach file" icon={Paperclip} onClick={() => void store.addAttachmentToDraft()} />
          {insertImage && <ComposeTool title="Insert inline image" icon={Image} onClick={insertImage} />}
          <ComposeTool title="Templates and snippets" icon={TextQuote} expanded={popup === 'templates'} onClick={() => toggle('templates')}>
            {popup === 'templates' && (
              <ComposePopover onClose={close}>
                <ComposeTemplatesMenu templates={store.settings.snippets.templates}
                  onInsertDefaultSnippet={() => actions.insertSnippet()} onInsertTemplate={actions.insertSnippet}
                  onSaveBodyAsSnippet={() => void actions.saveSnippet()} onClose={close} />
              </ComposePopover>
            )}
          </ComposeTool>
          <ComposeTool title={quickLink ? 'Insert scheduling link' : 'Scheduling links'} icon={CalendarPlus}
            expanded={quickLink ? undefined : popup === 'schedule'}
            onClick={() => quickLink ? void actions.insertSchedulingLink(defaultProvider) : toggle('schedule')}>
            {popup === 'schedule' && (
              <ComposePopover onClose={close}>
                <ComposeSchedulingMenu showSendLater={false} onScheduleSend={date => void store.scheduleDraftSend(date)}
                  onInsertGoogleMeet={() => void calendarAction(() => actions.insertSchedulingLink('googleMeet'))}
                  onInsertAvailability={() => void calendarAction(actions.insertAvailability)}
                  onInsertCalendly={() => void actions.insertSchedulingLink('calendly')}
                  onInsertCalCom={() => void actions.insertSchedulingLink('calCom')} onClose={close} />
              </ComposePopover>
            )}
          </ComposeTool>
          {extra}
          <ComposeTool title={inline ? 'AI assistant' : 'AI compose'} icon={Sparkles} tone="ai"
            disabledReason={aiReason} expanded={aiOpen && !aiReason} onClick={() => {
              if (canUseComposeAI(access) && !aiReason) toggleAI();
            }} />
        </div>
        <span className="flex-1" />
        {store.draftSaveStatusLabel && (
          <span className="ui-meta compose-saved" data-error={store.draftSaveStatus === 'error'} role="status">{store.draftSaveStatusLabel}</span>
        )}
        <ComposeTool title="Discard draft" tone="danger" icon={Trash2} onClick={() => store.discardDraft(draft.id)} />
      </div>
    </div>
  );
}
