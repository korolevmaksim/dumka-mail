import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, LoaderCircle, Search, TriangleAlert, X } from 'lucide-react';
import { formatFullDateTime } from '../../../../shared/dateFormat';
import type { MailMessage } from '../../../../shared/types';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { Button, EmptyState, IconButton, Switch } from '../ui';
import { FindBar } from './FindBar';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function RawMessageModal({ accountId, messageId, onClose, msg }: {
  accountId: string; messageId: string; onClose: () => void; msg: MailMessage;
}) {
  const [raw, setRaw] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pre = useRef<HTMLPreElement>(null);
  const titleId = useId();

  useDialogFocus(dialog, closeRef, onClose);
  const stopFinding = useCallback(() => { setFinding(false); setQuery(''); }, []);
  useEscapeLayer(finding, stopFinding);
  const find = useCallback(() => {
    setFinding(true);
    setTimeout(() => {
      const input = document.getElementById('raw-search-input');
      if (input instanceof HTMLInputElement) { input.focus(); input.select(); }
    }, 30);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    window.electronAPI.fetchRawMessage(accountId, messageId)
      .then(text => { if (active) setRaw(text); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error && cause.message ? cause.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : 'The original message could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [accountId, attempt, messageId]);

  useEffect(() => {
    // Capture, so the conversation behind does not open its own find bar.
    const onKey = (event: KeyboardEvent) => {
      const mod = window.navigator.platform.includes('Mac') ? event.metaKey : event.ctrlKey;
      if (!mod || event.key.toLowerCase() !== 'f') return;
      event.preventDefault();
      event.stopPropagation();
      find();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [find]);

  const parts = useMemo(() => (query ? raw.split(new RegExp(`(${escapeRegExp(query)})`, 'gi')) : [raw]), [query, raw]);
  const count = Math.floor(parts.length / 2);
  const step = (by: number) => { if (count > 0) setIndex(current => (current + by + count) % count); };

  useEffect(() => {
    if (finding && query) pre.current?.querySelector('mark[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [finding, index, query]);

  const copy = () => {
    navigator.clipboard.writeText(raw).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch((cause: unknown) => console.error('Could not copy the message:', cause));
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([raw], { type: 'message/rfc822' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${msg.subject ? msg.subject.replace(/[^a-z0-9]/gi, '_').toLowerCase() : 'message'}_${messageId}.eml`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const content: ReactNode = count === 0 ? raw : parts.map((part, position) => (position % 2 === 1
    ? <mark key={position} data-active={(position - 1) / 2 === index ? '' : undefined}>{part}</mark>
    : part));
  const unavailable = loading || Boolean(error);

  const surface = (
    <div className="ui-scrim" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} className="ui-dialog reader-raw"
        onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
        <header className="ui-dialog-head">
          <h2 id={titleId}>Original message</h2>
          <IconButton ref={closeRef} icon={X} label="Close" onClick={onClose} />
        </header>
        <dl className="reader-raw-meta">
          <dt>Subject</dt><dd>{msg.subject || '(no subject)'}</dd>
          <dt>From</dt><dd>{msg.senderName ? `${msg.senderName} <${msg.senderEmail}>` : msg.senderEmail}</dd>
          <dt>Date</dt><dd>{formatFullDateTime(msg.receivedAt)}</dd>
          <dt>Message ID</dt><dd className="select-all font-mono">{msg.id}</dd>
        </dl>
        <div className="reader-raw-tools">
          <Button size="sm" icon={copied ? Check : Copy} disabled={unavailable} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
          <Button size="sm" icon={Download} disabled={unavailable} onClick={download}>Download .eml</Button>
          <Button size="sm" icon={Search} disabled={unavailable} aria-pressed={finding} title="Find (⌘F)" onClick={find}>Find</Button>
          <span className="reader-raw-wrap"><Switch checked={wrap} onChange={setWrap} label="Wrap lines" />Wrap lines</span>
        </div>
        <div className="reader-raw-body">
          {finding && (
            <FindBar id="raw-search-input" label="Find in text" query={query} count={count} index={index}
              onQuery={value => { setQuery(value); setIndex(0); }} onNext={() => step(1)} onPrev={() => step(-1)} onClose={stopFinding} />
          )}
          {loading ? (
            <p className="reader-raw-status" role="status"><LoaderCircle aria-hidden="true" className="animate-spin" />Loading the original message…</p>
          ) : error ? (
            <EmptyState icon={TriangleAlert} title="Could not load the message" actions={<Button onClick={() => setAttempt(value => value + 1)}>Try again</Button>}>{error}</EmptyState>
          ) : (
            <pre ref={pre} tabIndex={0} data-wrap={wrap}>{content}</pre>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? surface : createPortal(surface, document.body);
}
