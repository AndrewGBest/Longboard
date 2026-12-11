import { pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  KSECRETD,
  KWALLET_KEY,
  keyringName,
  kwalletFolder,
  kwalletServices,
  onKde,
  walletFileName,
} from '../src/shared/keyrings';

describe("the desktop's keyrings", () => {
  it('goes to KDE Wallet on a KDE desktop and to the secret service anywhere else', () => {
    expect(onKde({ XDG_CURRENT_DESKTOP: 'KDE' })).toBe(true);
    expect(onKde({ XDG_CURRENT_DESKTOP: 'ubuntu:kde' })).toBe(true);
    expect(onKde({ KDE_FULL_SESSION: 'true' })).toBe(true);
    expect(onKde({ XDG_CURRENT_DESKTOP: 'GNOME' })).toBe(false);
    expect(onKde({ XDG_CURRENT_DESKTOP: 'XFCE' })).toBe(false);
    // A name that only contains the letters is not KDE.
    expect(onKde({ XDG_CURRENT_DESKTOP: 'NotKDEAtAll' })).toBe(false);
    expect(onKde({})).toBe(false);
  });

  it('tries the wallet service the session runs first, then the other', () => {
    expect(kwalletServices({}).map((s) => s.destination)).toEqual(['org.kde.kwalletd6', 'org.kde.kwalletd5']);
    expect(kwalletServices({ KDE_SESSION_VERSION: '5' })[0]).toEqual({
      destination: 'org.kde.kwalletd5',
      path: '/modules/kwalletd5',
    });
    expect(kwalletServices({ KDE_SESSION_VERSION: '6' })[0]?.path).toBe('/modules/kwalletd6');
  });

  it('knows the program that holds the wallet in newer KDE', () => {
    expect(KSECRETD).toEqual({ destination: 'org.kde.ksecretd', path: '/ksecretd' });
  });

  it('finds where the wallet keeps its files', () => {
    expect(kwalletFolder({ XDG_DATA_HOME: '/d', HOME: '/h' })).toBe('/d/kwalletd');
    expect(kwalletFolder({ HOME: '/h' })).toBe('/h/.local/share/kwalletd');
    expect(kwalletFolder({})).toBeNull();
  });

  it('never lets a wallet name point at a file somewhere else', () => {
    expect(walletFileName('kdewallet')).toBe('kdewallet');
    expect(walletFileName('My wallet-2.old')).toBe('My wallet-2.old');
    for (const bad of ['', '../x', 'a/b', '.hidden', '..', 'a\0b', 'x'.repeat(65), 'né'])
      expect(walletFileName(bad)).toBeNull();
  });

  it("makes the wallet's key with the numbers its login module uses", () => {
    // PBKDF2 with SHA-512, 50,000 rounds, a 56-byte salt and a 56-byte key: checked against a real wallet (DECISIONS, 2026-12-04).
    expect(KWALLET_KEY).toEqual({ digest: 'sha512', rounds: 50_000, bytes: 56, saltBytes: 56 });
    const key = pbkdf2Sync('abc', Buffer.alloc(56, 1), KWALLET_KEY.rounds, KWALLET_KEY.bytes, KWALLET_KEY.digest);
    expect(key.length).toBe(56);
    expect(key.subarray(0, 4).toString('hex')).toBe(
      pbkdf2Sync('abc', Buffer.alloc(56, 1), 50000, 56, 'sha512').subarray(0, 4).toString('hex'),
    );
  });

  it('names each keyring as the person knows it', () => {
    expect(keyringName('kwallet')).toBe('KDE Wallet');
    expect(keyringName('gnome')).toBe('GNOME Keyring');
  });

  it("can be reached from inside the Flatpak: every name Crumpet Browser talks to is let through, and the wallet's folder", () => {
    // Seen on 0.3.38: none were, so the Flatpak never asked on its own screen and the wallet's own window came up.
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { build: { flatpak: { finishArgs: string[] } } };
    const args = pkg.build.flatpak.finishArgs;
    const names = [...kwalletServices({}).map((s) => s.destination), KSECRETD.destination, 'org.freedesktop.secrets'];
    for (const name of names) expect(args).toContain(`--talk-name=${name}`);
    expect(args).toContain('--filesystem=xdg-data/kwalletd:create');
  });
});
