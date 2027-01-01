import { memo, useState, useEffect, useMemo, useRef } from 'react';
import { formatDateTime, formatFullDateTime, formatTime } from '../../../shared/dateFormat';
import { nameInitials } from '../../../shared/threadCounterparty';
import { AttachmentMetadata, MailMessage } from '../../../shared/types';
import { Check, Copy, Paperclip, Download, ImageOff, X, RefreshCw, FileCode, ChevronUp, ChevronDown, ExternalLink, Reply } from 'lucide-react';
import { hasRemoteImages, SafeHtmlRenderer } from './SafeHtmlRenderer';
import { hasRenderableHtmlBody, resolveInlineCids } from '../../../shared/messageBody';
import { isCalendarInviteAttachment } from '../../../shared/calendar';
import { canOpenExternally, formatByteSize } from '../../../shared/attachments';
import { emitToast } from '../lib/toastBus';
import { CalendarAwareMessageBody } from './CalendarAwareMessageBody';
import { RecipientList } from './RecipientList';
import { isQuoteMissing, MarkedText, QuoteMissing, QuoteOverlay } from './reader/source/QuoteMarks';
import './reader/reader.css';

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

const NO_QUOTES: readonly string[] = [];

interface MessageCardProps {
  msg: MailMessage;
  defaultLoadImages: boolean;
  /** Sentences marked in the text: the questions listed below the conversation. */
  quotes?: readonly string[];
  /** The sentence that was asked for last; it may also be one that is not in `quotes`. */
  currentQuote?: string | null;
  onQuote?: (quote: string) => void;
  onReply?: (message: MailMessage) => void;
}

export const MessageCard = memo(function MessageCard({
  msg, defaultLoadImages, quotes = NO_QUOTES, currentQuote = null, onQuote, onReply,
}: MessageCardProps) {
  const [imagesAllowed, setImagesAllowed] = useState(defaultLoadImages);
  const [copied, setCopied] = useState(false);
  const [showRawModal, setShowRawModal] = useState(false);
  // Body scans run once per body, not on every render (state changes, copy, images).
  const renderHtmlBody = useMemo(() => hasRenderableHtmlBody(msg.bodyHtml, msg.bodyPlain), [msg.bodyHtml, msg.bodyPlain]);
  const htmlBody = renderHtmlBody ? msg.bodyHtml || '' : '';
  const remoteImages = useMemo(() => (htmlBody ? hasRemoteImages(htmlBody) : false), [htmlBody]);
  const initials = nameInitials(msg.senderName, msg.senderEmail);
  const [inlineAttachmentData, setInlineAttachmentData] = useState<Record<string, string>>({});

  const htmlHasCidReferences = useMemo(() => /cid:/i.test(htmlBody), [htmlBody]);
  const inlineImageAttachments = useMemo(
    () => msg.attachments.filter(att => shouldTreatAsInlineImage(att, htmlBody)),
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
    () => msg.attachments.filter(att => !shouldTreatAsInlineImage(att, htmlBody)),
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
    try { navigator.clipboard.writeText(msg.senderEmail); } catch { /* clipboard unavailable */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const plainBody = msg.bodyPlain || msg.snippet;

  return (
    <article className="dm-message-card reader-letter">
      <div className="dm-message-accent" aria-hidden="true" />
      <div className="reader-letter-inner">
        <div className="reader-person">
          <div className="reader-avatar" aria-hidden="true">{initials}</div>
          <div className="reader-identity" data-email-search-skip="">
            <div className="reader-sender">
              <strong>{msg.senderName || msg.senderEmail}</strong>
              {msg.senderName && msg.senderName !== msg.senderEmail && <span>{msg.senderEmail}</span>}
              <button
                type="button"
                onClick={copyEmail}
                title="Copy email address"
                aria-label={copied ? 'Email address copied' : `Copy ${msg.senderEmail}`}
                className="reader-icon reader-icon-small print-hidden"
              >
                {copied ? <Check aria-hidden="true" className="text-[var(--success-solid)]" /> : <Copy aria-hidden="true" />}
              </button>
            </div>
            <RecipientList label="To" recipients={msg.to || []} />
            <RecipientList label="Cc" recipients={msg.cc || []} />
          </div>
          <div className="reader-letter-tools">
            <time dateTime={msg.receivedAt} title={formatFullDateTime(msg.receivedAt)}>{isToday(msg.receivedAt) ? formatTime(msg.receivedAt) : formatDateTime(msg.receivedAt)}</time>
            <button
              type="button"
              onClick={() => setShowRawModal(true)}
              title="Show original (raw message source)"
              aria-label="Show original"
              className="reader-icon print-hidden"
            >
              <FileCode aria-hidden="true" />
            </button>
            {onReply && (
              <button
                type="button"
                onClick={() => onReply(msg)}
                title={`Reply to ${msg.senderName || msg.senderEmail}`}
                aria-label={`Reply to ${msg.senderName || msg.senderEmail}`}
                className="reader-icon print-hidden"
              >
                <Reply aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Remote image gate banner */}
        {remoteImages && !imagesAllowed && (
          <button type="button" onClick={() => setImagesAllowed(true)} className="reader-images print-hidden">
            <ImageOff aria-hidden="true" />
            <span>Remote images blocked for privacy.</span>
            <strong>Load images</strong>
          </button>
        )}

        {/* Body */}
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

        {/* Attachments */}
        {visibleAttachments.length > 0 && (
          <div className="reader-attachments" role="group" aria-label={`${visibleAttachments.length} ${visibleAttachments.length === 1 ? 'attachment' : 'attachments'}`}>
            {visibleAttachments.map((att) => (
              <AttachmentChip key={att.id} accountId={msg.accountId} messageId={msg.id} attachment={att} />
            ))}
          </div>
        )}
      </div>
      {showRawModal && (
        <RawMessageModal
          accountId={msg.accountId}
          messageId={msg.id}
          msg={msg}
          onClose={() => setShowRawModal(false)}
        />
      )}
    </article>
  );
});

function attachmentFetchId(att: AttachmentMetadata): string | null {
  return att.attachmentId || att.id || null;
}

function AttachmentChip({
  accountId,
  messageId,
  attachment,
}: {
  accountId: string;
  messageId: string;
  attachment: AttachmentMetadata;
}) {
  const [busy, setBusy] = useState<'open' | 'download' | null>(null);
  const fetchId = attachmentFetchId(attachment) || attachment.id;
  const openable = canOpenExternally(attachment.mimeType || '', attachment.filename);
  const sizeLabel = formatByteSize(attachment.sizeBytes);

  const payloadOptions = attachment.base64Data
    ? { base64Data: attachment.base64Data }
    : undefined;

  const handleOpen = async () => {
    if (busy) return;
    setBusy('open');
    try {
      const result = await window.electronAPI.openAttachment(
        accountId,
        messageId,
        fetchId,
        attachment.filename,
        attachment.mimeType || '',
        payloadOptions,
      );
      if (!result.ok) {
        emitToast({
          type: result.reason === 'unsafe' ? 'warning' : 'error',
          message: result.message,
        });
      }
    } catch (err: any) {
      emitToast({ type: 'error', message: err?.message || 'Failed to open attachment' });
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async (saveAs = false) => {
    if (busy) return;
    setBusy('download');
    try {
      const result = await window.electronAPI.downloadAttachment(
        accountId,
        messageId,
        fetchId,
        attachment.filename,
        { ...payloadOptions, saveAs },
      );
      if (!result.ok) {
        // User cancelled Save As — silent.
        return;
      }
      const savedName = result.filePath.split(/[\\/]/).pop() || attachment.filename;
      emitToast({
        type: 'success',
        message: `Saved ${savedName}`,
        actionLabel: 'Show in Folder',
        onAction: () => { void window.electronAPI.revealInFolder(result.filePath); },
        duration: 5000,
      });
    } catch (err: any) {
      emitToast({ type: 'error', message: err?.message || 'Failed to download attachment' });
    } finally {
      setBusy(null);
    }
  };

  const openTitle = openable ? `Open ${attachment.filename}` : 'This type cannot be opened automatically. Use Download.';
  const name = (
    <>
      <Paperclip aria-hidden="true" />
      <span className="reader-file-name">{attachment.filename}</span>
      <span className="reader-file-size">{sizeLabel}</span>
    </>
  );

  return (
    <div className="reader-file" data-busy={busy ? '' : undefined} aria-busy={busy !== null}>
      {openable ? (
        <button type="button" onClick={() => void handleOpen()} disabled={busy !== null} title={openTitle} className="reader-file-open">
          {name}
          <ExternalLink aria-hidden="true" />
        </button>
      ) : (
        <span className="reader-file-open" title={openTitle}>{name}</span>
      )}
      <button
        type="button"
        onClick={(e) => void handleDownload(e.shiftKey)}
        disabled={busy !== null}
        title="Download attachment (Shift+click for Save As…)"
        aria-label={`Download ${attachment.filename}`}
        className="reader-icon reader-icon-small print-hidden"
      >
        <Download aria-hidden="true" />
      </button>
    </div>
  );
}

function shouldTreatAsInlineImage(att: AttachmentMetadata, html: string): boolean {
  if (!html || !/cid:/i.test(html)) return false;
  const isImage = att.mimeType.toLowerCase().startsWith('image/');
  if (!isImage) return false;
  return att.isInline === true || Boolean(att.contentId) || att.filename.toLowerCase() === 'inline';
}

export function RawMessageModal({
  accountId,
  messageId,
  onClose,
  msg
}: {
  accountId: string;
  messageId: string;
  onClose: () => void;
  msg: MailMessage;
}) {
  const [rawText, setRawText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [wrapLines, setWrapLines] = useState<boolean>(true);

  // Search states
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(0);

  const preRef = useRef<HTMLPreElement>(null);

  // Compute total matches
  const matchesCount = searchQuery 
    ? (rawText.match(new RegExp(searchQuery.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'), 'gi')) || []).length 
    : 0;

  // Next / Prev match navigation
  const nextMatch = () => {
    if (matchesCount > 0) {
      setActiveMatchIndex((prev) => (prev + 1) % matchesCount);
    }
  };

  const prevMatch = () => {
    if (matchesCount > 0) {
      setActiveMatchIndex((prev) => (prev - 1 + matchesCount) % matchesCount);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        prevMatch();
      } else {
        nextMatch();
      }
    }
  };

  useEffect(() => {
    let active = true;
    const fetchRaw = async () => {
      try {
        setLoading(true);
        setError(null);
        const text = await window.electronAPI.fetchRawMessage(accountId, messageId);
        if (active) {
          setRawText(text);
          setLoading(false);
        }
      } catch (err: any) {
        if (active) {
          setError(err.message || 'Failed to fetch raw message source');
          setLoading(false);
        }
      }
    };
    fetchRaw();
    return () => {
      active = false;
    };
  }, [accountId, messageId]);

  // Global keydown handler inside modal: esc to close search/modal, cmd+f to search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdF = (window.navigator.platform.includes('Mac') ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'f';
      
      if (isCmdF) {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => {
          const inputEl = document.getElementById('raw-search-input');
          if (inputEl) {
            (inputEl as HTMLInputElement).focus();
            (inputEl as HTMLInputElement).select();
          }
        }, 50);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchOpen, onClose]);

  // Scroll active match into view
  useEffect(() => {
    if (searchOpen && searchQuery && preRef.current) {
      const activeEl = preRef.current.querySelector(`mark[data-match-idx="${activeMatchIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [activeMatchIndex, searchQuery, searchOpen]);

  const copyToClipboard = () => {
    try {
      navigator.clipboard.writeText(rawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const downloadEml = () => {
    try {
      const blob = new Blob([rawText], { type: 'message/rfc822' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${msg.subject ? msg.subject.replace(/[^a-z0-9]/gi, '_').toLowerCase() : 'message'}_${messageId}.eml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download eml: ', err);
    }
  };

  // Generate highlighted text elements
  const renderContent = () => {
    if (!searchQuery) {
      return rawText;
    }

    const escaped = searchQuery.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = rawText.split(regex);
    
    let matchCounter = 0;
    const elements = [];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.toLowerCase() === searchQuery.toLowerCase()) {
        const currentMatchIdx = matchCounter++;
        const isActive = currentMatchIdx === activeMatchIndex;
        elements.push(
          <mark 
            key={i} 
            data-match-idx={currentMatchIdx}
            className={`rounded-[2px] px-0.5 font-semibold select-text transition-colors ${
              isActive 
                ? 'bg-[var(--accent-fill)] text-[var(--on-accent)] shadow-[0_0_0_2px_var(--accent)] animate-pulse' 
                : 'bg-[var(--warning)]/40 text-[var(--text-primary)] border-b border-[var(--warning)]'
            }`}
          >
            {part}
          </mark>
        );
      } else {
        elements.push(part);
      }
    }
    
    return elements;
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[100] flex items-center justify-center p-6 animate-fade-in" onClick={onClose}>
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="raw-message-title"
        className="dm-overlay w-full max-w-5xl h-[85vh] bg-[var(--panel-bg)] border border-[var(--strong-border)] rounded-xl shadow-2xl flex flex-col overflow-hidden scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2.5">
            <FileCode className="w-5 h-5 text-[var(--accent-ink)]" />
            <div>
              <h3 id="raw-message-title" className="text-[calc(14px*var(--font-scale))] font-semibold text-[var(--text-primary)]">Original Message Source</h3>
              <p className="text-[calc(11px*var(--font-scale))] text-[var(--text-tertiary)]">RFC 822 format & complete headers (Press Cmd+F / Ctrl+F to search)</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--hover-row)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Info Grid (Parsed Metadata summary at top of modal) */}
        <div className="px-6 py-3 bg-[var(--rail-bg)] border-b border-[var(--border)] text-[calc(11px*var(--font-scale))] text-[var(--text-secondary)] grid grid-cols-[80px_1fr] gap-x-4 gap-y-1.5 shrink-0">
          <span className="font-semibold text-[var(--text-tertiary)]">Message ID:</span>
          <span className="font-mono text-[calc(10px*var(--font-scale))] select-all truncate">{msg.id}</span>
          
          <span className="font-semibold text-[var(--text-tertiary)]">Subject:</span>
          <span className="truncate">{msg.subject || '(No Subject)'}</span>

          <span className="font-semibold text-[var(--text-tertiary)]">From:</span>
          <span className="truncate">{msg.senderName ? `${msg.senderName} <${msg.senderEmail}>` : msg.senderEmail}</span>

          <span className="font-semibold text-[var(--text-tertiary)]">Date:</span>
          <span>{formatFullDateTime(msg.receivedAt)}</span>
        </div>

        {/* Toolbar Controls */}
        <div className="flex items-center justify-between px-6 py-3 border-b border-[var(--border)] shrink-0 bg-[var(--panel-bg)]">
          <div className="flex items-center gap-2">
            <button
              onClick={copyToClipboard}
              disabled={loading || !!error}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--raised-surface)] border border-[var(--border)] rounded-md text-[calc(11px*var(--font-scale))] text-[var(--text-primary)] hover:border-[var(--text-secondary)] disabled:opacity-50 cursor-pointer transition-all"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--success-solid)]" />
                  <span className="text-[var(--success-solid)] font-medium">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Copy to clipboard</span>
                </>
              )}
            </button>
            <button
              onClick={downloadEml}
              disabled={loading || !!error}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--raised-surface)] border border-[var(--border)] rounded-md text-[calc(11px*var(--font-scale))] text-[var(--text-primary)] hover:border-[var(--text-secondary)] disabled:opacity-50 cursor-pointer transition-all"
            >
              <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>Download .eml</span>
            </button>
            <button
              onClick={() => {
                setSearchOpen(true);
                setTimeout(() => {
                  const inputEl = document.getElementById('raw-search-input');
                  if (inputEl) {
                    (inputEl as HTMLInputElement).focus();
                    (inputEl as HTMLInputElement).select();
                  }
                }, 50);
              }}
              disabled={loading || !!error}
              className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-md text-[calc(11px*var(--font-scale))] transition-all cursor-pointer ${
                searchOpen
                  ? 'bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--accent-ink)] font-medium'
                  : 'bg-[var(--raised-surface)] border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--text-secondary)]'
              }`}
            >
              <span>Search (Cmd+F)</span>
            </button>
          </div>

          <label className="flex items-center gap-2 text-[calc(11px*var(--font-scale))] text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={wrapLines}
              onChange={(e) => setWrapLines(e.target.checked)}
              className="w-3.5 h-3.5 accent-[var(--accent)] border-[var(--border)] rounded cursor-pointer"
            />
            <span>Wrap lines</span>
          </label>
        </div>

        {/* Modal Content / Text Area */}
        <div className="flex-1 min-h-0 bg-[var(--app-bg)] relative flex flex-col">
          {/* Floating Search Bar */}
          {searchOpen && (
            <div className="dm-overlay absolute top-4 right-6 z-20 flex items-center gap-2 px-3 py-1.5 bg-[var(--panel-bg)] border border-[var(--strong-border)] rounded-lg shadow-xl animate-fade-in select-none">
              <input
                id="raw-search-input"
                type="text"
                placeholder="Find in text…"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveMatchIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                className="w-48 bg-transparent border-0 outline-none text-[calc(11px*var(--font-scale))] text-[var(--text-primary)] placeholder-[var(--text-tertiary)]"
              />
              {searchQuery && (
                <span className="text-[calc(11px*var(--font-scale))] text-[var(--text-tertiary)] px-1 border-r border-[var(--border)] shrink-0 font-medium">
                  {matchesCount > 0 ? `${activeMatchIndex + 1} of ${matchesCount}` : '0 of 0'}
                </span>
              )}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={prevMatch}
                  title="Previous match (Shift+Enter)"
                  className="p-1 rounded hover:bg-[var(--hover-row)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={nextMatch}
                  title="Next match (Enter)"
                  className="p-1 rounded hover:bg-[var(--hover-row)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="p-1 rounded hover:bg-[var(--hover-row)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--app-bg)]">
              <RefreshCw className="w-6 h-6 animate-spin text-[var(--accent-ink)]" />
              <span className="text-[calc(12px*var(--font-scale))] text-[var(--text-secondary)] font-medium">Fetching original message source…</span>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--app-bg)]">
              <div className="text-[var(--danger-solid)] font-semibold text-[calc(13px*var(--font-scale))] mb-2">Error Loading Message</div>
              <div className="text-[var(--text-secondary)] text-[calc(12px*var(--font-scale))] max-w-md mb-4">{error}</div>
              <button
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  window.electronAPI.fetchRawMessage(accountId, messageId)
                    .then(text => { setRawText(text); setLoading(false); })
                    .catch(err => { setError(err.message || 'Failed to fetch raw message source'); setLoading(false); });
                }}
                className="px-4 py-2 bg-[var(--accent-fill)] text-[var(--on-accent)] rounded-md text-[calc(12px*var(--font-scale))] font-medium cursor-pointer hover:opacity-90 transition-opacity"
              >
                Retry
              </button>
            </div>
          ) : (
            <pre 
              ref={preRef}
              className={`w-full h-full p-6 font-mono text-[calc(11px*var(--font-scale))] text-[var(--text-primary)] overflow-auto select-text leading-relaxed bg-[var(--app-bg)] ${
                wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre overflow-x-auto'
              }`}
            >
              {renderContent()}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
