// Which of the desktop's keyrings Crumpet Browser can open by itself, and how it
// names them to the person. Pure, so it is unit-tested; the talking is in
// main/keyring-unlock.ts.
//
// Two are known (measured 2026-12-04, docs/DECISIONS.md): KDE Wallet, by the
// call its own login module makes, and GNOME Keyring, by the interface it
// keeps for its own tools. Anything else that answers as a keyring is left
// to ask in its own window, as before.

export type KeyringKind = 'kwallet' | 'gnome';

/**
 * What a keyring says about itself before the engine asks it for its key.
 * `open`: nothing to do. `locked`: wants its password. `none`: there is no
 * keyring yet and the first use would ask for a password to make one.
 * `unsupported`: locked, and not in a way Crumpet Browser can open.
 */
export type KeyringState = 'open' | 'locked' | 'none' | 'unsupported';

export interface KeyringStatus {
  kind: KeyringKind;
  state: KeyringState;
}

/** What handing over a password came to. */
export type UnlockResult = 'ok' | 'wrong' | 'failed';

/** The keyring's name as the person knows it. */
export const keyringName = (kind: KeyringKind | null): string =>
  kind === 'kwallet' ? 'KDE Wallet' : kind === 'gnome' ? 'GNOME Keyring' : "the desktop's keyring";

/**
 * True on a KDE desktop, where the engine goes to KDE Wallet; anywhere else
 * it goes to whatever answers as the desktop's secret service. The same two
 * variables the engine reads.
 */
export function onKde(env: { XDG_CURRENT_DESKTOP?: string; KDE_FULL_SESSION?: string }): boolean {
  return (
    (env.XDG_CURRENT_DESKTOP ?? '').split(':').some((name) => name.trim().toUpperCase() === 'KDE') ||
    Boolean(env.KDE_FULL_SESSION)
  );
}

/** KDE Wallet's services to try, newest first, or the one the session says it runs. */
export function kwalletServices(env: { KDE_SESSION_VERSION?: string }): Array<{ destination: string; path: string }> {
  const of = (v: string): { destination: string; path: string } => ({
    destination: `org.kde.kwalletd${v}`,
    path: `/modules/kwalletd${v}`,
  });
  return env.KDE_SESSION_VERSION === '5' ? [of('5'), of('6')] : [of('6'), of('5')];
}

/**
 * Newer KDE Wallet (seen in 6.24) is two programs: the old name answers as
 * before but only passes things on, and the wallet itself is held by this
 * one, which is where it is opened and asked whether it is open.
 */
export const KSECRETD = { destination: 'org.kde.ksecretd', path: '/ksecretd' } as const;

/** Where KDE Wallet keeps its files. */
export function kwalletFolder(env: { XDG_DATA_HOME?: string; HOME?: string }): string | null {
  if (env.XDG_DATA_HOME) return `${env.XDG_DATA_HOME}/kwalletd`;
  return env.HOME ? `${env.HOME}/.local/share/kwalletd` : null;
}

/**
 * A wallet's name as part of a file name, or null for one that could name a
 * file somewhere else. The name comes from the wallet service, not from the
 * person, and is still not trusted with a path.
 */
export function walletFileName(wallet: string): string | null {
  return /^[A-Za-z0-9 _.-]{1,64}$/.test(wallet) && !wallet.startsWith('.') ? wallet : null;
}

/** How KDE Wallet turns a password into the key it is opened with: the numbers its login module uses. */
export const KWALLET_KEY = { digest: 'sha512', rounds: 50_000, bytes: 56, saltBytes: 56 } as const;

/** What the screen that asks shows. Sent to it whole each time something changes. */
export interface KeyringAsk {
  /** Null for a keyring Crumpet Browser does not know. */
  kind: KeyringKind | null;
  /**
   * True when the keyring is one Crumpet Browser cannot open and it has not
   * answered the engine: the screen then explains and offers the ways on,
   * with no field.
   */
  waiting: boolean;
  /** True when there is no keyring yet and a password is being chosen for a new one. */
  making: boolean;
  /** True while the keyring is being asked. */
  busy: boolean;
  /** What went wrong last time, in words for the person. */
  problem: string | null;
}

/** What the screen sends back. */
export type KeyringAnswer = { kind: 'password'; password: string } | { kind: 'quit' } | { kind: 'without' };

/** The longest password taken from the screen: longer is not a password anyone types with a remote. */
export const KEYRING_PASSWORD_MAX = 256;
