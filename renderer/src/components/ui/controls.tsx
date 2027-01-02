// The shared controls of every screen. Styles live in `renderer/src/ui.css`.
import type { ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from 'react';
import type { LucideIcon } from 'lucide-react';

export type Tone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'ai';
export type ButtonVariant = 'secondary' | 'primary' | 'ghost' | 'ai' | 'aiGhost' | 'danger' | 'dangerSolid';

const VARIANT: Record<ButtonVariant, string> = {
  secondary: '',
  primary: 'ui-btn-primary',
  ghost: 'ui-btn-ghost',
  ai: 'ui-btn-ai',
  aiGhost: 'ui-btn-ghost ui-btn-ai',
  danger: 'ui-btn-danger',
  dangerSolid: 'ui-btn-danger-solid',
};

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function buttonClass(variant: ButtonVariant = 'secondary', size: 'md' | 'sm' = 'md', extra?: string): string {
  return cx('ui-btn', VARIANT[variant], size === 'sm' && 'ui-btn-sm', extra);
}

type NativeButton = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

export function Button({ variant, size, icon: Icon, className, children, type = 'button', ...rest }: NativeButton & {
  variant?: ButtonVariant; size?: 'md' | 'sm'; icon?: LucideIcon;
}) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </button>
  );
}

/** An icon-only button. `label` is both its accessible name and its tooltip. */
export function IconButton({ icon: Icon, label, size, active, className, title, type = 'button', ...rest }: NativeButton & {
  icon: LucideIcon; label: string; size?: 'md' | 'sm'; active?: boolean;
}) {
  return (
    <button type={type} aria-label={label} title={title ?? label} data-active={active || undefined}
      className={cx('ui-icon-btn', size === 'sm' && 'ui-icon-btn-sm', className)} {...rest}>
      <Icon aria-hidden="true" />
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="ui-kbd">{children}</kbd>;
}

export function Tag({ tone = 'neutral', icon: Icon, children, title, className }: {
  tone?: Tone; icon?: LucideIcon; children: ReactNode; title?: string; className?: string;
}) {
  return (
    <span className={cx('ui-tag', className)} data-tone={tone} title={title}>
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Switch({ checked, onChange, label, disabled }: {
  checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean;
}) {
  return <button type="button" role="switch" className="ui-switch" aria-checked={checked} aria-label={label}
    disabled={disabled} onClick={() => onChange(!checked)} />;
}

export function Segmented<T extends string>({ value, options, onChange, label, className }: {
  value: T; options: ReadonlyArray<{ value: T; label: ReactNode; title?: string }>;
  onChange: (next: T) => void; label: string; className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('ui-seg', className)}>
      {options.map(option => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value}
          title={option.title} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  );
}

export function initialsOf(name: string): string {
  const clean = name.replace(/["'<>()[\]]/g, ' ').trim();
  const source = clean.includes('@') && !clean.includes(' ') ? clean.split('@')[0].replace(/[._-]+/g, ' ') : clean;
  const words = source.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word[0] || ''));
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return letters.map(word => Array.from(word)[0]).join('').toUpperCase();
}

export function hueOf(seed: string): number {
  let hash = 0;
  for (const char of seed.toLowerCase()) hash = (hash * 31 + (char.codePointAt(0) || 0)) % 3600;
  return hash % 360;
}

/** Initials on a tint derived from `seed` (usually the address). Automated senders are square and neutral. */
export function Avatar({ name, seed, size = 28, automated = false, className }: {
  name: string; seed?: string; size?: number; automated?: boolean; className?: string;
}) {
  const initials = initialsOf(name || seed || '');
  const style = { '--hue': hueOf(seed || name), width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) } as CSSProperties;
  return (
    <span aria-hidden="true" className={cx('ui-avatar', className)} data-shape={automated ? 'square' : undefined} style={style}>
      {automated ? Array.from(initials)[0] : initials}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children, actions, className }: {
  icon: LucideIcon; title: string; children?: ReactNode; actions?: ReactNode; className?: string;
}) {
  return (
    <div className={cx('ui-empty', className)}>
      <span className="ui-empty-icon"><Icon aria-hidden="true" /></span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="ui-empty-actions">{actions}</div>}
    </div>
  );
}

export function Banner({ tone = 'neutral', icon: Icon, children, actions, className, role }: {
  tone?: Tone; icon?: LucideIcon; children: ReactNode; actions?: ReactNode; className?: string; role?: string;
}) {
  return (
    <div className={cx('ui-banner', className)} data-tone={tone} role={role}>
      {Icon && <Icon aria-hidden="true" />}
      <div className="min-w-[160px] flex-1">{children}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
