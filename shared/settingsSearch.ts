// What settings search finds: one entry per setting or part of a page.
// `target` is a `data-setting-row` or `data-settings-anchor` on that page.
import { SETTINGS_NAV_ITEMS, SETTINGS_PAGES, matchesSettingsQuery, settingsPageInfo, settingsQueryWords, type SettingsPageId } from './settingsNav';

export interface SettingsSearchEntry {
  page: SettingsPageId;
  target?: string;
  title: string;
  /** Where on the page it is. */
  where: string;
  keywords: string;
}

type Row = [target: string, title: string, keywords?: string];

function group(page: SettingsPageId, where: string, rows: Row[]): SettingsSearchEntry[] {
  return rows.map(([target, title, keywords = '']) => ({ page, target, title, where, keywords }));
}

const ENTRIES: SettingsSearchEntry[] = [
  ...group('general', 'Appearance', [
    ['theme', 'Theme', 'light dark mode auto appearance'],
    ['accentColor', 'Accent color', 'colour highlight'],
    ['sidebarStyle', 'Sidebar', 'tinted plain navigation'],
    ['density', 'Density', 'compact comfortable spacious spacing'],
    ['fontScale', 'Text size', 'font scale zoom bigger smaller'],
    ['readerMaxWidth', 'Message width', 'reader line length wide narrow'],
    ['showAvatars', 'Show avatars', 'pictures photos initials'],
    ['enablePreviewPane', 'Reading pane', 'preview split layout'],
  ]),
  ...group('general', 'Behavior', [
    ['launchAtLogin', 'Open at login', 'launch startup start automatically'],
    ['showUnreadBadge', 'Unread count on the app icon', 'badge dock'],
    ['confirmBeforeQuitting', 'Ask before quitting', 'confirm quit exit close'],
    ['openLinksInBackground', 'Open links in the background', 'browser focus'],
  ]),
  ...group('general', 'Keyboard shortcuts', [
    ['singleKeyShortcuts', 'Single-key shortcuts', 'keyboard hotkeys j k'],
    ['shortcutList', 'All keyboard shortcuts', 'keymap cheat sheet guide keys'],
  ]),
  ...group('general', 'Advanced', [
    ['interfaceStyle', 'Style', 'classic soft interface skin'],
    ['accentHex', 'Accent color code', 'hex custom colour'],
    ['shortcutPreset', 'Shortcut set', 'preset superhuman gmail apple mail'],
    ['commandPaletteEnabled', 'Command palette', 'cmd k'],
    ['composeShortcutEnabled', 'C to compose', 'shortcut new message'],
    ['reminderShortcutEnabled', 'H to snooze', 'shortcut reminder later'],
    ['showBottomShortcutBar', 'Shortcut bar', 'hints bottom'],
    ['startupBehavior', 'Open the command palette at launch', 'startup behavior'],
  ]),
  ...group('accounts', 'Accounts', [
    ['addAccount', 'Add account', 'connect gmail onboard sign in'],
    ['accounts', 'Manage accounts', 'reconnect disconnect credentials google'],
    ['contacts', 'Contacts', 'people address book groups'],
  ]),
  ...group('accounts', 'Profile', [
    ['fullName', 'Full name', 'profile'],
    ['role', 'Role', 'job title profile'],
    ['company', 'Company', 'organization organisation profile'],
  ]),
  ...group('inbox', 'Inbox', [
    ['inboxOrder', 'Inbox order', 'priority newest sort chronological grouped'],
    ['showRecentFiles', 'Recent files above the list', 'attachments shelf'],
    ['autoMarkReadOnOpen', 'Mark as read when opened', 'auto read unread'],
    ['openNextThreadAfterDone', 'Open the next conversation after archiving', 'auto advance done'],
    ['collapseReadThreads', 'Collapse earlier read messages', 'expand thread'],
  ]),
  ...group('inbox', 'Waiting for a reply', [
    ['enableFollowUps', 'Track unanswered questions', 'follow up follow-up radar waiting'],
    ['followUpThresholdHours', 'Show in Waiting after', 'follow up wait delay'],
    ['followUpMaxAgeDays', 'Stop showing in Waiting after', 'follow up lookback age'],
    ['followUpMaxItems', 'Most conversations tracked', 'follow up limit'],
    ['dailyBriefing', 'Show follow-ups in Calendar', 'daily briefing'],
  ]),
  ...group('inbox', 'Notifications', [
    ['desktopNotifications', 'Desktop notifications', 'alerts banners'],
    ['notificationMode', 'Notify me about', 'people only all mail notifications'],
    ['notifyImportantOnly', 'Only important mail', 'notifications filter'],
    ['reminderNotifications', 'Notifications for snoozed conversations and events', 'reminders later'],
    ['sound', 'Play a sound', 'notification chime'],
    ['quietHoursEnabled', 'Quiet hours', 'do not disturb mute night'],
  ]),
  ...group('inbox', 'Labels', [['labels', 'Labels', 'gmail folders tags rename create']]),
  ...group('ai', 'Provider', [
    ['provider', 'AI provider and model', 'openai anthropic claude gemini openrouter deepseek ollama api key add a model llm'],
    ['ai-access', 'AI access', 'permission privacy mail text allow'],
  ]),
  ...group('ai', 'What AI does', [
    ['backgroundSorting', 'Sort new mail automatically', 'background sorting triage'],
    ['proactiveDraftsEnabled', 'Prepare drafts in advance', 'proactive auto draft'],
    ['replyStyleFromSent', 'Match my writing style', 'voice sent mail'],
    ['replyTone', 'Reply tone', 'direct concise warm formal'],
    ['smartCompose', 'Suggestions while typing', 'smart compose autocomplete'],
    ['translationEnabled', 'Offer translation', 'translate language'],
    ['savePromptHistory', 'Keep chat history', 'prompt history ask dumka'],
    ['personalizationNotes', 'About you', 'personalization notes context instructions'],
  ]),
  ...group('ai', 'Summaries', [
    ['summaryLanguage', 'Summary language', 'summaries'],
    ['summaryInstructions', 'Summary instructions', 'summaries context'],
  ]),
  ...group('ai', 'AI assistant', [
    ['embeddings', 'Related search results', 'semantic search embeddings vectors index'],
    ['externalToolsEnabled', 'Let Ask Dumka use tools', 'external tools'],
    ['web-search', 'Web search', 'tavily brave perplexity'],
    ['mcp-servers', 'MCP servers', 'model context protocol tools'],
    ['prompts', 'Saved prompts', 'prompt shortcuts'],
  ]),
  ...group('ai', 'Advanced', [
    ['sortingEngine', 'Sorting engine', 'openai decisions confidence'],
    ['backgroundModel', 'Model for background work', 'automation model provider'],
    ['summaryProvider', 'Model for summaries', 'summary provider'],
    ['allowMailBodyContext', 'Allow AI access by default', 'mail body context'],
    ['providerPreference', 'Main provider', 'automatic disable turn off ai'],
    ['globalDefaultModel', 'Model override', 'interactive model custom'],
    ['providers', 'All providers', 'api keys base url endpoint reasoning thinking credentials'],
    ['suggestDrafts', 'Extra drafts in advance', 'agent rules draft suggestions trigger'],
  ]),
  ...group('rules', 'Rules', [
    ['sender-rules', 'Sender rules', 'archive on arrival autonomy agent automatically'],
    ['sender-groups', 'Sorted by sender', 'sender sections groups always'],
    ['mail-rules', 'Mail rules', 'automation filters forward auto reply'],
    ['legacy-categories', 'Legacy categories', 'classification tabs splits'],
  ]),
  ...group('writing', 'Sending', [
    ['afterSend', 'After sending a reply', 'send and archive keep'],
    ['sendUndoDelay', 'Undo send', 'delay cancel'],
    ['holdLateScheduledSends', 'Hold late scheduled mail', 'send later'],
  ]),
  ...group('writing', 'Composing', [
    ['alwaysReplyAll', 'Reply to everyone by default', 'reply all cc'],
    ['spellCheck', 'Check spelling', 'spellcheck'],
    ['defaultFontSize', 'Text size in the composer', 'font compose'],
    ['signature', 'Signature', 'gmail sign off'],
    ['snippets', 'Snippets', 'templates canned responses expand tab'],
    ['defaultSnippet', 'Default snippet', 'template'],
  ]),
  ...group('writing', 'Advanced', [
    ['keepDraftsAcrossLaunches', 'Keep drafts', 'restore drafts launch'],
    ['autoSaveDrafts', 'Save drafts as you type', 'autosave'],
  ]),
  ...group('calendar', 'Calendar', [
    ['calendarAccess', 'Google Calendar', 'connect sync'],
    ['defaultView', 'Calendar view', 'day week month agenda'],
    ['weekStartsOn', 'Week starts on', 'monday sunday'],
    ['showWeekends', 'Show weekends', 'saturday sunday'],
    ['secondaryTimeZone', 'Second time zone', 'timezone'],
    ['defaultMeetingDurationMinutes', 'Default duration', 'meeting length event'],
    ['defaultReminderMinutes', 'Default reminder', 'event alert'],
    ['defaultConferenceProvider', 'Default meeting link', 'google meet video call conference'],
    ['defaultTravelTimeMinutes', 'Travel time', 'buffer block'],
    ['hideNotificationDetails', 'Hide event details in notifications', 'privacy'],
    ['availabilityHours', 'Working hours', 'availability free time'],
    ['availabilityLookaheadDays', 'Look ahead for free time', 'availability lookahead'],
    ['calendlyUrl', 'Calendly link', 'booking scheduling'],
    ['calComUrl', 'Cal.com link', 'booking scheduling'],
    ['favoriteTimeZones', 'World clocks', 'favorite time zones'],
    ['availabilitySlotStepMinutes', 'Spacing of suggested times', 'slot step availability'],
  ]),
  ...group('data', 'Privacy & data', [
    ['loadRemoteImages', 'Load remote images', 'pictures tracking privacy'],
    ['clearCacheOnDisconnect', 'Remove mail when an account is disconnected', 'cache purge'],
    ['includeBodiesInSearchIndex', 'Search inside message text', 'body index full text'],
    ['attachmentDownloadFolder', 'Download folder', 'attachments save'],
    ['offlineCoverage', 'Messages ready offline', 'storage download repair'],
    ['autoBackupEnabled', 'Daily automatic backup', 'retention keep'],
    ['backupNow', 'Back up now', 'backup'],
    ['restore', 'Restore from backup', ''],
    ['export', 'Export mail', 'mbox download'],
    ['appUpdates', 'App updates', 'version about check'],
    ['logs', 'View logs', 'diagnostics troubleshooting'],
  ]),
  ...group('data', 'Advanced', [
    ['redactLogs', 'Hide personal details in logs', 'redact'],
    ['logRetention', 'Keep logs for', 'retention diagnostics'],
    ['logMaxEntries', 'Most entries to keep', 'log limit'],
    ['useKeychainForSecrets', 'Keep AI keys in the Mac keychain', 'secrets credentials'],
    ['speed', 'Speed on this Mac', 'performance'],
  ]),
];

export const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntry[] = ENTRIES;

function score(entry: SettingsSearchEntry, query: string): number {
  const title = entry.title.toLowerCase();
  const needle = query.trim().toLowerCase();
  if (title === needle) return 0;
  if (title.startsWith(needle)) return 1;
  if (matchesSettingsQuery(query, title)) return 2;
  if (matchesSettingsQuery(query, title, entry.keywords)) return 3;
  return 4;
}

/** Best matches first. Pages and older tab names are found too. */
export function searchSettings(query: string, limit = 30): SettingsSearchEntry[] {
  if (settingsQueryWords(query).length === 0) return [];
  const pages: SettingsSearchEntry[] = SETTINGS_PAGES.map(page => ({ page: page.id, title: page.name, where: 'Page', keywords: '' }));
  const found = [...pages, ...ENTRIES].filter(entry => matchesSettingsQuery(query, entry.title, entry.keywords, entry.where, settingsPageInfo(entry.page).name));
  // A word only the older tab list knows still leads to its part.
  for (const item of SETTINGS_NAV_ITEMS) {
    if (found.some(entry => entry.page === item.page && (entry.target === item.anchor || !item.anchor))) continue;
    if (matchesSettingsQuery(query, item.name, item.keywords)) found.push({ page: item.page, target: item.anchor, title: item.name, where: settingsPageInfo(item.page).name, keywords: item.keywords });
  }
  return found
    .map((entry, index) => ({ entry, index, rank: score(entry, query) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(item => item.entry);
}
