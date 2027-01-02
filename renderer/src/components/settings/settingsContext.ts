import { createContext, useContext, useEffect, useState } from 'react';
import type { SettingsPageId } from '../../../../shared/settingsNav';

/** The part of a page that was asked for: a `data-settings-anchor` or a `data-setting-row`. */
export interface SettingsReveal {
  target: string;
  /** Changes with every request, so asking twice reveals twice. */
  nonce: number;
}

export interface SettingsNavigation {
  reveal: SettingsReveal | null;
  openPage: (page: SettingsPageId, target?: string) => void;
  openAccount: (accountId: string) => void;
  openLogs: () => void;
}

export const SettingsNavigationContext = createContext<SettingsNavigation>({
  reveal: null,
  openPage: () => undefined,
  openAccount: () => undefined,
  openLogs: () => undefined,
});

export function useSettingsNavigation(): SettingsNavigation {
  return useContext(SettingsNavigationContext);
}

/** Open state of something collapsed that opens by itself when one of `holds` is asked for. */
export function useRevealable(holds: readonly string[], initiallyOpen = false): [boolean, (open: boolean) => void] {
  const { reveal } = useSettingsNavigation();
  const wanted = reveal !== null && holds.includes(reveal.target);
  const [open, setOpen] = useState(initiallyOpen || wanted);
  const nonce = wanted ? reveal.nonce : null;
  useEffect(() => {
    if (nonce !== null) setOpen(true);
  }, [nonce]);
  return [open, setOpen];
}
