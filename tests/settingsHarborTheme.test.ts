import { describe, expect, it } from 'vitest';
import {
  SETTINGS_BUTTON_CLASS,
  SETTINGS_DANGER_BUTTON_CLASS,
  SETTINGS_INPUT_CLASS,
  SETTINGS_PRIMARY_BUTTON_CLASS,
  SETTINGS_SELECT_CLASS,
} from '../renderer/src/components/settings/SettingsControls';
import {
  KEY_CAP_CLASS,
  SETTING_DESC_CLASS,
  SETTING_GROUP_TITLE_CLASS,
  SETTING_TITLE_CLASS,
} from '../renderer/src/components/settings/tabs/SettingsPageParts';

// The Harbor migration routes every settings control through the theme
// variables in index.css so the orchestrator's palette swap (light/dark,
// classic/soft, accent, density) applies without touching components.
// These tests fail if a hardcoded color or fixed radius creeps back in.

const ALL_SHARED_CLASSES: Array<[string, string]> = [
  ['SETTINGS_BUTTON_CLASS', SETTINGS_BUTTON_CLASS],
  ['SETTINGS_PRIMARY_BUTTON_CLASS', SETTINGS_PRIMARY_BUTTON_CLASS],
  ['SETTINGS_DANGER_BUTTON_CLASS', SETTINGS_DANGER_BUTTON_CLASS],
  ['SETTINGS_SELECT_CLASS', SETTINGS_SELECT_CLASS],
  ['SETTINGS_INPUT_CLASS', SETTINGS_INPUT_CLASS],
  ['SETTING_TITLE_CLASS', SETTING_TITLE_CLASS],
  ['SETTING_DESC_CLASS', SETTING_DESC_CLASS],
  ['SETTING_GROUP_TITLE_CLASS', SETTING_GROUP_TITLE_CLASS],
  ['KEY_CAP_CLASS', KEY_CAP_CLASS],
];

describe('settings Harbor theme contract', () => {
  it('uses no hardcoded hex colors in shared control classes', () => {
    for (const [name, cls] of ALL_SHARED_CLASSES) {
      expect(cls, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('routes radii through the theme variables, not fixed Tailwind sizes', () => {
    for (const [name, cls] of ALL_SHARED_CLASSES) {
      expect(cls, name).not.toMatch(/\brounded-(sm|md|lg|xl|2xl|full)\b/);
    }
    expect(SETTINGS_BUTTON_CLASS).toContain('rounded-[var(--control-radius)]');
    expect(SETTINGS_SELECT_CLASS).toContain('rounded-[var(--control-radius)]');
    expect(SETTINGS_INPUT_CLASS).toContain('rounded-[var(--control-radius)]');
  });

  it('uses --accent-solid for focus rings and --accent-fill for filled buttons', () => {
    for (const [name, cls] of ALL_SHARED_CLASSES) {
      if (cls.includes('focus-visible:outline')) {
        expect(cls, name).toContain('focus-visible:outline-[var(--accent-solid)]');
        expect(cls, name).not.toContain('focus-visible:outline-[var(--accent)]');
      }
    }
    expect(SETTINGS_PRIMARY_BUTTON_CLASS).toContain('bg-[var(--accent-fill)]');
    expect(SETTINGS_PRIMARY_BUTTON_CLASS).toContain('text-[var(--on-accent)]');
  });

  it('scales type with --font-scale at the Harbor steps (13px body, 12px meta)', () => {
    expect(SETTING_TITLE_CLASS).toContain('calc(13px*var(--font-scale))');
    expect(SETTING_DESC_CLASS).toContain('calc(12px*var(--font-scale))');
    expect(SETTINGS_BUTTON_CLASS).toContain('calc(13px*var(--font-scale))');
    expect(SETTINGS_INPUT_CLASS).toContain('calc(13px*var(--font-scale))');
    // Nothing readable below 11px (index.css invariant).
    for (const [name, cls] of ALL_SHARED_CLASSES) {
      const sizes = [...cls.matchAll(/calc\((\d+(?:\.\d+)?)px\*var\(--font-scale\)\)/g)].map(m => Number(m[1]));
      for (const size of sizes) {
        expect(size, `${name} has a sub-11px size`).toBeGreaterThanOrEqual(11);
      }
    }
  });

  it('uses semantic text colors, not raw palette entries', () => {
    for (const [name, cls] of ALL_SHARED_CLASSES) {
      expect(cls, name).not.toContain('text-[var(--accent-ink)]');
      expect(cls, name).not.toMatch(/\btext-(white|black)\b/);
    }
    expect(SETTINGS_PRIMARY_BUTTON_CLASS).toContain('text-[var(--on-accent)]');
    expect(SETTINGS_DANGER_BUTTON_CLASS).toContain('text-[var(--danger-solid)]');
  });
});
