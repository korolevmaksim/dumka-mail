import { useState } from 'react';
import { Account } from '../../../shared/types';
import { initialsOf } from './ui/controls';

/** Deterministic avatar color from an email/name string. */
export function colorFromString(s: string): string {
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = s.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 52%, 52%)`;
}

/** Gravatar answers with a generated pattern when it has no photo; initials read better. */
export function accountPhotoUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  return url.replace(/([?&])d=identicon\b/, '$1d=404');
}

function accountInitials(acc: Account): string {
  return initialsOf(acc.displayName?.trim() || acc.email);
}

export function AccountAvatar({ acc, showAvatars = true }: { acc: Account; showAvatars?: boolean }) {
  const [imgError, setImgError] = useState(false);
  const photo = accountPhotoUrl(acc.avatarUrl);

  if (showAvatars && photo && !imgError) {
    return <img src={photo} alt="" className="w-full h-full object-cover" onError={() => setImgError(true)} />;
  }
  return <>{accountInitials(acc)}</>;
}

export function SettingsAccountAvatar({ acc }: { acc: Account }) {
  const [imgError, setImgError] = useState(false);
  const photo = accountPhotoUrl(acc.avatarUrl);

  if (photo && !imgError) {
    return <img src={photo} alt="" className="w-6 h-6 shrink-0 rounded-[7px] object-cover" onError={() => setImgError(true)} />;
  }
  return (
    <div aria-hidden="true" className="w-6 h-6 rounded-[7px] flex items-center justify-center text-[11px] font-semibold text-white shrink-0"
      style={{ backgroundColor: acc.colorHex }}>
      {accountInitials(acc)}
    </div>
  );
}
