import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, mergeSettings, SETTINGS_SCHEMA_VERSION } from '../renderer/src/stores/AppStore';

describe('AppSettings defaults and migrations', () => {
  it('keeps the existing Classic interface as the migration-safe default', () => {
    expect(DEFAULT_SETTINGS.appearance.interfaceStyle).toBe('classic');
    expect(mergeSettings({ settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1 }).appearance.interfaceStyle).toBe('classic');
  });

  it('preserves the Soft interface style independently from color mode', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      appearance: {
        interfaceStyle: 'soft',
        theme: 'dark',
      },
    });

    expect(merged.appearance.interfaceStyle).toBe('soft');
    expect(merged.appearance.theme).toBe('dark');
  });

  it('normalizes unknown interface styles back to Classic', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      appearance: { interfaceStyle: 'unknown' },
    });

    expect(merged.appearance.interfaceStyle).toBe('classic');
  });

  it('defaults "After sending a reply" to archive and keeps stored choices', () => {
    expect(DEFAULT_SETTINGS.compose.afterSend).toBe('archive');
    // Settings stored before the option existed load with the default.
    expect(mergeSettings({ compose: { sendUndoDelay: 5 } }).compose).toMatchObject({ sendUndoDelay: 5, afterSend: 'archive' });
    expect(mergeSettings({ compose: { afterSend: 'keep' } }).compose.afterSend).toBe('keep');
    expect(mergeSettings({ compose: { afterSend: 'sometimes' } }).compose.afterSend).toBe('archive');
  });

  it('ships with system language as the default interface locale', () => {
    expect(DEFAULT_SETTINGS.general.language).toBe('system');
  });

  it('ships bounded local log retention and migrates invalid logging settings', () => {
    expect(DEFAULT_SETTINGS.logging).toEqual({ retentionDays: 14, maxEntries: 25_000 });
    expect(mergeSettings({ logging: { retentionDays: 31, maxEntries: 8_000 } }).logging).toEqual({
      retentionDays: 30,
      maxEntries: 10_000,
    });
  });

  it('preserves Today as a supported startup workspace and rejects unknown values', () => {
    expect(mergeSettings({ general: { startupBehavior: 'today' } }).general.startupBehavior).toBe('today');
    expect(mergeSettings({ general: { startupBehavior: 'unknown' } }).general.startupBehavior).toBe('inbox');
  });

  it('defaults attachment download folder to empty (system Downloads)', () => {
    expect(DEFAULT_SETTINGS.general.attachmentDownloadFolder).toBe('');
  });

  it('defaults calendar scope to all accounts and preserves an explicit account', () => {
    expect(DEFAULT_SETTINGS.calendar.lastAccountScope).toBe('unified');
    expect(mergeSettings({ calendar: { lastAccountScope: 'work@example.com' } }).calendar.lastAccountScope).toBe('work@example.com');
  });

  it('fills attachmentDownloadFolder when migrating older settings blobs', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
      general: {
        language: 'en',
      },
    });

    expect(merged.general.attachmentDownloadFolder).toBe('');
    expect(merged.general.language).toBe('en');
  });

  it('preserves a user-configured attachment download folder', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      general: {
        attachmentDownloadFolder: '/Users/me/Mail Downloads',
      },
    });

    expect(merged.general.attachmentDownloadFolder).toBe('/Users/me/Mail Downloads');
  });

  it('ships a 30-day Follow-up Radar lookback so archaeology stays out of the radar', () => {
    expect(DEFAULT_SETTINGS.inbox.followUpMaxAgeDays).toBe(30);
    expect(DEFAULT_SETTINGS.inbox.followUpThresholdHours).toBe(48);
  });

  it('ships Hide Empty Splits disabled by default', () => {
    expect(DEFAULT_SETTINGS.inbox.hideEmptySplits).toBe(false);
  });

  it('fills hideEmptySplits when migrating older settings blobs', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
      inbox: {
        showUnreadFirst: false,
      },
    });

    expect(merged.inbox.hideEmptySplits).toBe(false);
    expect(merged.inbox.showUnreadFirst).toBe(false);
  });

  it('preserves a user-configured hideEmptySplits value', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      inbox: {
        hideEmptySplits: true,
      },
    });

    expect(merged.inbox.hideEmptySplits).toBe(true);
  });

  it('fills followUpMaxAgeDays when migrating older settings blobs', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
      inbox: {
        enableFollowUps: true,
        followUpThresholdHours: 72,
        followUpMaxItems: 8,
      },
    });

    expect(merged.inbox.followUpMaxAgeDays).toBe(30);
    expect(merged.inbox.followUpThresholdHours).toBe(72);
    expect(merged.inbox.followUpMaxItems).toBe(8);
  });

  it('normalizes invalid persisted interface language values', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
      general: {
        language: 'unsupported',
      },
    });

    expect(merged.general.language).toBe('system');
  });

  it('preserves supported persisted interface language values', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      general: {
        language: 'pseudo',
      },
    });

    expect(merged.general.language).toBe('pseudo');
  });

  it('ships interactive and automation model fields empty so installs fall back to provider defaults', () => {
    expect(DEFAULT_SETTINGS.ai.globalDefaultModel).toBe('');
    expect(DEFAULT_SETTINGS.ai.automationModel).toBe('');
  });

  it('fills automationModel when migrating older settings blobs that only had interactive model', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
      ai: {
        provider: 'openAI',
        globalDefaultModel: 'gpt-5.4',
      },
    });

    expect(merged.ai.globalDefaultModel).toBe('gpt-5.4');
    expect(merged.ai.automationModel).toBe('');
  });

  it('keeps background model work off for new and upgraded installs until the user turns it on', () => {
    expect(DEFAULT_SETTINGS.ai.backgroundSorting).toBe(false);
    expect(DEFAULT_SETTINGS.ai.proactiveDraftsEnabled).toBe(false);
    expect(DEFAULT_SETTINGS.ai.automationProvider).toBe('');
    // A settings blob from a release that predates the switch.
    const upgraded = mergeSettings({ settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1, ai: { provider: 'openAI', allowMailBodyContext: true } });
    expect(upgraded.ai.backgroundSorting).toBe(false);
    expect(upgraded.ai.automationProvider).toBe('');
    // A deliberate choice survives a reload.
    const chosen = mergeSettings({ settingsSchemaVersion: SETTINGS_SCHEMA_VERSION, ai: { backgroundSorting: true, automationProvider: 'gemini', automationModel: 'gemini-3.5-flash-lite' } });
    expect(chosen.ai).toMatchObject({ backgroundSorting: true, automationProvider: 'gemini', automationModel: 'gemini-3.5-flash-lite' });
  });

  it('preserves a user-configured automation model independently of interactive model', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      ai: {
        globalDefaultModel: 'gpt-5.4',
        automationModel: 'gpt-5.4-mini',
      },
    });

    expect(merged.ai.globalDefaultModel).toBe('gpt-5.4');
    expect(merged.ai.automationModel).toBe('gpt-5.4-mini');
  });

  it('ships with a thread-scoped request explanation shortcut', () => {
    expect(DEFAULT_SETTINGS.ai.promptShortcuts).toEqual([
      expect.objectContaining({
        id: 'explain-request',
        title: 'Explain Request',
        requiresThread: true,
      }),
    ]);
    expect(DEFAULT_SETTINGS.ai.promptShortcuts[0].instruction).toContain('what the sender wants');
  });

  it('adds prompt shortcut defaults when migrating older settings', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
      ai: {
        provider: 'automatic',
      },
    });

    expect(merged.settingsSchemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
    expect(merged.ai.promptShortcuts).toHaveLength(1);
    expect(merged.ai.promptShortcuts[0].id).toBe('explain-request');
  });

  it('preserves user-configured prompt shortcuts', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      ai: {
        promptShortcuts: [
          {
            id: 'custom-1',
            title: 'Decision Brief',
            instruction: 'Tell me the decision, owner, deadline, and next step.',
            requiresThread: false,
          },
        ],
      },
    });

    expect(merged.ai.promptShortcuts).toEqual([
      {
        id: 'custom-1',
        title: 'Decision Brief',
        instruction: 'Tell me the decision, owner, deadline, and next step.',
        requiresThread: false,
      },
    ]);
  });

  it('adds disabled mail rules defaults when migrating older settings', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION - 1,
    });

    expect(merged.mailRules).toEqual({
      enabled: false,
      rules: [],
    });
  });

  it('preserves valid user-configured mail rules', () => {
    const merged = mergeSettings({
      settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
      mailRules: {
        enabled: true,
        rules: [{
          id: 'receipts',
          title: 'Receipts',
          isEnabled: true,
          accountId: 'me@example.com',
          matchMode: 'all',
          conditions: [{
            id: 'condition-1',
            field: 'senderDomain',
            operation: 'equals',
            value: 'vendor.com',
            isNegated: false,
            accountId: 'me@example.com',
          }],
          actions: [{ id: 'archive', type: 'archive' }],
        }],
      },
    });

    expect(merged.mailRules.enabled).toBe(true);
    expect(merged.mailRules.rules).toHaveLength(1);
    expect(merged.mailRules.rules[0].mode).toBe('active');
    expect(merged.mailRules.rules[0].actions[0].type).toBe('archive');
  });
});

describe('Decisions sorting settings', () => {
  it('migrates without guessing a model or enabling background requests', () => {
    const merged = mergeSettings({ ai: { provider: 'anthropic' } });
    expect(merged.ai).toMatchObject({ sortingEngine: 'completion', decisionsModel: '', decisionsMinConfidence: 0.8, backgroundSorting: false });
  });
  it('preserves the independent Decisions model across save/reload', () => {
    const merged = mergeSettings(JSON.parse(JSON.stringify({ ai: { provider: 'anthropic', globalDefaultModel: 'interactive-model',
      automationModel: 'draft-model', sortingEngine: 'openAIDecisions', decisionsModel: 'sorting-model', decisionsMinConfidence: 0.9 } })));
    expect(merged.ai).toMatchObject({ provider: 'anthropic', globalDefaultModel: 'interactive-model', automationModel: 'draft-model',
      sortingEngine: 'openAIDecisions', decisionsModel: 'sorting-model', decisionsMinConfidence: 0.9 });
  });
});


it('migrates missing and partial summary settings without changing the main model', () => {
  const old = mergeSettings({ ai: { provider: 'anthropic', globalDefaultModel: 'main-model' } });
  expect(old.ai.summary).toEqual({ provider: '', model: '', language: 'auto', instructions: '' });
  const configured = mergeSettings({ ai: { ...old.ai, summary: { language: 'ru', instructions: ' Focus on next steps. ' } } });
  expect(configured.ai.summary).toEqual({ provider: '', model: '', language: 'ru', instructions: 'Focus on next steps.' });
  expect(configured.ai.globalDefaultModel).toBe('main-model');
  expect(mergeSettings({ ai: { summary: null } }).ai.summary).toEqual(old.ai.summary);
});

it('updates the old stock swatch once and preserves user accents', () => {
  const migrate = (accentColorHex: string, version: number) => mergeSettings({
    appearance: { accentColorHex }, settingsSchemaVersion: version,
  }).appearance.accentColorHex;
  expect(migrate('#668FEA', 22)).toBe('#14887A');
  expect(migrate('#bb6622', 22)).toBe('#bb6622');
  expect(migrate('#668FEA', 23)).toBe('#668FEA');
});
