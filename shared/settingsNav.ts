/**
 * Every id Settings can be opened with. The ids of the older, separate tabs
 * stay valid: each one opens the page that now holds its content and reveals
 * that part of the page.
 */
export type SettingsTabId =
  | 'accounts'
  | 'profile'
  | 'general'
  | 'inbox'
  | 'classification'
  | 'rules'
  | 'labels'
  | 'contacts'
  | 'calendar'
  | 'compose'
  | 'shortcuts'
  | 'snippets'
  | 'notifications'
  | 'ai'
  | 'mcp'
  | 'privacy'
  | 'appearance'
  | 'logging'
  | 'data'
  | 'about';

export type SettingsPageId = 'general' | 'accounts' | 'inbox' | 'ai' | 'rules' | 'writing' | 'calendar' | 'data';

export interface SettingsPageInfo {
  id: SettingsPageId;
  name: string;
  /** The id that opens this page at its top. */
  tab: SettingsTabId;
}

export const SETTINGS_PAGES: readonly SettingsPageInfo[] = [
  { id: 'general', name: 'General', tab: 'general' },
  { id: 'accounts', name: 'Accounts', tab: 'accounts' },
  { id: 'inbox', name: 'Inbox & notifications', tab: 'inbox' },
  { id: 'ai', name: 'AI assistant', tab: 'ai' },
  { id: 'rules', name: 'Rules', tab: 'rules' },
  { id: 'writing', name: 'Writing', tab: 'compose' },
  { id: 'calendar', name: 'Calendar', tab: 'calendar' },
  { id: 'data', name: 'Privacy & data', tab: 'privacy' },
];

export interface SettingsNavItem {
  id: SettingsTabId;
  page: SettingsPageId;
  name: string;
  /** Part of the page to reveal (`data-settings-anchor`); absent opens the page at its top. */
  anchor?: string;
  keywords: string;
}

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  { id: 'general', page: 'general', name: 'General', keywords: 'startup behavior behaviour open at login launch background unread badge dock icon count' },
  { id: 'appearance', page: 'general', name: 'Appearance', anchor: 'appearance', keywords: 'theme density spacing dark light font text size scale accent color style reading pane message width pictures avatars sidebar' },
  { id: 'shortcuts', page: 'general', name: 'Keyboard shortcuts', anchor: 'shortcuts', keywords: 'keyboard keymap keys single-key command palette archive snooze later superhuman gmail apple mail vim j k' },
  { id: 'accounts', page: 'accounts', name: 'Accounts', keywords: 'gmail connect onboard credentials add account reconnect disconnect' },
  { id: 'profile', page: 'accounts', name: 'Profile', anchor: 'profile', keywords: 'name role company' },
  { id: 'contacts', page: 'accounts', name: 'Contacts', anchor: 'contacts', keywords: 'people groups address book' },
  { id: 'inbox', page: 'inbox', name: 'Inbox', keywords: 'order priority newest follow-up follow ups waiting mark read archive' },
  { id: 'notifications', page: 'inbox', name: 'Notifications', anchor: 'notifications', keywords: 'alerts quiet hours sound' },
  { id: 'labels', page: 'inbox', name: 'Labels', anchor: 'labels', keywords: 'gmail labels folders tags' },
  { id: 'ai', page: 'ai', name: 'AI assistant', keywords: 'ai openai anthropic gemini model provider api key add a model embeddings' },
  { id: 'mcp', page: 'ai', name: 'Tools, MCP and web search', anchor: 'mcp', keywords: 'mcp tools search tavily brave perplexity' },
  { id: 'rules', page: 'rules', name: 'Rules', keywords: 'sender rules automation filters archive on arrival' },
  { id: 'classification', page: 'rules', name: 'Legacy categories', anchor: 'legacy-categories', keywords: 'classification rules categories tabs splits' },
  { id: 'compose', page: 'writing', name: 'Writing', keywords: 'compose drafts send signature undo font send later scheduled late hold' },
  { id: 'snippets', page: 'writing', name: 'Snippets', anchor: 'snippets', keywords: 'templates canned responses' },
  { id: 'calendar', page: 'calendar', name: 'Calendar', keywords: 'agenda events availability meetings' },
  { id: 'privacy', page: 'data', name: 'Privacy', keywords: 'privacy pictures images keychain remote search logs cache disconnect' },
  { id: 'data', page: 'data', name: 'Backup and export', anchor: 'data', keywords: 'backup restore export storage mbox' },
  { id: 'about', page: 'data', name: 'About', anchor: 'about', keywords: 'version app updates update speed offline' },
  { id: 'logging', page: 'data', name: 'Diagnostics', anchor: 'logging', keywords: 'diagnostics logs logging troubleshooting' },
];

/** What an account page holds, so settings search can land on it. */
export const ACCOUNT_PAGE_KEYWORDS = 'account signature after sending reply archive notifications agent sender rules model mail text ai access calendar contacts reconnect disconnect';

export function settingsNavItem(tab: SettingsTabId): SettingsNavItem {
  return SETTINGS_NAV_ITEMS.find(item => item.id === tab) ?? SETTINGS_NAV_ITEMS[0];
}

export function settingsPageForTab(tab: SettingsTabId): SettingsPageId {
  return settingsNavItem(tab).page;
}

export function settingsPageInfo(page: SettingsPageId): SettingsPageInfo {
  return SETTINGS_PAGES.find(item => item.id === page) ?? SETTINGS_PAGES[0];
}

/** Lowercased words of a query; every one of them has to match. */
export function settingsQueryWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(word => word && word !== '&');
}

export function matchesSettingsQuery(query: string, ...haystacks: string[]): boolean {
  const text = haystacks.join(' ').toLowerCase();
  return settingsQueryWords(query).every(word => text.includes(word));
}

export function filterSettingsNavItems(query: string, items: SettingsNavItem[] = SETTINGS_NAV_ITEMS): SettingsNavItem[] {
  if (settingsQueryWords(query).length === 0) return items;
  return items.filter(item => matchesSettingsQuery(query, item.name, settingsPageInfo(item.page).name, item.keywords));
}

/** An account stays visible in search when the query names the account or anything on its page. */
export function accountMatchesSettingsQuery(query: string, accountEmail: string, displayName = ''): boolean {
  return matchesSettingsQuery(query, accountEmail, displayName, 'accounts', ACCOUNT_PAGE_KEYWORDS);
}
