// Whether Longboard asks the desktop's keyring (KWallet, GNOME Keyring) for
// the key that cookies and kept passwords are encrypted with. Pure, so the
// rule is unit-tested.
//
// Asking it is not free on a TV: a locked keyring answers with a window of
// the desktop's own, asking for its password, which the remote cannot reach,
// and pages do not load until it is answered (measured 2026-12-02 with
// KWallet, docs/DECISIONS.md). Without it the engine uses a fixed key of its
// own ("basic"), which needs nothing from the desktop.

/**
 * True when the desktop's keyring is used. The person's choice in Settings
 * wins; until there is one, it is used only when passwords are kept, which
 * cannot be read without it.
 */
export function usesKeyring(setting: boolean | undefined, keptPasswords: number): boolean {
  return setting ?? keptPasswords > 0;
}

/**
 * The engine's `--password-store` value Longboard sets at start, or null to
 * leave the engine's own choice (by desktop) alone. Only Linux has the
 * switch, and one given on the command line is never overridden.
 */
export function passwordStoreSwitch(q: {
  platform: string;
  given: boolean;
  setting: boolean | undefined;
  keptPasswords: number;
}): 'basic' | null {
  if (q.platform !== 'linux' || q.given) return null;
  return usesKeyring(q.setting, q.keptPasswords) ? null : 'basic';
}
