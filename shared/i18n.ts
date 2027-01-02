export const APP_LANGUAGES = ['system', 'en', 'pseudo'] as const;
export type AppLanguage = typeof APP_LANGUAGES[number];

export type TranslationKey =
  | 'settings.panel.title'
  | 'settings.panel.close'
  | 'settings.tabs.accounts'
  | 'settings.tabs.profile'
  | 'settings.tabs.general'
  | 'settings.tabs.inbox'
  | 'settings.tabs.classification'
  | 'settings.tabs.labels'
  | 'settings.tabs.contacts'
  | 'settings.tabs.calendar'
  | 'settings.tabs.compose'
  | 'settings.tabs.shortcuts'
  | 'settings.tabs.snippets'
  | 'settings.tabs.notifications'
  | 'settings.tabs.ai'
  | 'settings.tabs.mcp'
  | 'settings.tabs.privacy'
  | 'settings.tabs.appearance'
  | 'settings.tabs.logging'
  | 'settings.tabs.data'
  | 'settings.tabs.about'
  | 'settings.general.title'
  | 'settings.general.description'
  | 'settings.general.language.title'
  | 'settings.general.language.description'
  | 'settings.general.language.system'
  | 'settings.general.language.english'
  | 'settings.general.language.pseudo'
  | 'settings.general.startup.title'
  | 'settings.general.startup.description'
  | 'settings.general.startup.today'
  | 'settings.general.startup.inbox'
  | 'settings.general.startup.lastSelectedAccount'
  | 'settings.general.startup.commandPalette'
  | 'settings.general.defaultSplit.title'
  | 'settings.general.defaultSplit.description'
  | 'settings.general.showBottomShortcutBar.title'
  | 'settings.general.showBottomShortcutBar.description'
  | 'settings.general.showRecentFiles.title'
  | 'settings.general.showRecentFiles.description'
  | 'settings.general.openLinksInBackground.title'
  | 'settings.general.openLinksInBackground.description'
  | 'settings.general.confirmBeforeQuitting.title'
  | 'settings.general.confirmBeforeQuitting.description'
  | 'settings.general.launchAtLogin.title'
  | 'settings.general.showUnreadBadge.title'
  | 'settings.general.showUnreadBadge.description'
  | 'settings.general.keepDraftsAcrossLaunches.title'
  | 'settings.general.keepDraftsAcrossLaunches.description'
  | 'settings.general.attachmentDownloadFolder.title'
  | 'settings.general.attachmentDownloadFolder.description'
  | 'settings.general.attachmentDownloadFolder.choose'
  | 'settings.general.attachmentDownloadFolder.reset'
  | 'settings.general.attachmentDownloadFolder.systemDownloads'
  | 'settings.privacy.title'
  | 'settings.privacy.description'
  | 'settings.privacy.loadRemoteImages.title'
  | 'settings.privacy.loadRemoteImages.description'
  | 'settings.privacy.includeBodiesInSearchIndex.title'
  | 'settings.privacy.includeBodiesInSearchIndex.description'
  | 'settings.privacy.redactLogs.title'
  | 'settings.privacy.redactLogs.description'
  | 'settings.privacy.useKeychainForSecrets.title'
  | 'settings.privacy.useKeychainForSecrets.description'
  | 'settings.privacy.clearCacheOnDisconnect.title'
  | 'settings.privacy.clearCacheOnDisconnect.description'
  | 'settings.updates.title'
  | 'settings.updates.loadingStatus'
  | 'settings.updates.restart'
  | 'settings.updates.check'
  | 'settings.updates.checking';

const ENGLISH: Record<TranslationKey, string> = {
  'settings.panel.title': 'Settings',
  'settings.panel.close': 'Close settings',
  'settings.tabs.accounts': 'Accounts',
  'settings.tabs.profile': 'Profile',
  'settings.tabs.general': 'General',
  'settings.tabs.inbox': 'Inbox',
  'settings.tabs.classification': 'Classification',
  'settings.tabs.labels': 'Labels',
  'settings.tabs.contacts': 'Contacts',
  'settings.tabs.calendar': 'Calendar',
  'settings.tabs.compose': 'Compose',
  'settings.tabs.shortcuts': 'Shortcuts',
  'settings.tabs.snippets': 'Snippets',
  'settings.tabs.notifications': 'Notifications',
  'settings.tabs.ai': 'AI assistant',
  'settings.tabs.mcp': 'Tools, MCP and web search',
  'settings.tabs.privacy': 'Privacy',
  'settings.tabs.appearance': 'Appearance',
  'settings.tabs.logging': 'Diagnostics',
  'settings.tabs.data': 'Backup and export',
  'settings.tabs.about': 'About',
  'settings.general.title': 'General',
  'settings.general.description': 'How Dumka Mail looks and behaves.',
  'settings.general.language.title': 'Language',
  'settings.general.language.description': 'The language of the few translated settings',
  'settings.general.language.system': 'Same as this Mac',
  'settings.general.language.english': 'English',
  'settings.general.language.pseudo': 'Test language',
  'settings.general.startup.title': 'Open the command palette at launch',
  'settings.general.startup.description': 'What Dumka Mail shows when it opens',
  'settings.general.startup.today': 'Inbox',
  'settings.general.startup.inbox': 'Inbox',
  'settings.general.startup.lastSelectedAccount': 'Last selected account',
  'settings.general.startup.commandPalette': 'Command palette',
  'settings.general.defaultSplit.title': 'Default category',
  'settings.general.defaultSplit.description': 'Category chosen at launch',
  'settings.general.showBottomShortcutBar.title': 'Shortcut bar',
  'settings.general.showBottomShortcutBar.description': 'A row of shortcut hints at the bottom of the window',
  'settings.general.showRecentFiles.title': 'Recent files above the list',
  'settings.general.showRecentFiles.description': 'Latest attachments from the conversations shown',
  'settings.general.openLinksInBackground.title': 'Open links in the background',
  'settings.general.openLinksInBackground.description': 'Links open in your browser while you stay in Dumka Mail',
  'settings.general.confirmBeforeQuitting.title': 'Ask before quitting',
  'settings.general.confirmBeforeQuitting.description': 'Confirm before Dumka Mail quits',
  'settings.general.launchAtLogin.title': 'Open at login',
  'settings.general.showUnreadBadge.title': 'Unread count on the app icon',
  'settings.general.showUnreadBadge.description': 'Unread mail you would be notified about, following each account’s notification setting',
  'settings.general.keepDraftsAcrossLaunches.title': 'Keep drafts',
  'settings.general.keepDraftsAcrossLaunches.description': 'Unsent messages are kept on this Mac and come back after a restart',
  'settings.general.attachmentDownloadFolder.title': 'Download folder',
  'settings.general.attachmentDownloadFolder.description': 'Where attachments are saved',
  'settings.general.attachmentDownloadFolder.choose': 'Change…',
  'settings.general.attachmentDownloadFolder.reset': 'Use Downloads',
  'settings.general.attachmentDownloadFolder.systemDownloads': 'Downloads',
  'settings.privacy.title': 'Privacy & data',
  'settings.privacy.description': 'What Dumka Mail keeps on this Mac and what it lets out.',
  'settings.privacy.loadRemoteImages.title': 'Load remote images',
  'settings.privacy.loadRemoteImages.description': 'Images in messages load from the web',
  'settings.privacy.includeBodiesInSearchIndex.title': 'Search inside message text',
  'settings.privacy.includeBodiesInSearchIndex.description': 'Search finds words anywhere in a message',
  'settings.privacy.redactLogs.title': 'Hide personal details in logs',
  'settings.privacy.redactLogs.description': 'Email addresses and your user name are hidden in logs',
  'settings.privacy.useKeychainForSecrets.title': 'Keep AI keys in the Mac keychain',
  'settings.privacy.useKeychainForSecrets.description': 'AI keys you save are locked away by macOS',
  'settings.privacy.clearCacheOnDisconnect.title': 'Remove mail when an account is disconnected',
  'settings.privacy.clearCacheOnDisconnect.description': 'Disconnecting an account deletes its mail from this Mac',
  'settings.updates.title': 'App updates',
  'settings.updates.loadingStatus': 'Checking update status…',
  'settings.updates.restart': 'Restart',
  'settings.updates.check': 'Check for updates',
  'settings.updates.checking': 'Checking',
};

function pseudoLocalize(value: string): string {
  return `[!! ${value.replace(/[A-Za-z]/g, match => {
    const upper = match.toUpperCase() === match;
    const mapped = {
      a: 'aa',
      e: 'ee',
      i: 'ii',
      o: 'oo',
      u: 'uu',
    }[match.toLowerCase()] || match;
    return upper ? mapped.toUpperCase() : mapped;
  })} !!]`;
}

export function normalizeAppLanguage(value: unknown): AppLanguage {
  return APP_LANGUAGES.includes(value as AppLanguage) ? value as AppLanguage : 'system';
}

export function resolvedAppLanguage(language: AppLanguage): Exclude<AppLanguage, 'system'> {
  return language === 'system' ? 'en' : language;
}

export function translate(language: AppLanguage, key: TranslationKey): string {
  const text = ENGLISH[key];
  return resolvedAppLanguage(language) === 'pseudo' ? pseudoLocalize(text) : text;
}

export function createTranslator(language: AppLanguage): (key: TranslationKey) => string {
  return (key) => translate(language, key);
}
