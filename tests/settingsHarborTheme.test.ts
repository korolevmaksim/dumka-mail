import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
// Settings build on the shared controls in ui.css and take every colour from
// the theme tokens, so light, dark and the soft style all apply.

const ROOT = join(__dirname, '../renderer/src');
const css = readFileSync(join(ROOT, 'components/settings/settings.css'), 'utf8');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return name.endsWith('.tsx') && name !== 'ContactsSettingsTab.tsx' ? [path] : [];
  });
}
const components = [...files(join(ROOT, 'components/settings')), ...files(join(ROOT, 'components/automation'))]
  .map(path => ({ name: relative(ROOT, path), text: readFileSync(path, 'utf8') }));
const offenders = (pattern: RegExp) => components.filter(file => pattern.test(file.text)).map(file => file.name);

describe('settings theme contract', () => {
  it('uses the shared controls', () => {
    const controls = readFileSync(join(ROOT, 'components/settings/SettingsControls.tsx'), 'utf8');
    for (const name of ['ui-switch', 'ui-input', 'ui-link']) expect(controls).toContain(name);
    const parts = readFileSync(join(ROOT, 'components/settings/tabs/SettingsPageParts.tsx'), 'utf8');
    expect(parts).toContain('ui-card');
  });

  it('takes colours from tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(offenders(/\btext-(white|black)\b|--accent-ink/)).toEqual([]);
  });

  it('scales every font size and keeps it at 11px or more', () => {
    for (const [, size] of css.matchAll(/font-size:\s*([^;]+);/g)) {
      if (/^var\(--(ui|meta|micro)\)$/.test(size)) continue;
      const match = /^calc\((\d+(?:\.\d+)?)px \* var\(--font-scale\)\)$/.exec(size);
      expect(match, size).not.toBeNull();
      expect(Number(match?.[1])).toBeGreaterThanOrEqual(11);
    }
  });

  it('has no one-off styling, bare checkboxes or locale dates left', () => {
    expect(offenders(/calc\(\d+px\*var/)).toEqual([]);
    expect(offenders(/type="checkbox"/)).toEqual([]);
    expect(offenders(/toLocale(Date|Time)?String|window\.confirm/)).toEqual([]);
  });

  it('defines every layout class it uses', () => {
    const used = new Set(components.flatMap(file => [...file.text.matchAll(/["'` ](st-[a-z-]+)(?=["'` ])/g)].map(match => match[1])));
    const missing = [...used].filter(name => !css.includes(`.${name}`));
    expect(missing).toEqual([]);
  });
});
