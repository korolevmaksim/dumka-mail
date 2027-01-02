import { Save, TextQuote } from 'lucide-react';
import type { SnippetTemplate } from '../../../../shared/types';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { MenuLabel, MenuSeparator } from '../ui';
import { ComposeMenuItem } from './ComposeMenuItem';

interface ComposeTemplatesMenuProps {
  templates: SnippetTemplate[];
  onInsertDefaultSnippet: () => void;
  onInsertTemplate: (template: SnippetTemplate) => void;
  onSaveBodyAsSnippet: () => void;
  /** Esc closes the menu (not the draft behind it). */
  onClose?: () => void;
}

export function ComposeTemplatesMenu({ templates, onInsertDefaultSnippet, onInsertTemplate, onSaveBodyAsSnippet, onClose }: ComposeTemplatesMenuProps) {
  useEscapeLayer(true, onClose);
  return (
    <div className="compose-menu" role="group" aria-label="Templates and snippets">
      <MenuLabel>Templates and snippets</MenuLabel>
      <ComposeMenuItem icon={TextQuote} onSelect={onInsertDefaultSnippet}>Insert default snippet</ComposeMenuItem>
      {templates.map(template => (
        <ComposeMenuItem key={template.id} icon={TextQuote} hint={template.trigger || undefined} onSelect={() => onInsertTemplate(template)}>
          <span title={template.title}>{template.title}</span>
        </ComposeMenuItem>
      ))}
      <MenuSeparator />
      <ComposeMenuItem icon={Save} onSelect={onSaveBodyAsSnippet}>Save text as template</ComposeMenuItem>
    </div>
  );
}
