import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../ui';
import { normalizeLinkUrl } from '../../lib/linkUrl';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';

interface LinkPopoverProps {
  selectedText: string;
  onSubmit: (url: string) => void;
  onCancel: () => void;
  className?: string;
}

export function LinkPopover({ selectedText, onSubmit, onCancel, className = '' }: LinkPopoverProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Esc closes the popover wherever focus is, never the draft behind it.
  useEscapeLayer(true, onCancel);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = () => {
    const normalized = normalizeLinkUrl(url);
    if (!normalized) {
      setError('Enter an http, https, or mailto link.');
      return;
    }
    onSubmit(normalized);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div role="group" aria-label="Insert link" className={`compose-menu compose-form ${className}`}>
      <label className="compose-form-label">
        {selectedText ? 'Link selected text' : 'Insert link'}
        <input ref={inputRef} type="url" aria-label="Link address" aria-invalid={Boolean(error)} value={url}
          onChange={(event) => { setUrl(event.target.value); setError(null); }}
          onKeyDown={handleKeyDown} placeholder="https://example.com" className="ui-input" />
      </label>
      {error && <p role="alert" className="compose-error">{error}</p>}
      <div className="compose-form-actions">
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" variant="primary" onClick={submit}>Insert</Button>
      </div>
    </div>
  );
}
