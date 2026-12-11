// A throw-away desktop keyring for the keyring scenarios: a message bus of
// its own with nothing on it but the one keyring service, in a home folder
// made for the run. Nothing here touches the real session's bus or the real
// keyring, and the app is pointed at this one through its environment.
//
// The bus is told of no services to start by itself, so nothing else from
// the machine (a portal, another keyring) joins it.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleep } from './harness.mjs';

const has = (program) => spawnSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }).status === 0;

/** The two keyrings Crumpet Browser opens by itself, and what stands for each on a test machine. */
const KINDS = {
  gnome: {
    name: 'GNOME Keyring',
    desktop: 'GNOME',
    programs: [['gnome-keyring-daemon', ['--foreground', '--components=secrets']]],
    owns: 'org.freedesktop.secrets',
  },
  kwallet: {
    name: 'KDE Wallet',
    desktop: 'KDE',
    programs: [
      ['kwalletd6', []],
      ['kwalletd5', []],
    ],
    owns: null,
  },
};

/** The keyring's name for the scenario's title, or null when this machine has no such keyring to test with. */
export function keyringOnThisMachine(kind) {
  const k = KINDS[kind];
  if (!has('dbus-daemon') || !has('dbus-send')) return null;
  return k.programs.some(([program]) => has(program)) ? k.name : null;
}

/**
 * Starts a bus and the keyring on it. Returns the environment the app is
 * started with, and ways to ask the keyring about itself, lock it, and stop
 * everything. `desktop` gives the session another desktop's name than the
 * keyring's own, as a game console's session on a KDE machine has.
 */
export async function startKeyring(kind, { desktop } = {}) {
  const k = { ...KINDS[kind], ...(desktop ? { desktop } : {}) };
  // KDE Wallet under another desktop's name: the session does not say it is KDE.
  const kde = kind === 'kwallet' && !desktop;
  // Sockets need short paths (about a hundred characters at most).
  const base = tmpdir().length < 40 ? tmpdir() : '/tmp';
  const dir = mkdtempSync(join(base, 'lbk-'));
  const home = join(dir, 'home');
  const run = join(dir, 'run');
  mkdirSync(home, { recursive: true });
  mkdirSync(run, { mode: 0o700 });
  const bus = `unix:path=${join(run, 'bus')}`;
  writeFileSync(
    join(dir, 'bus.conf'),
    `<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>${bus}</listen>
<policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy>
</busconfig>`,
  );
  // What the session says about its desktop is what picks the keyring; nothing of the real session's is passed on.
  const env = {
    HOME: home,
    XDG_RUNTIME_DIR: run,
    XDG_DATA_HOME: join(home, '.local/share'),
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    DBUS_SESSION_BUS_ADDRESS: bus,
    XDG_CURRENT_DESKTOP: k.desktop,
    XDG_SESSION_DESKTOP: k.desktop,
    DESKTOP_SESSION: k.desktop.toLowerCase(),
    KDE_FULL_SESSION: kde ? 'true' : '',
    KDE_SESSION_VERSION: '',
    GNOME_KEYRING_CONTROL: '',
    WAYLAND_DISPLAY: '',
  };
  const childEnv = { ...process.env, ...env };
  for (const key of Object.keys(childEnv)) if (childEnv[key] === '') delete childEnv[key];
  const children = [];
  const start = (program, args) => {
    const child = spawn(program, args, { env: childEnv, stdio: 'ignore' });
    children.push(child);
    return child;
  };
  start('dbus-daemon', [`--config-file=${join(dir, 'bus.conf')}`, '--nofork']);
  for (let i = 0; i < 50 && !existsSync(join(run, 'bus')); i++) await sleep(100);

  const send = (dest, path, method, ...args) =>
    spawnSync(
      'dbus-send',
      ['--session', '--print-reply', '--reply-timeout=3000', `--dest=${dest}`, path, method, ...args],
      {
        env: childEnv,
        encoding: 'utf8',
      },
    ).stdout ?? '';
  const [program, args] = k.programs.find(([p]) => has(p));
  const version = program.endsWith('5') ? '5' : '6';
  if (kde) {
    env.KDE_SESSION_VERSION = version;
    childEnv.KDE_SESSION_VERSION = version;
  }
  const owns = k.owns ?? `org.kde.kwalletd${version}`;
  // Newer KDE Wallet is two programs, and the bus here starts nothing by
  // itself: the one that holds the wallet is started first, by hand.
  const holder = kind === 'kwallet' && has('ksecretd');
  let service = null;
  let behind = null;
  const owned = (name) =>
    /boolean true/.test(
      send('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus.NameHasOwner', `string:${name}`),
    );
  const up = async () => {
    if (holder) {
      behind = start('ksecretd', []);
      for (let i = 0; i < 80 && !owned('org.kde.ksecretd'); i++) await sleep(100);
    }
    service = start(program, args);
    for (let i = 0; i < 80; i++) {
      if (owned(owns)) return true;
      await sleep(100);
    }
    return false;
  };
  const down = async () => {
    for (const child of [service, behind]) {
      if (!child) continue;
      const gone = new Promise((r) => child.once('exit', r));
      child.kill();
      await Promise.race([gone, sleep(3000)]);
    }
    service = behind = null;
  };
  const started = await up();

  const kw = (method, ...a) =>
    holder
      ? send('org.kde.ksecretd', '/ksecretd', `org.kde.KWallet.${method}`, ...a)
      : send(owns, `/modules/kwalletd${version}`, `org.kde.KWallet.${method}`, ...a);
  const secrets = '/org/freedesktop/secrets';
  /** The keyring the engine would use: its path on the bus, or null when there is none yet. */
  const gnomeDefault = () => {
    const path = /object path "([^"]+)"/.exec(
      send(owns, secrets, 'org.freedesktop.Secret.Service.ReadAlias', 'string:default'),
    )?.[1];
    return path && path !== '/' ? path : null;
  };
  return {
    started,
    env,
    program: holder ? `${program} with ksecretd` : program,
    /** True when there is a keyring and it is open. */
    isOpen: () => {
      if (kind === 'kwallet') return /boolean true/.test(kw('isOpen', 'string:kdewallet'));
      const path = gnomeDefault();
      return (
        !!path &&
        /boolean false/.test(
          send(
            owns,
            path,
            'org.freedesktop.DBus.Properties.Get',
            'string:org.freedesktop.Secret.Collection',
            'string:Locked',
          ),
        )
      );
    },
    /** True when a keyring has been made. */
    exists: () => (kind === 'kwallet' ? /string "kdewallet"/.test(kw('wallets')) : !!gnomeDefault()),
    /** Locks it the way a restart of the machine does: the service goes and comes back. */
    lock: async () => {
      await down();
      return up();
    },
    stop: async () => {
      await down();
      for (const child of children) child.kill();
      await sleep(200);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
