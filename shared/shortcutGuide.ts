import { appKeymapBindings, type KeymapGroup } from './appKeymap';
import type { ShortcutSettings } from './types';

export interface GuideItem {
  keys: string;
  label: string;
}

export interface ShortcutGuideSection {
  title: string;
  items: GuideItem[];
}

const GROUP_ORDER: KeymapGroup[] = ['Universal', 'Mail List', 'Compose', 'Navigation'];

export function shortcutGuideSections(s: ShortcutSettings): ShortcutGuideSection[] {
  const bindings = appKeymapBindings(s);
  return GROUP_ORDER
    .map(title => ({
      title,
      items: bindings
        .filter(binding => binding.group === title)
        .map(binding => ({ label: binding.label, keys: binding.keys })),
    }))
    .filter(section => section.items.length > 0);
}

/** "⌘⇧E / E" as separate keys. A lone "/" stays one key. */
export function splitShortcutKeys(keys: string): string[] {
  return keys.split(' / ').map(part => part.trim()).filter(Boolean);
}

/** Sections dealt into two columns of similar length, keeping their order. */
export function shortcutGuideColumns(sections: readonly ShortcutGuideSection[]): [ShortcutGuideSection[], ShortcutGuideSection[]] {
  const columns: [ShortcutGuideSection[], ShortcutGuideSection[]] = [[], []];
  const heights = [0, 0];
  const byLength = [...sections].sort((a, b) => b.items.length - a.items.length);
  for (const section of byLength) {
    const column = heights[0] <= heights[1] ? 0 : 1;
    columns[column].push(section);
    heights[column] += section.items.length + 2;
  }
  for (const column of columns) column.sort((a, b) => sections.indexOf(a) - sections.indexOf(b));
  // The column holding the first section is read first.
  return columns[1][0] === sections[0] && sections[0] ? [columns[1], columns[0]] : columns;
}
