// Opening the desktop's keyring with a password the person typed on
// Crumpet Browser's own screen (main/keyring-ask.ts), so that the keyring's own
// window, which a remote cannot type into, never has to appear.
//
// The password goes from that screen to the keyring over the session's
// message bus and nowhere else: it is not written down, not logged, and not
// kept after the call. What is known about each keyring, and what was
// measured, is in shared/keyrings.ts and docs/DECISIONS.md (2026-12-04).
import { pbkdf2, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import {
  KSECRETD,
  KWALLET_KEY,
  kwalletFolder,
  kwalletServices,
  onKde,
  walletFileName,
  type KeyringStatus,
  type UnlockResult,
} from '../shared/keyrings';
import { type BusValue } from '../shared/dbus-wire';
import { BusError, openBus, type Bus } from './dbus';

/** A keyring Crumpet Browser knows how to talk to. */
export interface DesktopKeyring {
  status: KeyringStatus;
  /** Opens the keyring, or makes it when there is none, with this password. `quick`: do not wait long to learn it was wrong. */
  open(password: string, quick?: boolean): Promise<UnlockResult>;
  /** Asks again whether it is open. */
  isOpen(): Promise<boolean>;
  close(): void;
}

/** A text answer, or '' for anything else. */
const text = (v: BusValue | undefined): string => (typeof v === 'string' ? v : '');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// A pause before that first request: sent in the same instant as the wallet was made, it once hung the old name for good (seen once in some thirty tries; never with a pause).
const KWALLET_SETTLE_MS = 700;
/** The name Crumpet Browser gives when it asks the wallet for something in its own right. */
const APP_ID = 'Crumpet Browser';

// KDE Wallet opens without an answer: it is asked whether it is open until
// it is, or this long has passed, which is then a wrong password. Opening
// took 15 ms when measured.
const KWALLET_OPEN_WAIT_MS = 1500;
// For the try with an empty password that is made before anyone is asked.
const KWALLET_QUICK_WAIT_MS = 400;

async function kwallet(bus: Bus, env: NodeJS.ProcessEnv): Promise<DesktopKeyring | null> {
  for (const service of kwalletServices(env)) {
    const front = (member: string): Promise<BusValue[]> => bus.call({ ...service, iface: 'org.kde.KWallet', member });
    let wallet: string;
    try {
      if ((await front('isEnabled'))[0] !== true) return null;
      wallet = text((await front('networkWallet'))[0]);
    } catch {
      continue;
    }
    // Asking the old name has started the program that holds the wallet, where there is one (shared/keyrings.ts).
    const holder = await bus.call({ ...KSECRETD, iface: 'org.kde.KWallet', member: 'isEnabled' }).then(
      () => KSECRETD,
      () => service,
    );
    const call = (member: string, signature?: string, body?: BusValue[], noReply = false): Promise<BusValue[]> =>
      bus.call({ ...holder, iface: 'org.kde.KWallet', member, signature, body, noReply });
    const file = walletFileName(wallet);
    const folder = kwalletFolder(env);
    const isOpen = async (): Promise<boolean> => (await call('isOpen', 's', [wallet]))[0] === true;
    const exists = ((await call('wallets'))[0] as string[]).includes(wallet);
    const saltPath = file && folder ? `${folder}/${file}.salt` : null;
    const salt = (): Buffer | null => {
      try {
        const bytes = saltPath ? readFileSync(saltPath) : null;
        return bytes && bytes.length === KWALLET_KEY.saltBytes ? bytes : null;
      } catch {
        return null;
      }
    };
    const state = (await isOpen())
      ? 'open'
      : !exists
        ? saltPath
          ? 'none'
          : 'unsupported'
        : salt()
          ? 'locked'
          : 'unsupported';
    // Newer KDE Wallet (6.24, measured): once a wallet has just been made, the
    // old name refuses the first request for it and takes the second. The
    // engine's request would be that first one, so Crumpet Browser makes it, and
    // gives back what it is handed if it is handed anything.
    const firstAsk = async (): Promise<void> => {
      if (holder === service) return;
      const ask = { ...service, iface: 'org.kde.KWallet' };
      try {
        await sleep(KWALLET_SETTLE_MS);
        const handle = (
          await bus.call({ ...ask, member: 'open', signature: 'sxs', body: [wallet, 0n, APP_ID] }, 3000)
        )[0];
        if (typeof handle === 'number' && handle >= 0)
          await bus.call({ ...ask, member: 'close', signature: 'ibs', body: [handle, false, APP_ID] }, 3000);
      } catch {
        // Nothing depends on it: the engine asks for itself next.
      }
    };
    return {
      status: { kind: 'kwallet', state },
      isOpen,
      close: () => bus.close(),
      open: async (password, quick) => {
        let with_ = salt();
        let made = false;
        if (!with_ && !exists && saltPath && folder) {
          // A new wallet: its salt is made first, as the login module makes it, and never over one that is there.
          try {
            mkdirSync(folder, { recursive: true, mode: 0o700 });
            writeFileSync(saltPath, randomBytes(KWALLET_KEY.saltBytes), { mode: 0o600, flag: 'wx' });
          } catch {
            return 'failed';
          }
          with_ = salt();
          made = true;
        }
        if (!with_) return 'failed';
        const key = await new Promise<Buffer | null>((done) =>
          pbkdf2(password, with_, KWALLET_KEY.rounds, KWALLET_KEY.bytes, KWALLET_KEY.digest, (err, k) =>
            done(err ? null : k),
          ),
        );
        if (!key) return 'failed';
        try {
          await call('pamOpen', 'sayi', [wallet, new Uint8Array(key), 0], true);
          key.fill(0);
          for (
            const until = Date.now() + (quick ? KWALLET_QUICK_WAIT_MS : KWALLET_OPEN_WAIT_MS);
            Date.now() < until;
            await sleep(120)
          )
            if (await isOpen()) {
              if (made) await firstAsk();
              return 'ok';
            }
          return 'wrong';
        } catch {
          return 'failed';
        }
      },
    };
  }
  return null;
}

const SECRETS = { destination: 'org.freedesktop.secrets', path: '/org/freedesktop/secrets' };
const GNOME_OWN = 'org.gnome.keyring.InternalUnsupportedGuiltRiddenInterface';

async function gnome(bus: Bus): Promise<DesktopKeyring | null> {
  const service = (member: string, signature?: string, body?: BusValue[]): Promise<BusValue[]> =>
    bus.call({ ...SECRETS, iface: 'org.freedesktop.Secret.Service', member, signature, body });
  const property = async (path: string, iface: string, name: string): Promise<BusValue> =>
    (
      (
        await bus.call({
          ...SECRETS,
          path,
          iface: 'org.freedesktop.DBus.Properties',
          member: 'Get',
          signature: 'ss',
          body: [iface, name],
        })
      )[0] as { value: BusValue }
    ).value;
  let ours: boolean;
  let where: string;
  try {
    const about = text(
      (await bus.call({ ...SECRETS, iface: 'org.freedesktop.DBus.Introspectable', member: 'Introspect' }))[0],
    );
    ours = about.includes(GNOME_OWN);
    where = text((await service('ReadAlias', 's', ['default']))[0]) || '/';
    // No keyring is marked as the one to use, but the one made at sign-in is there: that is the one.
    if (where === '/') {
      const all = (await property(SECRETS.path, 'org.freedesktop.Secret.Service', 'Collections')) as string[];
      where = all.find((p) => p.endsWith('/collection/login')) ?? '/';
    }
  } catch {
    return null;
  }
  const isOpen = async (): Promise<boolean> =>
    where !== '/' && (await property(where, 'org.freedesktop.Secret.Collection', 'Locked')) === false;
  const open = await isOpen().catch(() => false);
  // Another program answering as the secret service: not GNOME's to open (desktopKeyring looks at whose it is).
  if (!ours) return null;
  return {
    status: { kind: 'gnome', state: open ? 'open' : where === '/' ? 'none' : 'locked' },
    isOpen,
    close: () => bus.close(),
    open: async (password) => {
      try {
        // "plain": the password crosses the session's own bus, a socket only this user can open, as it is.
        const session = (await service('OpenSession', 'sv', ['plain', { sig: 's', value: '' }]))[1] as string;
        const secret: BusValue[] = [
          session,
          new Uint8Array(0),
          new Uint8Array(Buffer.from(password, 'utf8')),
          'text/plain',
        ];
        if (where === '/') {
          const made = (
            await bus.call({
              ...SECRETS,
              iface: GNOME_OWN,
              member: 'CreateWithMasterPassword',
              signature: 'a{sv}(oayays)',
              body: [[['org.freedesktop.Secret.Collection.Label', { sig: 's', value: 'login' }]], secret],
            })
          )[0] as string;
          await service('SetAlias', 'so', ['default', made]);
          where = made;
        } else
          await bus.call({
            ...SECRETS,
            iface: GNOME_OWN,
            member: 'UnlockWithMasterPassword',
            signature: 'o(oayays)',
            body: [where, secret],
          });
        return (await isOpen()) ? 'ok' : 'wrong';
      } catch (err) {
        return err instanceof BusError && err.name === 'org.gnome.keyring.Error.Denied' ? 'wrong' : 'failed';
      }
    },
  };
}

/** Who holds a name on the bus just now, without starting anything; '' when nobody does. */
const ownerOf = (bus: Bus, name: string): Promise<string> =>
  bus
    .call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      iface: 'org.freedesktop.DBus',
      member: 'GetNameOwner',
      signature: 's',
      body: [name],
    })
    .then(
      (answer) => text(answer[0]),
      () => '',
    );

/** True when the program answering as the desktop's secret service is KDE Wallet, already running. */
async function secretsAreKwallet(bus: Bus, env: NodeJS.ProcessEnv): Promise<boolean> {
  const secrets = await ownerOf(bus, SECRETS.destination);
  if (!secrets) return false;
  for (const name of [KSECRETD.destination, ...kwalletServices(env).map((s) => s.destination)])
    if ((await ownerOf(bus, name)) === secrets) return true;
  return false;
}

/**
 * The keyring the engine is about to ask, when it is one Crumpet Browser can talk
 * to. Null when there is no bus, no keyring, or one Crumpet Browser does not know:
 * then nothing changes and the keyring speaks for itself.
 *
 * On a KDE desktop that is KDE Wallet. Anywhere else it is whatever answers
 * as the secret service: GNOME Keyring, or KDE Wallet again on a session
 * that runs it under another desktop's name (a game console's session on a
 * KDE machine, measured 2026-12-04).
 */
export async function desktopKeyring(env: NodeJS.ProcessEnv = process.env): Promise<DesktopKeyring | null> {
  let bus: Bus;
  try {
    bus = await openBus(env);
  } catch {
    return null;
  }
  try {
    const found = onKde(env)
      ? await kwallet(bus, env)
      : ((await gnome(bus)) ?? ((await secretsAreKwallet(bus, env)) ? await kwallet(bus, env) : null));
    if (!found) bus.close();
    return found;
  } catch {
    bus.close();
    return null;
  }
}
