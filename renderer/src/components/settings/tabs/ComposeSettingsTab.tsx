import { useState } from 'react';
import { useAppStore } from '../../../stores/AppStore';
import { LATE_SCHEDULED_SEND_GRACE_MS } from '../../../../../shared/scheduledSend';
import type { ComposeSettings } from '../../../../../shared/types';
import { AFTER_SEND_OPTIONS } from '../accountCopy';
import { LinkButton, Select } from '../SettingsControls';
import { SignatureEditor, useSignature } from '../SignatureEditor';
import { countLabel, presetOptions } from '../settingsValues';
import { GeneralToggleRow } from './GeneralToggleRow';
import { SettingRow, SettingSegmentedRow, SettingSelectRow, SettingToggleRow, SettingsBlock, SettingsCard, SettingsDisclosure, SettingsEmpty, SettingsGroup } from './SettingsPageParts';
import { SnippetsSection } from './SnippetsSection';

const UNDO_PRESETS = [0, 5, 10, 15, 20, 30];
const FONT_OPTIONS: Array<{ value: ComposeSettings['defaultFontSize']; label: string }> = [
  { value: 'compact', label: 'Small' },
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' },
];

function SignatureSection() {
  const store = useAppStore();
  const accounts = store.accounts.filter(account => account.id !== 'unified');
  const [chosen, setChosen] = useState('');
  const preferred = store.activeAccount && store.activeAccount.id !== 'unified' ? store.activeAccount.email : accounts[0]?.email || '';
  const email = accounts.some(account => account.email === chosen) ? chosen : preferred;
  const { own, reset } = useSignature(email);

  return (
    <SettingsGroup title="Signature" anchor="signature"
      actions={own ? <LinkButton onClick={reset}>Reset signature</LinkButton> : undefined}>
      <SettingsCard>
        {!email ? <SettingsEmpty>Connect a Gmail account to add a signature.</SettingsEmpty> : (
          <>
            <SettingRow rowKey="gmailSignature" title={accounts.length > 1 ? 'Account' : email}
              description="Added to new messages and replies from this account"
              control={accounts.length > 1 ? () => (
                <Select aria-label="Account for signature" value={email} onChange={setChosen}
                  options={accounts.map(account => ({ value: account.email, label: account.email }))} />
              ) : undefined} />
            <SettingsBlock><SignatureEditor key={email} email={email} /></SettingsBlock>
          </>
        )}
      </SettingsCard>
    </SettingsGroup>
  );
}

export function WritingPage() {
  const store = useAppStore();
  const compose = store.settings.compose;
  const set = <K extends keyof ComposeSettings>(key: K, value: ComposeSettings[K]) => {
    void store.updateSettings(settings => { settings.compose[key] = value; });
  };
  const holdLate = compose.holdLateScheduledSends !== false;
  const grace = Math.round(LATE_SCHEDULED_SEND_GRACE_MS / 60000);
  const keepsDrafts = store.settings.general.keepDraftsAcrossLaunches;

  return (
    <>
      <SettingsGroup title="Sending">
        <SettingsCard>
          <SettingSelectRow rowKey="afterSend" title="After sending a reply" description="What ⌘↩ does. ⇧⌘↩ does the opposite"
            value={compose.afterSend} options={AFTER_SEND_OPTIONS} onChange={value => set('afterSend', value)} />
          <SettingSelectRow rowKey="sendUndoDelay" title="Undo send"
            description={compose.sendUndoDelay > 0 ? 'Time to take a message back' : 'Messages are sent right away'}
            value={compose.sendUndoDelay}
            options={presetOptions(UNDO_PRESETS, compose.sendUndoDelay, value => (value === 0 ? 'Off' : countLabel(value, 'second')))}
            onChange={value => set('sendUndoDelay', value)} />
          <SettingToggleRow rowKey="holdLateScheduledSends" attrs={{ 'data-setting': 'holdLateScheduledSends' }} title="Hold late scheduled mail"
            description={holdLate
              ? `A message more than ${grace} minutes past its time, because the app was closed or the Mac asleep, goes back to Drafts`
              : 'A scheduled message is sent as soon as the app can, however late'}
            checked={holdLate} onChange={value => set('holdLateScheduledSends', value)} />
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title="Composing">
        <SettingsCard>
          <SettingToggleRow rowKey="alwaysReplyAll" title="Reply to everyone by default"
            description={compose.alwaysReplyAll ? 'Replies go to everyone in the conversation' : 'Replies go to the sender'}
            checked={compose.alwaysReplyAll} onChange={value => set('alwaysReplyAll', value)} />
          <SettingToggleRow rowKey="spellCheck" title="Check spelling" description="Underlines possible mistakes as you type"
            checked={compose.spellCheck} onChange={value => set('spellCheck', value)} />
          <SettingSegmentedRow rowKey="defaultFontSize" title="Text size in the composer" value={compose.defaultFontSize}
            options={FONT_OPTIONS} onChange={value => set('defaultFontSize', value)} />
        </SettingsCard>
      </SettingsGroup>
      <SignatureSection />
      <SnippetsSection />
      <SettingsDisclosure anchor="writing-advanced" summary="Drafts" holds={['keepDraftsAcrossLaunches', 'autoSaveDrafts']}>
        <SettingsGroup title="Drafts">
          <SettingsCard>
            <GeneralToggleRow name="keepDraftsAcrossLaunches" off="Unsent messages are not saved and disappear when the app quits" />
            <SettingToggleRow rowKey="autoSaveDrafts" title="Save drafts as you type"
              description={!keepsDrafts ? 'Turn on Keep drafts to use this' : compose.autoSaveDrafts ? 'Drafts are saved while you write' : 'Drafts are saved when you close them'}
              checked={compose.autoSaveDrafts} disabled={!keepsDrafts} onChange={value => set('autoSaveDrafts', value)} />
          </SettingsCard>
        </SettingsGroup>
      </SettingsDisclosure>
    </>
  );
}
