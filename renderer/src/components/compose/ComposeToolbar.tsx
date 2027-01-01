import { useRef, useState, type ReactNode } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Braces, Calendar, CalendarClock, CalendarPlus,
  Clock, Eraser, Image, Italic, Link, List, ListOrdered, Palette, Paperclip, Sparkles,
  Strikethrough, Trash2, Underline, type LucideIcon,
} from 'lucide-react';
import { escapeHtml } from '../../../../shared/draftHtml';
import { useAppStore } from '../../stores/AppStore';
import { SnoozeMenu } from '../SnoozeMenu';
import { canUseComposeAI } from './composeAI';
import { composeActions } from './ComposeActions';
import { ComposePopover } from './ComposePopover';
import { ComposeSchedulingMenu } from './ComposeSchedulingMenu';
import { ComposeTemplatesMenu } from './ComposeTemplatesMenu';
import { LinkPopover } from './LinkPopover';
import { SendLaterMenu } from './SendLaterMenu';
import type { DraftEditorProps } from './DraftBody';
import './compose.css';

type Popup = 'link' | 'templates' | 'schedule' | 'later' | 'reminder';

function Tool({ title, icon: Icon, active, onClick, expanded, disabledReason, tone, children }: {
  title: string;
  icon: LucideIcon;
  active?: boolean;
  onClick: () => void;
  expanded?: boolean;
  disabledReason?: string;
  tone?: 'ai' | 'danger';
  children?: ReactNode;
}) {
  return (
    <div className="compose-tool-slot">
      <button type="button" className="compose-tool" aria-label={title} aria-expanded={expanded}
        title={disabledReason ? `${title} — ${disabledReason}` : title}
        aria-description={disabledReason} disabled={Boolean(disabledReason)}
        data-active={active || undefined} data-tone={tone}
        onMouseDown={event => event.preventDefault()} onClick={onClick}>
        <Icon size={16} aria-hidden="true" />
      </button>
      {children}
    </div>
  );
}

interface ComposeToolbarProps extends DraftEditorProps {
  inline?: boolean;
  sendButton?: ReactNode;
  insertImage?: () => void;
  aiOpen: boolean;
  toggleAI: () => void;
}

export function ComposeToolbar({ draft, editorRef, inline, sendButton, insertImage, aiOpen, toggleAI }: ComposeToolbarProps) {
  const store = useAppStore();
  const [popup, setPopup] = useState<Popup | null>(null);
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

  return (
    <div className="compose-toolbar" role="toolbar" aria-label="Formatting and attachments">
      {sendButton}
      <div className="compose-tools" role="group" aria-label="Formatting">
        <Tool title="Bold" icon={Bold} onClick={() => execute('bold')} />
        <Tool title="Italic" icon={Italic} onClick={() => execute('italic')} />
        <Tool title="Underline" icon={Underline} onClick={() => execute('underline')} />
        {!inline && <Tool title="Strikethrough" icon={Strikethrough} onClick={() => execute('strikeThrough')} />}
        <Tool title="Bullet list" icon={List} onClick={() => execute('insertUnorderedList')} />
        <Tool title="Numbered list" icon={ListOrdered} onClick={() => execute('insertOrderedList')} />
        <Tool title="Link" icon={Link} expanded={popup === 'link'} onClick={() => {
          setLinkSelection(editorRef.current?.getSelectionRange() ?? null);
          toggle('link');
        }}>
          {popup === 'link' && (
            <ComposePopover onClose={close}>
              <LinkPopover selectedText={linkSelection?.toString() || ''} onSubmit={insertLink} onCancel={close} />
            </ComposePopover>
          )}
        </Tool>
        {!inline && <>
          <Tool title="Align left" icon={AlignLeft} onClick={() => execute('justifyLeft')} />
          <Tool title="Align center" icon={AlignCenter} onClick={() => execute('justifyCenter')} />
          <Tool title="Align right" icon={AlignRight} onClick={() => execute('justifyRight')} />
          <label title="Text color" className="compose-tool">
            <Palette size={16} aria-hidden="true" />
            <input type="color" aria-label="Text color" className="sr-only"
              onChange={event => editorRef.current?.execute('foreColor', event.target.value)} />
          </label>
          <Tool title="Clear formatting" icon={Eraser} onClick={() => execute('removeFormat')} />
        </>}
      </div>
      <div className="compose-tools compose-insert" role="group" aria-label="Draft actions">
        <Tool title="Attach file" icon={Paperclip} onClick={() => void store.addAttachmentToDraft()} />
        {insertImage && <Tool title="Insert inline image" icon={Image} onClick={insertImage} />}
        <Tool title="Templates and snippets" icon={Braces} expanded={popup === 'templates'} onClick={() => toggle('templates')}>
          {popup === 'templates' && (
            <ComposePopover onClose={close}>
              <ComposeTemplatesMenu templates={store.settings.snippets.templates}
                onInsertDefaultSnippet={() => actions.insertSnippet()} onInsertTemplate={actions.insertSnippet}
                onSaveBodyAsSnippet={() => void actions.saveSnippet()} onClose={close} />
            </ComposePopover>
          )}
        </Tool>
        <Tool title={inline ? 'Insert scheduling link' : 'Scheduling links'} icon={inline ? Calendar : CalendarPlus}
          active={Boolean(!inline && draft.sendAt)} expanded={quickLink ? undefined : popup === 'schedule'}
          onClick={() => quickLink ? void actions.insertSchedulingLink(defaultProvider) : toggle('schedule')}>
          {popup === 'schedule' && (
            <ComposePopover onClose={close}>
              <ComposeSchedulingMenu showSendLater={!inline} onScheduleSend={date => void store.scheduleDraftSend(date)}
                onInsertGoogleMeet={() => void calendarAction(() => actions.insertSchedulingLink('googleMeet'))}
                onInsertAvailability={() => void calendarAction(actions.insertAvailability)}
                onInsertCalendly={() => void actions.insertSchedulingLink('calendly')}
                onInsertCalCom={() => void actions.insertSchedulingLink('calCom')} onClose={close} />
            </ComposePopover>
          )}
        </Tool>
        {inline && (
          <Tool title="Send later" icon={Clock} active={Boolean(draft.sendAt)}
            expanded={popup === 'later'} onClick={() => toggle('later')}>
            {popup === 'later' && (
              <ComposePopover onClose={close}>
                <SendLaterMenu onSchedule={date => void store.scheduleDraftSend(date)} onClose={close} />
              </ComposePopover>
            )}
          </Tool>
        )}
        {reminderThread && (
          <Tool title="Later: bring this conversation back" icon={CalendarClock} active={Boolean(reminderThread.reminderAt)}
            expanded={popup === 'reminder'} onClick={() => toggle('reminder')}>
            {popup === 'reminder' && (
              <ComposePopover onClose={close}>
                <SnoozeMenu targetSubject={reminderThread.subject} onPick={date => store.snoozeThread(reminderThread, date)}
                  onClose={close} />
              </ComposePopover>
            )}
          </Tool>
        )}
        <Tool title={inline ? 'AI assistant' : 'AI compose'} icon={Sparkles} tone="ai"
          disabledReason={aiReason} expanded={aiOpen && !aiReason} onClick={() => {
            if (canUseComposeAI(access) && !aiReason) toggleAI();
          }} />
        <Tool title="Discard draft" tone="danger" icon={Trash2} onClick={() => store.discardDraft(draft.id)} />
      </div>
      {inline && store.draftSaveStatusLabel && (
        <span className="compose-saved" data-error={store.draftSaveStatus === 'error'} role="status">
          {store.draftSaveStatusLabel}
        </span>
      )}
    </div>
  );
}
