import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SETTINGS_NAV_ITEMS,
  SETTINGS_PAGES,
  accountMatchesSettingsQuery,
  filterSettingsNavItems,
  settingsNavItem,
  settingsPageForTab,
  type SettingsTabId,
} from '../shared/settingsNav';
import { SETTINGS_SEARCH_ENTRIES, searchSettings } from '../shared/settingsSearch';
import { consumeRequestedSettingsTarget, requestSettingsTab } from '../renderer/src/lib/settingsNavigation';

const OLD_TABS: SettingsTabId[] = ['accounts', 'profile', 'general', 'inbox', 'classification', 'labels', 'contacts', 'calendar', 'compose',
  'shortcuts', 'snippets', 'notifications', 'ai', 'mcp', 'privacy', 'appearance', 'logging', 'data', 'about'];

const ROOT = join(__dirname, '../renderer/src/components');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && name !== 'ContactsSettingsTab.tsx' ? [readFileSync(path, 'utf8')] : [];
  });
}
const source = [...sources(join(ROOT, 'settings')), ...sources(join(ROOT, 'automation'))].join('\n');
const rendered = (target: string) => source.includes(`"${target}"`) || source.includes(`'${target}'`);

describe('settingsNav', () => {
  it('has eight pages', () => {
    expect(SETTINGS_PAGES.map(page => page.name)).toEqual(['General', 'Accounts', 'Inbox & notifications', 'AI assistant', 'Rules', 'Writing', 'Calendar', 'Privacy & data']);
    for (const page of SETTINGS_PAGES) {
      expect(settingsNavItem(page.tab)).toMatchObject({ page: page.id });
      expect(settingsNavItem(page.tab).anchor).toBeUndefined();
    }
  });

  it('keeps every older tab valid and leads to a part that exists', () => {
    for (const tab of OLD_TABS) {
      const item = settingsNavItem(tab);
      expect(item.id).toBe(tab);
      if (item.anchor) expect(source, `${tab} → ${item.anchor}`).toContain(`anchor="${item.anchor}"`);
    }
    requestSettingsTab('labels');
    const target = consumeRequestedSettingsTarget();
    expect(target?.kind === 'tab' && settingsPageForTab(target.tab)).toBe('inbox');
  });

  it('opens collapsed parts that an older tab points into', () => {
    expect(source).toMatch(/'logging', 'redactLogs'/);
    expect(source).toContain('useRevealable([\'shortcuts\'');
  });

  it('filters by name, page, or keywords', () => {
    expect(filterSettingsNavItems('backup').map(item => item.id)).toEqual(['data']);
    expect(filterSettingsNavItems('gmail').map(item => item.id)).toContain('accounts');
    expect(filterSettingsNavItems('zzzz')).toHaveLength(0);
    expect(filterSettingsNavItems('')).toHaveLength(SETTINGS_NAV_ITEMS.length);
  });

  it('matches account pages by address and by what the page holds', () => {
    expect(accountMatchesSettingsQuery('', 'alex@northwind.example')).toBe(true);
    expect(accountMatchesSettingsQuery('northwind', 'alex@northwind.example')).toBe(true);
    expect(accountMatchesSettingsQuery('sender rules', 'alex@northwind.example')).toBe(true);
    expect(accountMatchesSettingsQuery('backup', 'alex@northwind.example')).toBe(false);
  });
});

describe('settings search', () => {
  it('finds single settings across pages, best match first', () => {
    expect(searchSettings('')).toEqual([]);
    expect(searchSettings('quiet')[0]).toMatchObject({ page: 'inbox', target: 'quietHoursEnabled' });
    expect(searchSettings('undo send')[0]).toMatchObject({ page: 'writing', target: 'sendUndoDelay' });
    expect(searchSettings('tavily')[0]).toMatchObject({ page: 'ai', target: 'web-search' });
    expect(searchSettings('keychain')[0]).toMatchObject({ page: 'data', target: 'useKeychainForSecrets' });
    expect(searchSettings('follow-up radar').length).toBeGreaterThan(0);
    expect(searchSettings('zzzz')).toEqual([]);
  });

  it('covers every page and every older tab', () => {
    for (const page of SETTINGS_PAGES) expect(SETTINGS_SEARCH_ENTRIES.some(entry => entry.page === page.id)).toBe(true);
    for (const item of SETTINGS_NAV_ITEMS) expect(searchSettings(item.name).some(entry => entry.page === item.page), item.name).toBe(true);
  });

  it('points only at targets the pages render', () => {
    const missing = SETTINGS_SEARCH_ENTRIES.filter(entry => entry.target && !rendered(entry.target)).map(entry => entry.target);
    expect(missing).toEqual([]);
  });
});
