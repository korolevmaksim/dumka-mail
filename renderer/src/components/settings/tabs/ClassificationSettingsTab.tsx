// Legacy categories. They no longer shape the inbox; search still answers
// `in:<category>` with them (`mailThreadFilter.ts`).
import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus } from 'lucide-react';
import { useAppStore } from '../../../stores/AppStore';
import { emitToast } from '../../../lib/toastBus';
import { ruleValues } from '../../../../../shared/classificationRules';
import { isInboxSplitEnabled } from '../../../../../shared/inboxSplits';
import type { InboxSettings, TabCategory } from '../../../../../shared/types';
import { FIELD_LABELS, OPERATION_LABELS } from '../../automation/mailRuleCopy';
import { Button, Dialog, IconButton, Tag } from '../../ui';
import { connectedAccounts } from '../accountActions';
import { ConfirmDialog } from '../ConfirmDialog';
import { DeleteButton, LinkButton, Select, TextInput, Toggle } from '../SettingsControls';
import { ClassificationRuleEditor } from './ClassificationRuleEditor';
import { GLOBAL_CLASSIFICATION_SCOPE, categoryBelongsToScope, normalizeClassificationScope, reorderCategoriesWithinScope, routeTargetBelongsToScope, ruleBelongsToScope } from './classificationScope';
import { Field, SettingRow, SettingSelectRow, SettingsBlock, SettingsCard, SettingsEmpty, SettingsGroup } from './SettingsPageParts';

/** Older switches that also turn a built-in category off. */
const SPLIT_SWITCHES: Record<string, 'showPurchasesSplit' | 'showLinkedInSplit' | 'showAutomationSplit'> = {
  purchases: 'showPurchasesSplit', linkedIn: 'showLinkedInSplit', automation: 'showAutomationSplit',
};

function searchToken(name: string): string {
  return `in:${name.trim().toLowerCase().replace(/[\s_-]+/g, '')}`;
}

function EditCategoryDialog({ category, scopes, onSave, onClose }: {
  category: TabCategory; scopes: Array<{ value: string; label: string }>; onSave: (next: TabCategory) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(category);
  const nameRef = useRef<HTMLInputElement>(null);
  const save = () => { if (draft.displayName.trim()) onSave({ ...draft, displayName: draft.displayName.trim() }); };
  return (
    <Dialog title="Edit category" onClose={onClose} initialFocus={nameRef} className="st-scope" footer={(
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!draft.displayName.trim()} onClick={save}>Save</Button>
      </>
    )}>
      <form className="st-form" onSubmit={event => { event.preventDefault(); save(); }}>
        <Field label="Name"><TextInput ref={nameRef} value={draft.displayName} onChange={displayName => setDraft({ ...draft, displayName })} /></Field>
        {!draft.isSystem && (
          <Field label="Applies to">
            <Select full value={normalizeClassificationScope(draft.accountId)} options={scopes} onChange={accountId => setDraft({ ...draft, accountId })} />
          </Field>
        )}
      </form>
    </Dialog>
  );
}

export function LegacyCategoriesSection() {
  const store = useAppStore();
  const accounts = connectedAccounts(store.accounts);
  const [chosen, setChosen] = useState(GLOBAL_CLASSIFICATION_SCOPE);
  const [newName, setNewName] = useState('');
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<TabCategory | null>(null);
  const [toEdit, setToEdit] = useState<TabCategory | null>(null);
  /** `null`: closed, `'new'`: adding, otherwise the id of the rule being edited. */
  const [editor, setEditor] = useState<string | null>(null);

  const scopes = [{ value: GLOBAL_CLASSIFICATION_SCOPE, label: 'All accounts' }, ...accounts.map(account => ({ value: normalizeClassificationScope(account.email), label: account.email }))];
  const scope = scopes.some(option => option.value === chosen) ? chosen : GLOBAL_CLASSIFICATION_SCOPE;
  const scopeLabel = scopes.find(option => option.value === scope)?.label ?? scope;
  const inbox: InboxSettings = store.settings.inbox;
  const isOn = (category: TabCategory) => category.active && isInboxSplitEnabled(category.id, inbox);
  const categories = store.tabCategories.filter(category => categoryBelongsToScope(category, scope));
  const targets = store.tabCategories.filter(category => isOn(category) && routeTargetBelongsToScope(category, scope));
  const rules = store.customClassifierRules.filter(rule => ruleBelongsToScope(rule, scope));
  const editingRule = rules.find(rule => rule.id === editor) ?? null;
  const custom = categories.filter(category => !category.isSystem);

  const toggle = (category: TabCategory, on: boolean) => {
    const legacy = SPLIT_SWITCHES[category.id];
    if (on && legacy && !inbox[legacy]) void store.updateSettings(settings => { settings.inbox[legacy] = true; });
    if (category.active !== on) store.toggleTabCategory(category.id, on);
  };
  const move = (id: string, targetId: string) => {
    const next = reorderCategoriesWithinScope(store.tabCategories, id, targetId, scope);
    if (next !== store.tabCategories) store.updateTabCategoriesOrder(next);
  };
  const endDrag = () => { setDragged(null); setOver(null); };

  return (
    <div className="st-stack">
      {toDelete && (
        <ConfirmDialog title="Delete this category?" confirmLabel="Delete" onClose={() => setToDelete(null)}
          onConfirm={() => { store.deleteTabCategory(toDelete.id); emitToast({ type: 'success', message: `Deleted “${toDelete.displayName}”.` }); }}>
          “{toDelete.displayName}” is deleted and its rules move to Other.
        </ConfirmDialog>
      )}
      {toEdit && (
        <EditCategoryDialog category={toEdit} scopes={scopes} onClose={() => setToEdit(null)} onSave={next => {
          store.updateTabCategory(next.id, {
            displayName: next.displayName,
            colorHex: next.colorHex,
            accountId: next.isSystem ? undefined : normalizeClassificationScope(next.accountId),
          });
          setToEdit(null);
        }} />
      )}

      <p className="st-desc">
        These categories come from an earlier version and do not change your inbox. Search still uses them: type in:purchases, for example, to find mail in a category.
      </p>

      {accounts.length > 0 && (
        <SettingsCard>
          <SettingSelectRow rowKey="legacyScope" title="Show categories for" value={scope} options={scopes}
            onChange={next => { setEditor(null); setChosen(next); }} />
        </SettingsCard>
      )}

      <SettingsGroup title="Categories" note={custom.length > 1 ? 'Your own categories are checked from top to bottom.' : undefined}>
        <SettingsCard>
          {categories.length === 0 && <SettingsEmpty>No categories for {scopeLabel}.</SettingsEmpty>}
          {categories.map(category => {
            const index = custom.indexOf(category);
            const movable = index >= 0 && custom.length > 1;
            return (
              <SettingRow key={category.id} rowKey={`category-${category.id}`} title={category.displayName} compact
                description={searchToken(category.displayName)}
                leading={movable ? <GripVertical className="st-grip" aria-hidden="true" /> : undefined}
                badge={category.isSystem ? <Tag>Built in</Tag> : undefined}
                attrs={movable ? {
                  draggable: true,
                  'data-dragging': dragged === category.id || undefined,
                  'data-drop': (over === category.id && dragged !== category.id) || undefined,
                  onDragStart: event => { setDragged(category.id); event.dataTransfer.effectAllowed = 'move'; },
                  onDragOver: event => event.preventDefault(),
                  onDragEnter: event => { event.preventDefault(); setOver(category.id); },
                  onDragEnd: endDrag,
                  onDrop: event => { event.preventDefault(); if (dragged) move(dragged, category.id); endDrag(); },
                } : undefined}
                control={() => (
                  <>
                    {movable && (
                      <>
                        <IconButton icon={ArrowUp} size="sm" label={`Move ${category.displayName} up`} disabled={index === 0} onClick={() => move(category.id, custom[index - 1].id)} />
                        <IconButton icon={ArrowDown} size="sm" label={`Move ${category.displayName} down`} disabled={index === custom.length - 1} onClick={() => move(category.id, custom[index + 1].id)} />
                      </>
                    )}
                    <Toggle checked={isOn(category)} disabled={category.id === 'other'} ariaLabel={`Use ${category.displayName}`} onChange={on => toggle(category, on)} />
                    <IconButton icon={Pencil} label={`Edit ${category.displayName}`} onClick={() => setToEdit(category)} />
                    {!category.isSystem && <DeleteButton label={`Delete ${category.displayName}`} onClick={() => setToDelete(category)} />}
                  </>
                )} />
            );
          })}
          <SettingsBlock>
            <form className="st-line" onSubmit={event => {
              event.preventDefault();
              if (!newName.trim()) return;
              store.addTabCategory(newName.trim(), undefined, scope);
              setNewName('');
            }}>
              <TextInput width="grow" aria-label="New category name" placeholder="New category" value={newName} onChange={setNewName} />
              <Button type="submit" icon={Plus} disabled={!newName.trim()}>Add</Button>
            </form>
          </SettingsBlock>
        </SettingsCard>
      </SettingsGroup>

      <SettingsGroup title="Category rules"
        actions={editor === null && <LinkButton icon={<Plus aria-hidden="true" />} onClick={() => setEditor('new')}>New category rule</LinkButton>}>
        <SettingsCard>
          {editor !== null && (editor === 'new' || editingRule) && (
            <ClassificationRuleEditor key={`${scope}:${editor}`} selectedScope={scope} selectedScopeLabel={scopeLabel}
              routeTargetCategories={targets} allCategories={store.tabCategories} accounts={store.accounts} editingRule={editingRule}
              onCreate={rule => { store.addCustomClassifierRule(rule); setEditor(null); }}
              onUpdate={store.updateCustomClassifierRule} onCancelEdit={() => setEditor(null)} />
          )}
          {rules.length === 0 && editor === null && <SettingsEmpty>No category rules for {scopeLabel}.</SettingsEmpty>}
          {rules.map(rule => {
            const values = ruleValues(rule).join(' or ');
            const target = store.tabCategories.find(category => category.id === rule.targetCategory);
            return (
              <SettingRow key={rule.id} rowKey={`category-rule-${rule.id}`}
                title={`${FIELD_LABELS[rule.field]} ${OPERATION_LABELS[rule.condition]} ${values}`}
                description={`Goes to ${target?.displayName ?? rule.targetCategory}${target && !isOn(target) ? ', which is off' : ''}`}
                control={() => (
                  <>
                    <IconButton icon={Pencil} label={`Edit category rule for ${values}`} onClick={() => setEditor(rule.id)} />
                    <DeleteButton label={`Delete category rule for ${values}`} onClick={() => {
                      if (editor === rule.id) setEditor(null);
                      store.deleteCustomClassifierRule(rule.id);
                    }} />
                  </>
                )} />
            );
          })}
        </SettingsCard>
      </SettingsGroup>
    </div>
  );
}
