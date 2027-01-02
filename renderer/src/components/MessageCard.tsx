import { memo, useState, useEffect, useMemo } from 'react';
import { ChevronUp, Copy, Ellipsis, FileCode, Forward, ImageOff, Languages, Reply, ReplyAll, UserRound } from 'lucide-react';
import { formatDateTime, formatFullDateTime, formatTime } from '../../../shared/dateFormat';
import type { MailMessage } from '../../../shared/types';
import { hasRenderableHtmlBody, resolveInlineCids } from '../../../shared/messageBody';
import { isCalendarInviteAttachment } from '../../../shared/calendar';
import { emitToast } from '../lib/toastBus';
import { showContact } from '../lib/shellState';
import { isInlineImage } from '../lib/threadHeader';
import { hasRemoteImages, SafeHtmlRenderer } from './SafeHtmlRenderer';
import { CalendarAwareMessageBody } from './CalendarAwareMessageBody';
import { RecipientList } from './RecipientList';
import { ActionMenu, type ActionMenuItem } from './reader/ActionMenu';
import { AttachmentChip, attachmentFetchId } from './reader/AttachmentChip';
import { RawMessageModal } from './reader/RawMessageModal';
import { sentByAccount } from './reader/reply/requests';
import { isQuoteMissing, MarkedText, QuoteMissing, QuoteOverlay } from './reader/source/QuoteMarks';
import { Avatar, Banner, Button } from './ui';
import './reader/reader.css';

export { RawMessageModal };

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

const NO_QUOTES: readonly string[] = [];

/** What can be done with one message. Keep the object stable between renders. */
export interface MessageActions {
  replyAll?: (message: MailMessage) => void;
  forward?: (message: MailMessage) => void;
  /** Translates the newest message with AI. */
  translate?: () => void;
}

export interface MessageCardProps {
  msg: MailMessage;
  defaultLoadImages: boolean;
  /** Words marked in the text: what the block above the messages refers to. */
  quotes?: readonly string[];
  /** The words that were asked for last; they may also be ones not in `quotes`. */
  currentQuote?: string | null;
  onQuote?: (quote: string) => void;
  onReply?: (message: MailMessage) => void;
  actions?: MessageActions;
  newest?: boolean;
  automated?: boolean;
  /** Absent for the message that always stays open. */
  onCollapse?: (messageId: string) => void;
}

export function messageMenu(msg: MailMessage, handlers: {
  onReply?: (message: MailMessage) => void; actions?: MessageActions; newest?: boolean; onContact?: () => void;
  onCopy: () => void; onOriginal: () => void; onCollapse?: (messageId: string) => void;
}): ActionMenuItem[] {
  const { onReply, actions = {}, newest, onContact, onCopy, onOriginal, onCollapse } = handlers;
  const { replyAll, forward, translate } = actions;
  const items: ActionMenuItem[] = [];
  if (onReply) items.push({ id: 'reply', label: 'Reply', icon: Reply, onSelect: () => onReply(msg) });
  if (replyAll) items.push({ id: 'replyAll', label: 'Reply all', icon: ReplyAll, onSelect: () => replyAll(msg) });
  if (forward) items.push({ id: 'forward', label: 'Forward', icon: Forward, onSelect: () => forward(msg) });
  const rest: ActionMenuItem[] = [];
  if (translate && newest) rest.push({ id: 'translate', label: 'Translate with AI', icon: Languages, tone: 'ai', onSelect: translate });
  if (onContact) rest.push({ id: 'contact', label: 'About this sender', icon: UserRound, onSelect: onContact });
  rest.push({ id: 'copy', label: 'Copy address', icon: Copy, onSelect: onCopy });
  rest.push({ id: 'original', label: 'Show original', icon: FileCode, onSelect: onOriginal });
  if (onCollapse) rest.push({ id: 'collapse', label: 'Collapse message', icon: ChevronUp, onSelect: () => onCollapse(msg.id) });
  if (items.length > 0) rest[0] = { ...rest[0], separatorBefore: true };
  return [...items, ...rest];
}

export const MessageCard = memo(function MessageCard({
  msg, defaultLoadImages, quotes = NO_QUOTES, currentQuote = null, onQuote, onReply, actions, newest, automated, onCollapse,
}: MessageCardProps) {
  const [imagesAllowed, setImagesAllowed] = useState(defaultLoadImages);
  const [showRawModal, setShowRawModal] = useState(false);
  // Body scans run once per body, not on every render (state changes, copy, images).
  const renderHtmlBody = useMemo(() => hasRenderableHtmlBody(msg.bodyHtml, msg.bodyPlain), [msg.bodyHtml, msg.bodyPlain]);
  const htmlBody = renderHtmlBody ? msg.bodyHtml || '' : '';
  const remoteImages = useMemo(() => (htmlBody ? hasRemoteImages(htmlBody) : false), [htmlBody]);
  const [inlineAttachmentData, setInlineAttachmentData] = useState<Record<string, string>>({});

  const htmlHasCidReferences = useMemo(() => /cid:/i.test(htmlBody), [htmlBody]);
  const inlineImageAttachments = useMemo(
    () => msg.attachments.filter(att => isInlineImage(att, htmlBody)),
    [msg.attachments, htmlBody]
  );
  const renderedHtml = useMemo(() => {
    if (!htmlBody) return '';
    const attachmentsWithData = msg.attachments.map(att => {
      const fetchId = attachmentFetchId(att);
      const hydratedData = fetchId ? inlineAttachmentData[fetchId] : undefined;
      if (!hydratedData || att.base64Data) return att;
      return { ...att, base64Data: hydratedData };
    });
    return resolveInlineCids(htmlBody, attachmentsWithData);
  }, [htmlBody, inlineAttachmentData, msg.attachments]);
  const visibleAttachments = useMemo(
    () => msg.attachments.filter(att => !isInlineImage(att, htmlBody)),
    [msg.attachments, htmlBody]
  );
  const hasCalendarInvite = useMemo(
    () => msg.attachments.some(isCalendarInviteAttachment),
    [msg.attachments],
  );

  useEffect(() => {
    setInlineAttachmentData({});
  }, [msg.id]);

  useEffect(() => {
    if (!htmlHasCidReferences || inlineImageAttachments.length === 0) return;

    let cancelled = false;
    const targets = inlineImageAttachments
      .map(att => attachmentFetchId(att))
      .filter((id): id is string => Boolean(id))
      .filter(id => !inlineAttachmentData[id]);

    if (targets.length === 0) return;

    void (async () => {
      const entries = await Promise.all(targets.map(async attachmentId => {
        try {
          const data = await window.electronAPI.fetchAttachmentData(msg.accountId, msg.id, attachmentId);
          return [attachmentId, data] as const;
        } catch (err) {
          console.error('Failed to hydrate inline attachment:', err);
          return null;
        }
      }));

      if (cancelled) return;
      setInlineAttachmentData(prev => {
        const next = { ...prev };
        for (const entry of entries) {
          if (entry) next[entry[0]] = entry[1];
        }
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [htmlHasCidReferences, inlineAttachmentData, inlineImageAttachments, msg.accountId, msg.id]);

  const copyEmail = () => {
    navigator.clipboard.writeText(msg.senderEmail)
      .then(() => emitToast({ type: 'success', message: 'Address copied.' }))
      .catch((error: unknown) => {
        console.error('Could not copy the address:', error);
        emitToast({ type: 'error', message: 'Could not copy the address.' });
      });
  };

  const plainBody = msg.bodyPlain || msg.snippet;
  const mine = sentByAccount(msg, msg.accountId);
  const name = msg.senderName || msg.senderEmail;
  const contact = mine || !msg.senderEmail ? undefined : () => showContact({ email: msg.senderEmail, name: msg.senderName || undefined, accountId: msg.accountId });
  const avatar = <Avatar name={name} seed={msg.senderEmail} size={34} automated={automated && !mine} />;
  const when = isToday(msg.receivedAt) ? `Today, ${formatTime(msg.receivedAt)}` : formatDateTime(msg.receivedAt);

  return (
    <article className="reader-letter">
      <header className="reader-person" data-email-search-skip="">
        {contact ? (
          <button type="button" className="reader-who" tabIndex={-1} aria-hidden="true" title={`About ${name}`} onClick={contact}>{avatar}</button>
        ) : avatar}
        <div className="reader-identity">
          <div className="reader-sender">
            {contact
              ? <button type="button" className="reader-name" title={`About ${name}`} onClick={contact}>{name}</button>
              : <strong className="reader-name">{mine ? 'You' : name}</strong>}
            {(mine || (msg.senderName && msg.senderName !== msg.senderEmail)) && <span className="ui-meta reader-address">{msg.senderEmail}</span>}
          </div>
          <div className="reader-to">
            <RecipientList label="to" recipients={msg.to || []} self={msg.accountId} />
            <RecipientList label="cc" recipients={msg.cc || []} self={msg.accountId} />
          </div>
        </div>
        <div className="reader-letter-tools">
          {onCollapse ? (
            <button type="button" className="ui-meta reader-time" title={`${formatFullDateTime(msg.receivedAt)} · Click to collapse`}
              aria-expanded="true" aria-label={`${formatFullDateTime(msg.receivedAt)}. Collapse message`} onClick={() => onCollapse(msg.id)}>
              <time dateTime={msg.receivedAt}>{when}</time>
            </button>
          ) : <time className="ui-meta reader-time" dateTime={msg.receivedAt} title={formatFullDateTime(msg.receivedAt)}>{when}</time>}
          <ActionMenu label={`Actions for the message from ${mine ? 'you' : name}`} triggerTitle="Message actions" testId="message"
            triggerClassName="ui-icon-btn print-hidden"
            items={messageMenu(msg, { onReply, actions, newest, onContact: contact, onCopy: copyEmail, onOriginal: () => setShowRawModal(true), onCollapse })}>
            <Ellipsis aria-hidden="true" />
          </ActionMenu>
        </div>
      </header>

      <div className="reader-letter-body">
        {remoteImages && !imagesAllowed && (
          <div className="print-hidden" data-email-search-skip="">
            <Banner icon={ImageOff} className="reader-images" actions={<Button size="sm" onClick={() => setImagesAllowed(true)}>Load images</Button>}>
              Remote images are blocked for privacy.
            </Banner>
          </div>
        )}

        {hasCalendarInvite || renderHtmlBody ? (
          <QuoteOverlay quotes={quotes} current={currentQuote}>
            {hasCalendarInvite
              ? <CalendarAwareMessageBody msg={msg} html={renderedHtml} loadRemoteImages={imagesAllowed} />
              : <SafeHtmlRenderer html={renderedHtml} loadRemoteImages={imagesAllowed} />}
          </QuoteOverlay>
        ) : (
          <>
            <pre className="reader-plain">
              <MarkedText text={plainBody} quotes={quotes} current={currentQuote} onQuote={onQuote} />
            </pre>
            {isQuoteMissing(plainBody, currentQuote) && <QuoteMissing />}
          </>
        )}

        {visibleAttachments.length > 0 && (
          <div className="reader-attachments" role="group" aria-label={`${visibleAttachments.length} ${visibleAttachments.length === 1 ? 'attachment' : 'attachments'}`}>
            {visibleAttachments.map((att) => (
              <AttachmentChip key={att.id} accountId={msg.accountId} messageId={msg.id} attachment={att} />
            ))}
          </div>
        )}
      </div>
      {showRawModal && (
        <RawMessageModal accountId={msg.accountId} messageId={msg.id} msg={msg} onClose={() => setShowRawModal(false)} />
      )}
    </article>
  );
});
