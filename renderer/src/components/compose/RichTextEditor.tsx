import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import {
  cleanPastedHtml,
  escapeHtml,
  htmlFragmentToPlainText,
  plainTextToHtmlFragment,
  sanitizeDraftHtmlFragment,
} from '../../../../shared/draftHtml';
import {
  SMART_COMPOSE_GHOST_SELECTOR,
  useSmartCompose,
  type SmartComposeConfig,
} from './useSmartCompose';
import {
  useSnippetExpansion,
  type SnippetExpansionConfig,
} from './useSnippetExpansion';

export interface RichTextEditorHandle {
  focus: () => void;
  focusAtStart: () => void;
  /** After the text written above the signature and the quote. */
  focusAtEndOfText?: () => void;
  execute: (command: string, value?: string) => void;
  insertHtml: (html: string) => void;
  insertText: (text: string) => void;
  replaceHtml: (html: string) => void;
  getSelectedText: () => string;
  getSelectionRange: () => Range | null;
  restoreSelectionRange: (range: Range) => void;
}

interface RichTextEditorProps {
  draftId: string;
  bodyPlain: string;
  bodyHtml?: string | null;
  placeholder: string;
  spellCheck?: boolean;
  fontSize?: 'compact' | 'normal' | 'large';
  editorClassName?: string;
  collapseQuotedText?: boolean;
  smartCompose?: SmartComposeConfig | null;
  snippets?: SnippetExpansionConfig | null;
  onChange: (bodyPlain: string, bodyHtml: string) => void;
  onImageFile?: (file: File) => Promise<string | null>;
  onDropFiles?: (files: readonly File[]) => Promise<void>;
}

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

// The three writing sizes, around the reading size.
const FONT_SIZE_CLASS: Record<'compact' | 'normal' | 'large', string> = {
  compact: 'text-[calc(13px*var(--font-scale))]',
  normal: 'text-[calc(14.5px*var(--font-scale))]',
  large: 'text-[calc(16.5px*var(--font-scale))]',
};

function htmlForInsertedText(text: string): string {
  return plainTextToHtmlFragment(text) || `<p>${escapeHtml(text)}</p>`;
}

/**
 * Serializes the editor without Smart Compose ghost spans. The ghost is
 * contenteditable=false UI chrome — its text must never reach a saved draft.
 */
function htmlWithoutSmartComposeGhosts(editor: HTMLElement): string {
  if (!editor.querySelector(SMART_COMPOSE_GHOST_SELECTOR)) return editor.innerHTML;
  const clone = editor.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(SMART_COMPOSE_GHOST_SELECTOR).forEach(node => node.remove());
  return clone.innerHTML;
}

export const RichTextEditor = forwardRef<RichTextEditorHandle, RichTextEditorProps>(function RichTextEditor({
  draftId,
  bodyPlain,
  bodyHtml,
  placeholder,
  spellCheck = true,
  fontSize = 'normal',
  editorClassName = '',
  collapseQuotedText = false,
  smartCompose = null,
  snippets = null,
  onChange,
  onImageFile,
  onDropFiles,
}, ref) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastDraftIdRef = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const lastShiftPressedRef = useRef(false);
  const [isEmpty, setIsEmpty] = useState(true);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const fileDragDepthRef = useRef(0);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      lastShiftPressedRef.current = e.shiftKey;
    };
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('keyup', handleKey, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('keyup', handleKey, true);
    };
  }, []);

  const emitChange = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const sanitized = sanitizeDraftHtmlFragment(htmlWithoutSmartComposeGhosts(editor));
    const plain = htmlFragmentToPlainText(sanitized);
    setIsEmpty(plain.trim().length === 0 && !editor.querySelector('img'));
    onChange(plain, sanitized);
  };

  // Moving focus to a toolbar button or its input can replace the system
  // selection. Never borrow a selection from the reader or another field.
  const selectionRange = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (range && editor?.contains(range.commonAncestorContainer)) return range.cloneRange();
    const saved = savedRange.current;
    return saved && editor?.contains(saved.commonAncestorContainer) ? saved.cloneRange() : null;
  };

  const restoreSelectionRange = (range: Range) => {
    const editor = editorRef.current;
    if (!editor?.contains(range.commonAncestorContainer)) return;
    editor.focus();
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const focusForCommand = () => {
    const range = selectionRange();
    smartComposeController.dismiss();
    if (range) restoreSelectionRange(range);
    else editorRef.current?.focus();
  };

  const insertHtml = (html: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    focusForCommand();
    document.execCommand('insertHTML', false, html);
    emitChange();
  };

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (lastDraftIdRef.current === draftId) return;

    const initialHtml = bodyHtml?.trim()
      ? sanitizeDraftHtmlFragment(bodyHtml)
      : plainTextToHtmlFragment(bodyPlain);
    savedRange.current = null;
    editor.innerHTML = initialHtml;
    setIsEmpty(htmlFragmentToPlainText(initialHtml).length === 0 && !editor.querySelector('img'));
    lastDraftIdRef.current = draftId;
  }, [bodyHtml, bodyPlain, draftId]);

  const smartComposeController = useSmartCompose({
    editorRef,
    draftId,
    config: smartCompose,
    emitChange,
  });

  const snippetExpansion = useSnippetExpansion({
    editorRef,
    config: snippets,
    emitChange,
  });

  useImperativeHandle(ref, () => ({
    focus: () => editorRef.current?.focus(),
    focusAtStart: () => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
      const range = document.createRange();
      range.setStart(editor, 0);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    },
    focusAtEndOfText: () => {
      const editor = editorRef.current;
      if (!editor) return;
      let last: Element | null = null;
      for (const block of Array.from(editor.children)) {
        if (block.matches('[data-dumka-signature], .gmail_signature, [data-dumka-quoted-reply], .gmail_quote')) break;
        if (block.textContent?.trim()) last = block;
      }
      editor.focus();
      const range = document.createRange();
      if (last) {
        range.selectNodeContents(last);
        range.collapse(false);
      } else {
        range.setStart(editor, 0);
        range.collapse(true);
      }
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    },
    execute: (command: string, value?: string) => {
      focusForCommand();
      document.execCommand(command, false, value);
      emitChange();
    },
    insertHtml,
    insertText: (text: string) => insertHtml(htmlForInsertedText(text)),
    replaceHtml: (html: string) => {
      const editor = editorRef.current;
      if (!editor) return;
      smartComposeController.dismiss();
      savedRange.current = null;
      editor.innerHTML = sanitizeDraftHtmlFragment(html);
      emitChange();
      editor.focus();
    },
    getSelectedText: () => selectionRange()?.toString() || '',
    getSelectionRange: selectionRange,
    restoreSelectionRange,
  }));

  const handleImageFiles = async (files: FileList | File[]) => {
    if (!onImageFile) return false;
    const imageFiles = Array.from(files).filter(isImageFile);
    if (imageFiles.length === 0) return false;

    for (const file of imageFiles) {
      const html = await onImageFile(file);
      if (html) {
        insertHtml(html);
      }
    }
    return true;
  };

  const hasDraggedFiles = (dataTransfer: DataTransfer): boolean => (
    Array.from(dataTransfer.types).includes('Files')
  );

  return (
    <div className="compose-writing relative flex min-h-0 min-w-0 flex-1">
      {isEmpty && (
        <div aria-hidden="true" className="compose-placeholder">
          {placeholder}
        </div>
      )}
      {isDraggingFiles && (
        <div className="compose-drop">
          Drop files to attach
        </div>
      )}
      <div
        ref={editorRef}
        contentEditable
        spellCheck={spellCheck}
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        onInput={() => {
          emitChange();
          smartComposeController.handleInput();
        }}
        onKeyDown={(event) => {
          // Tab priority: 1) Smart Compose ghost-accept, 2) snippet
          // Tab-expansion, 3) the browser's default Tab behavior. Non-Tab
          // keys only matter to Smart Compose ghost dismissal.
          if (smartComposeController.handleKeyDown(event)) return;
          if (event.key === 'Tab') snippetExpansion.handleTab(event);
        }}
        onBlur={() => {
          smartComposeController.handleBlur();
          savedRange.current = selectionRange();
        }}
        onCompositionStart={smartComposeController.handleCompositionStart}
        onCompositionEnd={smartComposeController.handleCompositionEnd}
        onPaste={(event) => {
          const clipboardData = event.clipboardData;
          if (!clipboardData) return;

          if (clipboardData.files.length > 0 && onImageFile) {
            const hasImage = Array.from(clipboardData.files).some(isImageFile);
            if (hasImage) {
              event.preventDefault();
              void handleImageFiles(clipboardData.files);
              return;
            }
          }

          const rawHtml = clipboardData.getData('text/html');
          const rawText = clipboardData.getData('text/plain');

          const isShiftPressed = lastShiftPressedRef.current || Boolean((event.nativeEvent as unknown as { shiftKey?: boolean }).shiftKey);

          // If Shift is held down (or no HTML is present), paste as plain text (Paste and Match Style)
          if (isShiftPressed || !rawHtml.trim()) {
            event.preventDefault();
            if (rawText) {
              document.execCommand('insertText', false, rawText);
              emitChange();
            }
            return;
          }

          // Clean rich HTML paste: strip external fonts, inline colors/styles while keeping structural tags
          const cleanedHtml = cleanPastedHtml(rawHtml);
          event.preventDefault();
          if (cleanedHtml) {
            document.execCommand('insertHTML', false, cleanedHtml);
            emitChange();
          } else if (rawText) {
            document.execCommand('insertText', false, rawText);
            emitChange();
          }
        }}
        onDragEnter={(event) => {
          if (!hasDraggedFiles(event.dataTransfer)) return;
          event.preventDefault();
          fileDragDepthRef.current += 1;
          setIsDraggingFiles(true);
        }}
        onDragOver={(event) => {
          if (!hasDraggedFiles(event.dataTransfer)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(event) => {
          if (!hasDraggedFiles(event.dataTransfer)) return;
          fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
          if (fileDragDepthRef.current === 0) setIsDraggingFiles(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer?.files.length) return;
          event.preventDefault();
          fileDragDepthRef.current = 0;
          setIsDraggingFiles(false);
          const files = Array.from(event.dataTransfer.files);
          if (onDropFiles) {
            void onDropFiles(files);
            return;
          }
          void handleImageFiles(files);
        }}
        className={`rich-compose-editor ${collapseQuotedText ? 'rich-compose-editor--quotes-collapsed' : ''} min-h-0 min-w-0 flex-1 overflow-y-auto ${FONT_SIZE_CLASS[fontSize]} leading-[1.55] text-[var(--text-primary)] outline-none ${editorClassName}`}
      />
    </div>
  );
});
