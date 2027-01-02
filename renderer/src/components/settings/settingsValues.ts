// Small pure helpers for settings values.

const COUNT = new Intl.NumberFormat('en-US');

export function formatCount(value: number): string {
  return COUNT.format(value);
}

export function countLabel(count: number, one: string, other = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : other}`;
}

export function clampNumber(raw: string | number, min: number, max: number, fallback: number): number {
  const value = typeof raw === 'number' ? raw : raw.trim() === '' ? NaN : Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** "9:05", "0905" or "9" → "09:05" / "09:00"; null when it is not a time of day. */
export function normalizeClock(raw: string): string | null {
  const text = raw.trim();
  const match = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(text) ?? /^(\d{1,2})(\d{2})$/.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Preset choices plus the stored value, so a custom value is never lost from the list. */
export function presetOptions(presets: readonly number[], current: number, label: (value: number) => string): Array<{ value: number; label: string }> {
  const values = Number.isFinite(current) && !presets.includes(current) ? [...presets, current].sort((a, b) => a - b) : presets;
  return values.map(value => ({ value, label: label(value) }));
}

export function hoursLabel(hours: number): string {
  if (hours >= 168 && hours % 168 === 0) return countLabel(hours / 168, 'week');
  if (hours >= 24 && hours % 24 === 0) return countLabel(hours / 24, 'day');
  return countLabel(hours, 'hour');
}

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}
