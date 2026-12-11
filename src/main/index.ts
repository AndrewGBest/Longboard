// Where the shell starts: reads the command line and config.json, sets up the
// profile store, ad blocking, the catalogue and updates, and hands them to
// `createBrowser` (browser.ts), which builds the window from the parts in
// browser/ (ARCHITECTURE.md section 2.1).
import { existsSync, readlinkSync, renameSync, rmSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import * as electron from 'electron';
import { app, nativeTheme, protocol, safeStorage, session } from 'electron';
import { blockingMode, DEFAULT_FILTER_LISTS, effectiveVerified, parseVerified } from '../shared/adblock';
import { resolveAddress } from '../shared/address';
import { DEFAULT_INDEX_URL } from '../shared/catalogue';
import { parseConfig, type UserConfig } from '../shared/config';
import { askForKeyring } from './keyring-ask';
import { desktopKeyring } from './keyring-unlock';
import { KEYRING_SKIP_FILE, KEYRING_WAIT_MS, answeredWithin, passwordStoreSwitch } from '../shared/keyring';
import { listLogins, parseVault } from '../shared/passwords';
import { listsInUse } from '../shared/privacy';
import { PRODUCT } from '../shared/product';
import { changeSetting, resetSettings } from '../shared/settings';
import { TEST_ONLY_SWITCHES, testSwitchesCount } from '../shared/switches';
import { FORMER, mayTakeOver } from '../shared/takeover';
import {
  attestationsAddress,
  buildRecordsFor,
  RELEASE_FEED,
  releaseSigner,
  updateMode,
  updateWords,
  WORKFLOW_ISSUER,
  type UpdateState,
} from '../shared/update';
import { verify as verifyBuildRecord } from 'sigstore';
import { FilterStore } from './adblock';
import { HARMFUL_KEPT_MS, HARMFUL_LISTS, warnsOfHarm } from '../shared/harmful';
import { createBrowser } from './browser';
import { refreshCatalogue } from './catalogue';
import { handBackFrom } from './handback';
import { ProfileStore } from './profiles';
import { readJson, writeJson } from './store';
import { saveStream, Updater } from './update';
import { browserUserAgent } from './useragent';

// Addresses of Crumpet Browser's own: the listening page (main/voice.ts) and its
// own screens (main/browser/shell.ts). They have to be declared before the
// app is ready. Each is answered in one session only, never in a website's.
protocol.registerSchemesAsPrivileged([
  { scheme: 'voice', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'longboard', privileges: { standard: true, secure: true } },
]);

/** What the engine's lock in a settings folder points at: null when there is none, "" when it cannot be read. */
function lockOf(folder: string): string | null {
  try {
    return readlinkSync(join(folder, 'SingletonLock'));
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? null : '';
  }
}
/** Whether a program with this number is running. One that may not be asked about is running. */
function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

// The command line: `--name` is a switch, `--name=value` carries a value.
const argv = process.argv.slice(1);

// Where everything is kept: a folder of the program's own name in the person's
// settings folder. It was "Longboard" there before the browser took Crumpet's
// name; that folder is taken over, once, unless a Longboard is running from
// it (shared/takeover.ts). (A run told where to keep its data, as the tests
// are, is left to it; a Flatpak has a settings folder to itself.)
if (!argv.some((a) => a.startsWith('--user-data-dir'))) {
  const kept = join(app.getPath('appData'), PRODUCT.packageName);
  if (!existsSync(kept)) {
    const before = FORMER.folders.map((name) => join(app.getPath('appData'), name)).find((p) => existsSync(p));
    try {
      if (before && mayTakeOver(lockOf(before), hostname(), running)) renameSync(before, kept);
      else if (before) console.log('[longboard] the folder of settings from before is in use; left where it is');
    } catch {
      // Left where it is: a fresh start is better than none.
    }
  }
  app.setPath('userData', kept);
}
const flag = (name: string): boolean => argv.includes(`--${name}`);
const options = {
  dev: flag('dev'),
  automation: flag('automation'),
};

// Switches that point Crumpet Browser at a made-up feed or list work only where
// shared/switches.ts says: a scripted run from source, or of a package the
// end-to-end harness started. In a person's copy, an edited launcher entry
// that adds `--automation` cannot point the updater, the profile catalogue
// or the block lists elsewhere.
const testSwitches = testSwitchesCount({
  automation: options.automation,
  packaged: app.isPackaged,
  underTest: Boolean(process.env['LONGBOARD_APP']),
});
const value = (name: string): string | undefined =>
  TEST_ONLY_SWITCHES.has(name) && !testSwitches
    ? undefined
    : argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

// castLabs builds add `components` (the Widevine component updater). Stock
// Electron lacks it, and then protected playback cannot work.
interface Components {
  whenReady(): Promise<unknown>;
  status(): unknown;
}
const components = (electron as unknown as { components?: Components }).components;

/** Reads <user data>/config.json. A missing file is normal; a broken one is reported and ignored. */
function loadConfig(): { config: UserConfig; raw: unknown } {
  const raw = readJson(join(app.getPath('userData'), 'config.json'), (why) =>
    console.error(`[longboard] config.json could not be read: ${why}`),
  );
  const { config, problems } = parseConfig(raw);
  for (const problem of problems) console.error(`[longboard] config.json: ${problem}`);
  return { config, raw };
}

/** The address to open at start: `--url=` or a bare address on the command line. Null shows Home. */
function startUrl(config: UserConfig): string | null {
  const given = value('url') ?? argv.find((a) => /^https?:\/\//i.test(a));
  return given ? resolveAddress(given, config.search) : null;
}

async function main(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  // Before the browser starts: its switches cannot be changed afterwards.
  const loaded = loadConfig();
  const config = loaded.config;
  let rawConfig = loaded.raw;
  // The language sites are asked for, when the person chose one in Settings.
  // On Linux the browser takes its language from the environment, as every
  // program does, and reads it after this point; its own --lang switch is
  // not honoured there (both measured 2026-11-18, docs/DECISIONS.md).
  if (config.language) process.env['LANGUAGE'] = config.language;
  if (config.hardwareDecode) {
    // Chromium's own switches for decoding video on the graphics chip on
    // Linux, which it does not promise to support. Off unless asked for.
    app.commandLine.appendSwitch(
      'enable-features',
      'AcceleratedVideoDecodeLinuxGL,AcceleratedVideoDecodeLinuxZeroCopyGL',
    );
  }

  // The desktop's keyring is asked for the key cookies and kept passwords
  // are encrypted with only when the person wants it, or keeps passwords
  // (shared/keyring.ts): a locked one answers with a window the remote
  // cannot reach, and pages wait for it.
  const store = passwordStoreSwitch({
    platform: process.platform,
    given: app.commandLine.hasSwitch('password-store'),
    setting: config.keyring,
    keptPasswords: listLogins(parseVault(readJson(join(app.getPath('userData'), 'passwords.json')))).length,
  });
  // Asked for on the waiting screen the last time (main/keyring-ask.ts): this start leaves the keyring alone, once.
  const skip = join(app.getPath('userData'), KEYRING_SKIP_FILE);
  const skipped = existsSync(skip);
  if (skipped) {
    rmSync(skip, { force: true });
    console.log('[longboard] keyring: left alone for this start, as asked');
  }
  if (store) app.commandLine.appendSwitch('password-store', store);
  else if (skipped && !app.commandLine.hasSwitch('password-store'))
    app.commandLine.appendSwitch('password-store', 'basic');
  // Kept from the keyring means kept from it by every road. The engine has a
  // second one, the desktop's portal for secrets, which it takes inside a
  // Flatpak whatever the switch above says; a locked keyring then asked in
  // its own window all the same, and pages waited on it (measured
  // 2026-12-04, docs/DECISIONS.md).
  if (app.commandLine.getSwitchValue('password-store') === 'basic')
    app.commandLine.appendSwitch(
      'disable-features',
      [app.commandLine.getSwitchValue('disable-features'), 'DbusSecretPortal'].filter(Boolean).join(','),
    );

  // No spell-checking: on Linux the engine would download dictionaries from
  // Google by itself (Electron's documentation, spellchecker), a background
  // request Crumpet Browser does not disclose. Typing on a TV is short: an address,
  // a search, a sign-in.
  app.on('session-created', (s) => s.setSpellCheckerEnabled(false));
  await app.whenReady();
  session.defaultSession.setSpellCheckerEnabled(false);
  // With the desktop's keyring in use, it is opened before there is a browser.
  // A locked keyring answers the engine with a window of its own, which a
  // remote cannot type into; so when it is one Crumpet Browser can open itself,
  // the password is asked for on a screen of Crumpet Browser's own first
  // (main/keyring-ask.ts). Then the engine's key is waited for, so that a
  // keyring Crumpet Browser could not open has the screen and the keys to itself
  // (shared/keyring.ts).
  if (process.platform === 'linux' && app.commandLine.getSwitchValue('password-store') === 'basic')
    console.log('[longboard] keyring: not in use (Settings, Privacy: off, and no passwords kept)');
  if (process.platform === 'linux' && !app.commandLine.hasSwitch('password-store')) {
    const keyring = await desktopKeyring();
    const screen = {
      options: { dev: options.dev, automation: options.automation, keys: config.keys, buttons: config.buttons ?? {} },
      fullscreen: flag('fullscreen') || !options.dev,
    };
    const kind = keyring?.status.kind ?? null;
    // One line at every start saying what was found, so a start that asks nothing can be told from one that could not ask.
    console.log(
      `[longboard] keyring: ${keyring ? `${keyring.status.kind}, ${keyring.status.state}` : 'none Crumpet Browser can open'}`,
    );
    if (keyring) {
      let { state } = keyring.status;
      // One with an empty password opens without anyone being asked.
      if (state === 'locked' && (await keyring.open('', true)) === 'ok') state = 'open';
      if (state === 'locked' || state === 'none') {
        console.log(`[longboard] keyring: ${state === 'none' ? 'none yet' : 'locked'}; asking on screen`);
        const opened = await askForKeyring({ keyring, ...screen });
        console.log(`[longboard] keyring: ${opened ? 'opened' : 'left to ask for itself'}`);
      }
      keyring.close();
    }
    // A keyring Crumpet Browser could not open asks in a window of its own: it has
    // the screen and the keys to itself for a while. Still unanswered, no
    // website could load (each waits for the key), so Crumpet Browser says so on
    // its own screen and offers the ways on, until the key comes.
    const key = safeStorage.isAsyncEncryptionAvailable();
    if (!(await answeredWithin(key, KEYRING_WAIT_MS))) {
      console.log(`[longboard] keyring: no answer after ${KEYRING_WAIT_MS / 1000} seconds; saying so on screen`);
      await askForKeyring({ keyring: null, kind, until: key, ...screen });
      console.log('[longboard] keyring: answered');
    }
  }
  // Said once in the terminal, so "is the graphics chip decoding?" has an answer.
  void app
    .getGPUInfo('basic')
    .then(() => {
      const status = app.getGPUFeatureStatus() as unknown as Record<string, string>;
      console.log(
        `[longboard] video decode: ${status['video_decode'] ?? 'unknown'}${config.hardwareDecode ? ' (hardwareDecode is on)' : ''}`,
      );
    })
    .catch(() => undefined);
  app.userAgentFallback = browserUserAgent(app.userAgentFallback, PRODUCT.agent, app.getVersion());

  // Only the shell makes views: a page cannot embed another browser inside itself.
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  const data = app.getPath('userData');
  const profiles = new ProfileStore({
    builtin: join(app.getAppPath(), 'profiles'),
    catalogue: join(data, 'catalogue'),
    local: join(data, 'profiles'),
    imported: join(data, 'imported'),
    exports: join(data, 'exports'),
    answers: join(data, 'imported-answers.json'),
  });
  console.log(`[longboard] profiles: ${profiles.count}`);

  // The window opens before the component is ready, never after: on a first
  // run the component is a download, and a slow one must not look like an
  // app that did not start. If it is still not ready after a while sites are
  // loaded anyway, so browsing works and the terminal says what is missing.
  const COMPONENT_WAIT_MS = 45_000;
  const componentsReady = (async (): Promise<void> => {
    let widevine: unknown = 'unavailable: not a castLabs Electron build';
    if (components) {
      try {
        const timedOut = await Promise.race([
          components.whenReady().then(() => false),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(true), COMPONENT_WAIT_MS)),
        ]);
        widevine = timedOut
          ? `not ready after ${COMPONENT_WAIT_MS / 1000} seconds; protected playback may fail`
          : components.status();
      } catch (err) {
        widevine = `component error: ${String(err)}`;
      }
    }
    console.log('[longboard] widevine component:', JSON.stringify(widevine));
  })();

  // Ad blocking (DESIGN.md section 5). The reviewed list of sites where it
  // starts off comes from the catalogue once that has been fetched, and until
  // then from the copy that ships with Crumpet Browser, so such a site never starts
  // with blocking on. The person's own changes to the list are in config.json.
  const readReviewed = (): string[] => {
    const fetched = readJson(join(data, 'catalogue', 'verified-sites.json'));
    return parseVerified(fetched ?? readJson(join(app.getAppPath(), 'profiles', 'verified-sites.json')));
  };
  let reviewed = readReviewed();
  let startsOff = effectiveVerified(reviewed, config.adBlockingStartsOff, config.adBlockingStartsOn);
  // Its own session, kept in memory: no cookies go out and none are kept.
  const fetcher = session.fromPartition('longboard-catalogue');
  const fetchBytes = async (url: string, maxBytes: number): Promise<Buffer> => {
    const response = await fetcher.fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw new Error(`${response.status} for ${new URL(url).pathname}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error(`${new URL(url).pathname} is larger than expected`);
    return bytes;
  };
  const note = (line: string): void => console.log(`[longboard] ${line}`);
  // A scripted run uses the lists it is pointed at with --filters=, and fetches none otherwise.
  const filterStore = new FilterStore({
    folder: join(data, 'filters'),
    // Read each time: the person can ask in Settings for trackers to be refused too.
    get lists() {
      return value('filters')
        ? [value('filters') as string]
        : listsInUse(DEFAULT_FILTER_LISTS, config.filterLists, config.blockTrackers === true);
    },
    fetchBytes,
    now: () => Date.now(),
    note,
  });
  /** False in a scripted run that was not pointed at lists of its own. */
  const mayFetchLists = (): boolean => !options.automation || value('filters') !== undefined;
  /** Gets the filters ready when ad blocking is in use: from disk, then from the publisher if the copy is old or `force`. */
  const readyFilters = async (force = false): Promise<boolean> => {
    if (blockingMode(config.adBlocking) === 'off') return false;
    if (!filterStore.filters) filterStore.load();
    return mayFetchLists() ? filterStore.refresh(force) : false;
  };
  if (blockingMode(config.adBlocking) !== 'off') filterStore.load();

  // The lists of harmful sites, for the warning before one is opened
  // (shared/harmful.ts). Fetched whole from their publishers, like the
  // filter lists and by the same means. A scripted run uses the list it is
  // pointed at with --harmful=, and fetches none otherwise.
  const harmfulStore = new FilterStore({
    folder: join(data, 'harmful'),
    get lists() {
      return value('harmful') ? [value('harmful') as string] : HARMFUL_LISTS.map((list) => list.url);
    },
    fetchBytes,
    now: () => Date.now(),
    note,
    label: 'harmful sites',
    keptMs: HARMFUL_KEPT_MS,
  });
  const readyHarmful = async (force = false): Promise<boolean> => {
    if (!warnsOfHarm(config)) return false;
    if (!harmfulStore.filters) harmfulStore.load();
    return !options.automation || value('harmful') !== undefined ? harmfulStore.refresh(force) : false;
  };
  if (warnsOfHarm(config)) harmfulStore.load();

  // The reviewed catalogue, fetched in the background and never in the way
  // of starting (DESIGN.md section 9). A scripted run does not fetch it
  // unless it is pointed at a catalogue of its own.
  const indexUrl = value('catalogue') ?? DEFAULT_INDEX_URL;
  const fetchCatalogue = async (force: boolean): Promise<boolean> => {
    if (options.automation && !value('catalogue')) return false;
    const changed = await refreshCatalogue(
      { folder: join(data, 'catalogue'), indexUrl, now: () => Date.now(), note, fetchBytes },
      force,
    );
    if (!changed) return false;
    profiles.load();
    reviewed = readReviewed();
    startsOff = effectiveVerified(reviewed, config.adBlockingStartsOff, config.adBlockingStartsOn);
    return true;
  };

  /** Writes config.json after a change made on the Settings screen, and puts the change into effect. */
  const saveConfig = (next: Record<string, unknown>): void => {
    rawConfig = next;
    writeJson(join(data, 'config.json'), next);
    const parsed = parseConfig(next).config;
    // The same object the rest of the shell holds, so everything sees the change.
    for (const key of Object.keys(config) as (keyof UserConfig)[]) delete config[key];
    Object.assign(config, parsed);
    startsOff = effectiveVerified(reviewed, config.adBlockingStartsOff, config.adBlockingStartsOn);
    nativeTheme.themeSource = config.theme ?? 'system';
    // Switched on in Settings: the lists are wanted now, not at the next start.
    void readyHarmful();
    void readyFilters();
  };
  // The look sites are asked for (their dark or light one), when the person chose.
  nativeTheme.themeSource = config.theme ?? 'system';

  // New versions (shared/update.ts). `--updates=` points a scripted run at a release feed of its own.
  const feed = value('updates') ?? RELEASE_FEED;
  const updater = new Updater({
    current: app.getVersion(),
    feed,
    // Packages come from GitHub's release pages; a scripted run may also use the made-up host it points at.
    hosts: value('updates') ? ['github.com', new URL(feed).host] : ['github.com'],
    folder: data,
    // An AppImage says where its file is; no other kind of package can replace itself.
    target: process.env['APPIMAGE'] || null,
    arch: process.arch,
    fetchJson: async (url) => JSON.parse((await fetchBytes(url, 2_000_000)).toString('utf8')) as unknown,
    download: async (url, to, maxBytes) => {
      const response = await fetcher.fetch(url, { credentials: 'omit', cache: 'no-store' });
      if (!response.ok || !response.body) throw new Error(`${response.status} for the package`);
      return saveStream(response.body, to, maxBytes);
    },
    prove: async (file, version) => {
      // A scripted run pointed at a release feed of its own has made-up packages, which nothing signed.
      if (options.automation && value('updates')) {
        note('update: a scripted run with its own feed: the build proof is not looked for');
        return;
      }
      const answer = JSON.parse(
        (await fetchBytes(attestationsAddress(file.sha256), 4_000_000)).toString('utf8'),
      ) as unknown;
      const records = buildRecordsFor(answer, file.name, file.sha256);
      if (!records.length) throw new Error('GitHub has no build record for this file');
      let why: unknown = null;
      for (const record of records) {
        try {
          await verifyBuildRecord(record as Parameters<typeof verifyBuildRecord>[0], {
            certificateIssuer: WORKFLOW_ISSUER,
            certificateIdentityURI: releaseSigner(version),
            tufCachePath: join(data, 'sigstore'),
          });
          return;
        } catch (err) {
          why = err;
        }
      }
      throw new Error(`its build record does not hold (${String(why).slice(0, 120)})`);
    },
    now: () => Date.now(),
    note,
  });

  const startAsk = handBackFrom(argv, options.automation);
  const browser = createBrowser({
    options,
    config,
    // Started to hand something back: its sign-in page is opened below, in place of any address.
    startUrl: startAsk ? null : startUrl(config),
    startApp: value('app') ?? null,
    // For a scripted run on a machine with no network: the phone page is served on this machine's own address.
    phoneAt: value('phone-at') === '127.0.0.1' ? '127.0.0.1' : undefined,
    // A scripted run cannot scan the code on the screen, so it brings its own key. Never outside one.
    phoneKey: options.automation ? value('phone-key') : undefined,
    // A folder that already has the speech model, so a scripted run fetches nothing.
    voiceModel: value('voice-model'),
    // Windowed while developing, so the desktop stays reachable.
    fullscreen: flag('fullscreen') || !options.dev,
    // Where files are saved: the desktop's Downloads folder, unless told otherwise.
    downloads: app.getPath('downloads'),
    downloadsFlag: value('downloads') || undefined,
    zoomOverride: value('zoom'),
    size: /^\d{3,5}x\d{3,5}$/.test(value('size') ?? '')
      ? ((value('size') as string).split('x').map(Number) as [number, number])
      : undefined,
    ready: componentsReady,
    profiles,
    harmful: { listsPage: (url) => harmfulStore.filters?.listsPage(url) === true },
    adBlock: {
      mode: () => blockingMode(config.adBlocking),
      filters: () => filterStore.filters,
      verified: () => startsOff,
      reviewed: () => reviewed,
      fetchedAt: () => filterStore.fetchedAt,
      refresh: () => readyFilters(true),
    },
    settings: {
      set: (name, value) => {
        const next = changeSetting(rawConfig, name, value);
        if (next) saveConfig(next);
        return next !== null;
      },
      reset: () => saveConfig(resetSettings(rawConfig)),
      refreshCatalogue: () => fetchCatalogue(true),
      update: () => ({
        words: updateWords(app.getVersion(), updater.state, updateMode(config.updates)),
        mode: updateMode(config.updates),
        canInstall: updater.canInstall(),
      }),
      lookForUpdate: () => lookForUpdate(true),
    },
  });
  void readyFilters(value('filters') !== undefined);
  void readyHarmful(value('harmful') !== undefined);
  if (config.catalogue !== false) void fetchCatalogue(value('catalogue') !== undefined);
  // Looked at every hour; each is fetched only when the copy on disk is old
  // (twice a day, every four days, once a day). A browser on a TV is left
  // running for weeks: looked at only at start, its lists would be as old as
  // its last start, whatever Settings says about how often they are fetched.
  setInterval(
    () => {
      void readyHarmful();
      void readyFilters();
      if (config.catalogue !== false) void fetchCatalogue(false);
    },
    60 * 60 * 1000,
  ).unref();

  const { win } = browser;
  // (Started for this alone: it closes again once the person has answered.)
  if (startAsk) void componentsReady.then(() => browser.handBack({ ...startAsk, alone: true }));
  // Started again while already running (an entry in the TV's app list was
  // chosen): the window comes forward and opens what was asked for. Asked
  // for nothing, it shows Home, as a fresh start does: Crumpet Browser's own entry
  // means Crumpet Browser, and the site left open is one press away on Home.
  app.on('second-instance', (_event, args) => {
    // Asked for in full every time: on Wayland a window does not always know it
    // is minimised (it was, after handing a sign-in back), and the launcher that
    // started this again waits until the window it asked for has come up.
    // [Tried on KDE's desktop; not on a Plasma Bigscreen, where it was reported.]
    win.restore();
    win.show();
    win.focus();
    const wantedApp = args.find((a) => a.startsWith('--app='))?.slice(6);
    const given =
      args.find((a) => a.startsWith('--url='))?.slice(6) ?? args.slice(1).find((a) => /^https?:\/\//i.test(a));
    const address = given ? resolveAddress(given, config.search) : null;
    const ask = handBackFrom(args, options.automation);
    if (ask) browser.handBack(ask);
    else if (wantedApp) browser.openApp(wantedApp);
    else if (address) browser.openAddress(address);
    else browser.showHome();
  });
  // New versions are looked for at start and once a day, unless Settings
  // says not to. The timer runs every hour and `updater.check` decides
  // whether a day has passed. A scripted run looks only when pointed at a
  // release feed of its own.
  const lookForUpdate = (force = false): Promise<UpdateState> => {
    const mode = updateMode(config.updates);
    if (mode === 'off' || (options.automation && !value('updates'))) return Promise.resolve(updater.state);
    return updater.check(mode === 'install', force);
  };
  void lookForUpdate(value('updates') !== undefined);
  setInterval(() => void lookForUpdate(), 60 * 60 * 1000).unref();

  // "Clear what sites stored when Crumpet Browser closes": done before the program goes, once.
  let cleared = false;
  app.on('before-quit', (event) => {
    if (cleared || config.clearOnExit !== true) return;
    event.preventDefault();
    cleared = true;
    void Promise.race([browser.clearSiteData(), new Promise((r) => setTimeout(r, 3000))]).finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}

void main();
