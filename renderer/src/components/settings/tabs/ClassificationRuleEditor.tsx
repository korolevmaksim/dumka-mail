import { useEffect, useState } from 'react';
import type {
  Account,
  CustomClassifierRule,
  EmailAddressSuggestion,
  MailTextRuleField,
  TabCategory,
} from '../../../../../shared/types';
import {
  canonicalRuleValueFields,
  normalizeRuleValues,
  parseRuleValueInput,
  ruleValues,
  supportsMultipleRuleValues,
} from '../../../../../shared/classificationRules';
import { GLOBAL_CLASSIFICATION_SCOPE, categoryRouteLabel } from './classificationScope';
import { RuleValuesCombobox } from './RuleValuesCombobox';

import { FIELD_LABELS, OPERATION_OPTIONS } from '../../automation/mailRuleCopy';
import { Button } from '../../ui';
import { Select, TextInput } from '../SettingsControls';
import { Field, SettingsBlock } from './SettingsPageParts';

type RuleCondition = CustomClassifierRule['condition'];

const FIELDS = (['from', 'senderDomain', 'to', 'cc', 'subject'] as MailTextRuleField[]).map(value => ({ value, label: FIELD_LABELS[value] }));

interface ClassificationRuleEditorProps {
  selectedScope: string;
  selectedScopeLabel: string;
  routeTargetCategories: TabCategory[];
  allCategories: TabCategory[];
  accounts: Account[];
  editingRule: CustomClassifierRule | null;
  onCreate: (rule: Omit<CustomClassifierRule, 'id'>) => void;
  onUpdate: (id: string, rule: Partial<CustomClassifierRule>) => void;
  onCancelEdit: () => void;
}

export function ClassificationRuleEditor({
  selectedScope,
  selectedScopeLabel,
  routeTargetCategories,
  allCategories,
  accounts,
  editingRule,
  onCreate,
  onUpdate,
  onCancelEdit,
}: ClassificationRuleEditorProps) {
  const [field, setField] = useState<MailTextRuleField>(() => editingRule?.field || 'from');
  const [condition, setCondition] = useState<RuleCondition>(() => editingRule?.condition || 'contains');
  const [values, setValues] = useState<string[]>(() => editingRule ? ruleValues(editingRule) : []);
  const [pendingValue, setPendingValue] = useState('');
  const [targetCategory, setTargetCategory] = useState(
    () => editingRule?.targetCategory || routeTargetCategories[0]?.id || 'other',
  );
  const [suggestions, setSuggestions] = useState<EmailAddressSuggestion[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const multiValue = supportsMultipleRuleValues(field);
  const routeTargetKey = routeTargetCategories.map(category => category.id).join('|');

  useEffect(() => {
    if (!routeTargetCategories.some(category => category.id === targetCategory)) {
      setTargetCategory(routeTargetCategories[0]?.id || 'other');
    }
  }, [routeTargetKey, targetCategory]);

  useEffect(() => {
    let active = true;
    setSuggestionsLoading(true);
    const accountId = selectedScope === GLOBAL_CLASSIFICATION_SCOPE ? undefined : selectedScope;
    void window.electronAPI.listEmailSuggestions(accountId, 500)
      .then(items => {
        if (active) setSuggestions(items);
      })
      .catch(error => {
        console.error('Classification email suggestions failed:', error);
        if (active) setSuggestions([]);
      })
      .finally(() => {
        if (active) setSuggestionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedScope]);

  const pendingValues = multiValue ? parseRuleValueInput(pendingValue) : [];
  const normalizedValues = normalizeRuleValues(field, '', [...values, ...pendingValues]);
  const canSave = normalizedValues.length > 0 && Boolean(targetCategory);

  const save = () => {
    if (!canSave) return;
    const valueFields = canonicalRuleValueFields(field, normalizedValues);
    const draft: Omit<CustomClassifierRule, 'id'> = {
      field,
      condition,
      ...valueFields,
      targetCategory,
      active: editingRule?.active ?? true,
      accountId: selectedScope,
    };

    if (editingRule) {
      onUpdate(editingRule.id, draft);
      onCancelEdit();
      return;
    }

    onCreate(draft);
    setValues([]);
    setPendingValue('');
  };

  return (
    <SettingsBlock inset data-category-rule-editor>
      <span className="st-title">{editingRule ? 'Edit category rule' : 'New category rule'} <span className="st-desc">· {selectedScopeLabel}</span></span>
      <div className="st-grid">
        <Field label="What to check">
          <Select full value={field} options={FIELDS} onChange={next => {
            setField(next);
            setPendingValue('');
            if (!supportsMultipleRuleValues(next) && values.length > 1) setValues(values.slice(0, 1));
          }} />
        </Field>
        <Field label="How to compare">
          <Select full value={condition} options={OPERATION_OPTIONS} onChange={setCondition} />
        </Field>
      </div>
      {multiValue ? (
        <RuleValuesCombobox values={values} inputValue={pendingValue} suggestions={suggestions} suggestionsLoading={suggestionsLoading}
          onChange={setValues} onInputChange={setPendingValue} />
      ) : (
        <Field label="Text to match">
          <TextInput value={values[0] || ''} onChange={value => setValues([value])} placeholder={field === 'senderDomain' ? 'example.com' : 'Invoice'} />
        </Field>
      )}
      <Field label="Category">
        <Select full value={targetCategory} onChange={setTargetCategory}
          options={routeTargetCategories.map(category => ({ value: category.id, label: categoryRouteLabel(category.id, allCategories, accounts).replace(/ · Global$/, '') }))} />
      </Field>
      <div className="st-line" data-end>
        <Button variant="ghost" onClick={onCancelEdit}>Cancel</Button>
        <Button variant="primary" disabled={!canSave} onClick={save}>{editingRule ? 'Save' : 'Add rule'}</Button>
      </div>
    </SettingsBlock>
  );
}
