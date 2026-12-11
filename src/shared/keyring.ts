// Whether Crumpet Browser asks the desktop's keyring (KWallet, GNOME Keyring) for
// the key that cookies and kept passwords are encrypted with. Pure, so the
// rule is unit-tested.
//
// Asking it is not free on a TV: a locked keyring answers with a window of
// the desktop's own, asking for its password, which the remote cannot type
// into, and pages do not load until it is answered (measured 2026-12-02 and
// again 2026-12-04 with KWallet, docs/DECISIONS.md). Without it the engine uses a fixed key of its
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
 * The engine's `--password-store` value Crumpet Browser sets at start, or null to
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

/**
 * How long Crumpet Browser holds its window back at start for the keyring to hand
 * over its key. A locked keyring asks for its password in a window of the
 * desktop's own; with Crumpet Browser's full-screen window opening at the same
 * moment the two fought for the front, and the desktop's window ended up
 * underneath with the page waiting on it (measured 2026-12-04 with KWallet,
 * docs/DECISIONS.md). An open keyring answers in milliseconds. After this
 * long Crumpet Browser puts up a screen of its own that says what is being waited
 * for and offers the ways on (main/keyring-ask.ts): a keyring that never
 * answers must not look like an app that did not start, and with no key no
 * website loads.
 */
export const KEYRING_WAIT_MS = 60_000;

/** Resolves when `answer` does, or after `ms`, whichever is first; never rejects. True when it answered in time. */
export function answeredWithin(answer: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    const done = (): void => {
      clearTimeout(timer);
      resolve(true);
    };
    answer.then(done, done);
  });
}

/**
 * A file with this name in Crumpet Browser's folder means: start once without the
 * desktop's keyring. The waiting screen leaves it when the person chooses
 * to go on without a keyring that has not answered; the next start takes it
 * away and keeps the engine from the keyring for that run.
 */
export const KEYRING_SKIP_FILE = 'keyring-skip';
