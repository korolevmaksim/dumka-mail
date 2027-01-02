import { useDeferredValue, useMemo, useState } from 'react';
import { useAppStore } from '../../stores/AppStore';
import { labelDefinitionsForAccount } from '../../../../shared/labels';
import { simulateMailRule } from '../../../../shared/mailRuleSimulator';
import type { MailCategoryRule, MailCategoryRuleField } from '../../../../shared/types';
import { connectedAccounts } from '../settings/accountActions';
import { Select, TextInput } from '../settings/SettingsControls';
import { countLabel } from '../settings/settingsValues';
import { Field, SettingsBlock } from '../settings/tabs/SettingsPageParts';
import { Button } from '../ui';
import { ALL_ACCOUNTS, FIELD_LABELS, NEW_RULE_ACTIONS, OPERATION_OPTIONS, SIGNAL_LABELS, buildNewRule, withNewRule, type NewRuleAction } from './mailRuleCopy';

const FIELDS = (Object.keys(FIELD_LABELS) as MailCategoryRuleField[]).map(value => ({ value, label: FIELD_LABELS[value] }));
const SIGNALS = Object.entries(SIGNAL_LABELS).map(([value, label]) => ({ value, label }));

const PLACEHOLDERS: Partial<Record<MailCategoryRuleField, string>> = {
  from: 'news@example.com', senderDomain: 'example.com', subject: 'Invoice', to: 'team@example.com', cc: 'team@example.com',
};

export function MailRuleEditor({ onDone }: { onDone: () => void }) {
  const store = useAppStore();
  const accounts = connectedAccounts(store.accounts);
  const [scope, setScope] = useState(() => (accounts.length === 1 ? accounts[0].email.toLowerCase() : ALL_ACCOUNTS));
  const [field, setField] = useState<MailCategoryRuleField>('from');
  const [operation, setOperation] = useState<MailCategoryRule['operation']>('contains');
  const [value, setValue] = useState('');
  const [action, setAction] = useState<NewRuleAction>('archive');
  const [labelId, setLabelId] = useState('');

  const labels = useMemo(() => (scope === ALL_ACCOUNTS ? [] : labelDefinitionsForAccount(store.labelDefinitions, scope).filter(label => label.type === 'user')),
    [scope, store.labelDefinitions]);
  const actions = labels.length > 0 ? NEW_RULE_ACTIONS : NEW_RULE_ACTIONS.filter(option => option.value === 'archive');
  const input = { scope, field, operation, value, action, labelId, conditionId: 'preview' };
  const draft = buildNewRule(input, store.settings.mailRules.rules);

  const deferred = useDeferredValue(value);
  const preview = useMemo(() => {
    const rule = buildNewRule({ scope, field, operation, value: deferred, action: 'archive', labelId: '', conditionId: 'preview' }, []);
    return rule ? simulateMailRule({ rule, threads: store.threads }) : null;
  }, [deferred, field, operation, scope, store.threads]);

  const save = () => {
    if (!draft) return;
    const conditionId = crypto.randomUUID();
    void store.updateSettings(settings => {
      const rule = buildNewRule({ ...input, conditionId }, settings.mailRules.rules);
      if (rule) settings.mailRules = withNewRule(settings.mailRules, rule);
    });
    onDone();
  };

  return (
    <SettingsBlock inset data-mail-rule-editor>
      <form className="st-form" onSubmit={event => { event.preventDefault(); save(); }}>
        <Field label="Applies to">
          <Select full value={scope}
            options={[{ value: ALL_ACCOUNTS, label: 'All accounts' }, ...accounts.map(account => ({ value: account.email.toLowerCase(), label: account.email }))]}
            onChange={next => { setScope(next); setLabelId(''); if (next === ALL_ACCOUNTS) setAction('archive'); }} />
        </Field>
        <Field label="When" group>
          <div className="st-line">
            <Select aria-label="What to check" value={field} options={FIELDS}
              onChange={next => {
                if ((next === 'systemSignal') !== (field === 'systemSignal')) setValue(next === 'systemSignal' ? SIGNALS[0].value : '');
                setField(next);
              }} />
            {field === 'systemSignal' ? (
              <Select aria-label="Kind of mail" className="st-grow" value={value} options={SIGNALS} onChange={setValue} />
            ) : (
              <>
                <Select aria-label="How to compare" value={operation} options={OPERATION_OPTIONS} onChange={setOperation} />
                <TextInput autoFocus width="grow" aria-label="Text to match" placeholder={PLACEHOLDERS[field]} value={value} onChange={setValue} />
              </>
            )}
          </div>
        </Field>
        <Field label="Then" group hint={scope === ALL_ACCOUNTS && accounts.length > 0 ? 'Choose one account to use its labels.' : undefined}>
          <div className="st-line">
            <Select aria-label="Action" value={action} options={actions} onChange={setAction} />
            {action !== 'archive' && (
              <Select aria-label="Label" className="st-grow" value={labelId} onChange={setLabelId}
                options={[{ value: '', label: 'Choose a label' }, ...labels.map(label => ({ value: label.id, label: label.name || label.id }))]} />
            )}
          </div>
        </Field>
        <p className="st-desc" role="status">
          {preview
            ? `Matches ${countLabel(preview.matchedThreadCount, 'conversation')} loaded now${preview.samples[0] ? `, such as “${preview.samples[0].subject || '(no subject)'}”` : ''}. `
            : ''}
          New rules start in test mode and change nothing until you turn them on.
        </p>
        <div className="st-line" data-end>
          <Button variant="ghost" onClick={onDone}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!draft}>Add rule</Button>
        </div>
      </form>
    </SettingsBlock>
  );
}
