// Browser extensions from the Chrome Web Store (shared/extensions.ts).
//
// Two open-source libraries do the work Electron leaves out: one downloads
// and unpacks an extension from the store's own download address, the other
// supplies the extension interfaces (tabs, toolbar buttons and the rest).
// Both are MIT licensed (docs/DECISIONS.md). What they put into pages of an
// extension's own is for that extension; nothing of theirs is exposed to
// websites (Hard rule 13).
//
// Extensions run in the session everything shares. A private tab, and an app
// that keeps its own sign-ins, have none.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import AdmZip from 'adm-zip';
import { ElectronChromeExtensions } from 'electron-chrome-extensions';
import { loadAllExtensions, uninstallExtension } from 'electron-chrome-web-store';
import {
  extensionFacts,
  extensionName,
  isExtensionId,
  isNewer,
  mayUse,
  ownPagesOnly,
  permissionFor,
  reachesSites,
  seesPages,
  updatesFromAnswer,
  widerAbilities,
  withoutPages,
  type ExtensionFacts,
} from '../shared/extensions';
import {
  decide,
  pageAllowanceOf,
  readReport,
  readRules,
  RuleList,
  shippedLists,
  type RuleRequest,
  type RuleResourceType,
} from '../shared/dnr';
import { type RequestKind } from './adblock';
import { openCrx } from './crx';
import { entryPath } from './unpack';

/** A manifest value as text; anything that is not text counts as missing. */
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** An extension as Settings lists it. */
export interface InstalledExtension extends ExtensionFacts {
  id: string;
  name: string;
  version: string;
}
/** An extension that has been downloaded and unpacked but not switched on: what the person is asked about. */
export interface DownloadedExtension extends InstalledExtension {
  path: string;
}

/** An extension's toolbar button, as the menu lists it. */
export interface ExtensionButton {
  id: string;
  name: string;
  /** What the extension calls its button; often its own name again. */
  title: string;
  badge: string;
}
/** What the library keeps about one toolbar button; `tabs` holds what an extension set for one tab only. */
interface ActionDetails {
  title?: unknown;
  text?: unknown;
  popup?: unknown;
  tabs?: Record<number, { title?: unknown; text?: unknown; popup?: unknown } | undefined>;
}

/** What the extensions need from the shell. */
export interface ExtensionHooks {
  /** An extension asks for a page to be opened. */
  open: (url: string) => Electron.WebContents;
  /** Whether an address may be opened at all (the lock, the harmful-site lists, the kinds of address). */
  allowed: (url: string) => boolean;
  window: () => Electron.BaseWindow;
  note: (line: string) => void;
  /** A line shown to the person over whatever is in front. */
  say: (text: string) => void;
}

/** The kinds of request as the shell reports them, in the words extensions' rules use. */
const RULE_TYPE: Record<RequestKind, RuleResourceType> = {
  mainFrame: 'main_frame',
  subFrame: 'sub_frame',
  stylesheet: 'stylesheet',
  script: 'script',
  image: 'image',
  font: 'font',
  object: 'object',
  xhr: 'xmlhttprequest',
  ping: 'ping',
  cspReport: 'csp_report',
  media: 'media',
  webSocket: 'websocket',
  other: 'other',
};
/** The rules one extension has in force (shared/dnr.ts). */
interface RuleBook {
  /** The lists it ships, by id; null until a list's file has been read. */
  shipped: Map<string, { path: string; list: RuleList | null }>;
  enabled: Set<string>;
  dynamic: RuleList;
  session: RuleList;
  /** Those of the above that are in force, worked out when something changes. */
  inForce: RuleList[];
  /** Whether its redirect rules are acted on: only when it asked for access to sites. */
  mayRedirect: boolean;
}
const NO_RULES = new RuleList([]);

/** How long after the installed extensions are loaded Crumpet Browser still counts as starting. */
const STARTING_MS = 20_000;
/** The most an extension may weigh as it comes from the store. */
const MAX_EXTENSION_BYTES = 120_000_000;

/** The extensions of one session: loading, downloading, switching on, removing and updating. */
export class Extensions {
  private readonly api: ElectronChromeExtensions;

  constructor(
    private readonly session: Electron.Session,
    private readonly folder: string,
    private readonly hooks: ExtensionHooks,
  ) {
    this.api = new ElectronChromeExtensions({
      session,
      createTab: (details) => Promise.resolve([hooks.open(details.url ?? 'about:blank'), hooks.window()]),
      selectTab: () => undefined,
      removeTab: () => undefined,
    });
    this.guard();
    session.extensions.on('extension-loaded', (_event, extension) => this.openBook(extension));
    session.extensions.on('extension-unloaded', (_event, extension) => {
      this.books.delete(extension.id);
    });
    // After the library's own preload: gives `browser` what it gave `chrome` (src/extension/preload.ts).
    const fill = join(__dirname, 'extension-preload.js');
    session.registerPreloadScript({ id: 'longboard-extension-worker', type: 'service-worker', filePath: fill });
    session.registerPreloadScript({ id: 'longboard-extension-page', type: 'frame', filePath: fill });
  }

  /**
   * Puts Crumpet Browser's own rules on the interfaces the library gives every
   * extension (shared/extensions.ts): cookies only for an extension that
   * asked for them; which pages are open only for one that asked to see
   * them; addresses only where the person could open them; and none of it
   * from a script an extension puts into a website, nor from a page
   * claiming to be an extension it is not. The library keeps its handlers
   * in a table this reaches into: if a new version of the library keeps
   * them elsewhere, this says so and turns every extension interface it
   * cannot guard off, rather than leave them open.
   */
  private guard(): void {
    type Handler = { callback: (event: ExtEvent, ...args: unknown[]) => unknown; permission?: string };
    type ExtEvent = {
      type: string;
      sender?: { getURL?: () => string; scope?: string };
      extension?: { id: string; manifest: unknown };
    };
    const ctx = (this.api as unknown as { ctx?: { router?: Record<string, unknown> } }).ctx;
    const router = ctx?.router;
    const handlers = router?.['handlers'];
    const sendEvent = router?.['sendEvent'];
    const listeners = router?.['listeners'];
    if (!(handlers instanceof Map) || typeof sendEvent !== 'function' || !(listeners instanceof Map)) {
      this.hooks.note('extensions: the interfaces could not be guarded, so extensions are not loaded');
      this.unguarded = true;
      return;
    }
    const own = (event: ExtEvent): boolean => {
      const id = event.extension?.id;
      if (!id || !isExtensionId(id)) return false;
      const where = event.type === 'frame' ? (event.sender?.getURL?.() ?? '') : (event.sender?.scope ?? '');
      return where.startsWith(`chrome-extension://${id}/`);
    };
    const allowedUrl = (event: ExtEvent, url: unknown): boolean =>
      typeof url !== 'string' ||
      url === '' ||
      url.startsWith(`chrome-extension://${event.extension?.id ?? '-'}/`) ||
      this.hooks.allowed(url);
    for (const [name, handler] of handlers as Map<string, Handler>) {
      const needs = permissionFor(name);
      if (!needs && !ownPagesOnly(name)) continue;
      const original = handler.callback;
      handler.callback = async (event: ExtEvent, ...args: unknown[]) => {
        if (ownPagesOnly(name) && !own(event)) throw new Error(`${name} is only for an extension's own pages`);
        if (needs && !mayUse(event.extension?.manifest, needs))
          throw new Error(`${name} needs the "${needs}" permission`);
        // An address an extension sends a tab to is checked as one the person typed would be.
        // The engine tells every extension it has "just been installed" each time Crumpet Browser starts,
        // and many answer by opening their welcome page: every start, in front of what the person
        // asked for (seen 2026-12-03 with three of twelve). A page an extension opens by itself
        // while Crumpet Browser is starting is refused; one the person has just added may open its own.
        if (
          (name === 'tabs.create' || name === 'windows.create') &&
          Date.now() < this.startingUntil &&
          !this.justAdded.has(event.extension?.id ?? '')
        )
          throw new Error('no page is opened for an extension while the browser is starting');
        if (name === 'tabs.update' || name === 'tabs.create' || name === 'windows.create') {
          const props = args.find((a) => a && typeof a === 'object') as { url?: unknown } | undefined;
          const urls = Array.isArray(props?.url) ? props.url : [props?.url];
          if (!urls.every((u) => allowedUrl(event, u))) throw new Error('that address may not be opened');
        }
        const result = await original(event, ...args);
        return seesPages(event.extension?.manifest)
          ? result
          : withoutPages(result, this.pressedFor.get(event.extension?.id ?? ''));
      };
    }
    // A notice an extension puts up. The library hands it to the desktop's notices, which a TV box
    // mostly does not have; so its title and words are also said in Crumpet Browser's own notice.
    const notices = (handlers as Map<string, Handler>).get('notifications.create');
    if (notices) {
      const original = notices.callback;
      notices.callback = (event: ExtEvent, ...args: unknown[]) => {
        const opts = args.find((a) => a && typeof a === 'object') as { title?: unknown; message?: unknown } | undefined;
        const words = [opts?.title, opts?.message]
          .filter((w): w is string => typeof w === 'string' && w.trim() !== '')
          .map((w) => w.replace(/\s+/g, ' ').trim())
          .join(': ')
          .slice(0, 200);
        const from = extensionName(event.extension?.manifest);
        if (words && own(event)) this.hooks.say(from ? `${from}: ${words}` : words);
        return original(event, ...args);
      };
    }
    // An extension's worker says which blocking rules it has in force (extension/preload.ts). Only
    // an extension that asked to block by rules, speaking from its own worker or page, is heard.
    (handlers as Map<string, Handler & { extensionContext: boolean; allowRemote: boolean }>).set('longboard.rules', {
      extensionContext: true,
      allowRemote: false,
      callback: (event: ExtEvent, json: unknown) => {
        const id = event.extension?.id;
        if (!id || !own(event) || typeof json !== 'string' || !this.books.has(id)) return;
        let report;
        try {
          report = readReport(JSON.parse(json));
        } catch {
          return;
        }
        if (report) this.takeReport(id, report, true);
      },
    });
    // Events tell every listening extension about pages and cookies: each is told only what it may know.
    const send = (sendEvent as (target: string | undefined, name: string, ...args: unknown[]) => void).bind(router);
    (router as Record<string, unknown>)['sendEvent'] = (
      target: string | undefined,
      name: string,
      ...args: unknown[]
    ) => {
      if (!ownPagesOnly(name)) return send(target, name, ...args);
      const ids = target
        ? [target]
        : [
            ...new Set(
              ((listeners as Map<string, { extensionId: string }[]>).get(name) ?? []).map((l) => l.extensionId),
            ),
          ];
      for (const id of ids) {
        const manifest: unknown = this.session.extensions.getExtension(id)?.manifest;
        const needs = permissionFor(name);
        if (needs && !mayUse(manifest, needs)) continue;
        const pressed = this.pressedFor.get(id);
        send(id, name, ...(seesPages(manifest) ? args : args.map((a) => withoutPages(a, pressed))));
      }
    };
  }
  /**
   * For an extension that asked for "activeTab": the tab its button was last
   * pressed for. It is told that one tab's address and title, as the
   * permission means, until the tab goes to another page.
   */
  private readonly pressedFor = new Map<string, number>();
  // Blocking by rules (shared/dnr.ts). The engine keeps an extension's rules and never acts on
  // them, so they are kept here too and the shell's one request handler asks `refuses`.
  private readonly books = new Map<string, RuleBook>();
  /** For each tab, each extension's "allow everything this page asks for", as its priority. */
  private readonly allowances = new WeakMap<Electron.WebContents, Map<string, number>>();
  private rulesFile(): string {
    return join(dirname(this.folder), 'extension-rules.json');
  }
  /** What each extension last reported, as written down: its rules are in force at the next start before its worker is. */
  private kept: Record<string, { enabled: string[]; dynamic: unknown[] }> | null = null;
  private keptRules(): Record<string, { enabled: string[]; dynamic: unknown[] }> {
    if (this.kept) return this.kept;
    this.kept = {};
    try {
      const raw = JSON.parse(readFileSync(this.rulesFile(), 'utf8')) as Record<string, unknown>;
      for (const [id, value] of Object.entries(raw)) {
        const report = isExtensionId(id) ? readReport(value) : null;
        if (report) this.kept[id] = { enabled: report.enabled, dynamic: report.dynamic };
      }
    } catch {
      // nothing was written down yet
    }
    return this.kept;
  }
  private saveTimer: NodeJS.Timeout | undefined;
  private saveRules(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        writeFileSync(this.rulesFile(), JSON.stringify(this.keptRules()));
      } catch {
        // not written this time
      }
    }, 2000);
    this.saveTimer.unref();
  }

  /** Starts keeping the rules of an extension that asked to block by rules; forgets one that did not. */
  private openBook(extension: Electron.Extension): void {
    const manifest: unknown = extension.manifest;
    if (!mayUse(manifest, 'declarativeNetRequest') && !mayUse(manifest, 'declarativeNetRequestWithHostAccess')) {
      this.books.delete(extension.id);
      return;
    }
    const lists = shippedLists(manifest);
    const book: RuleBook = {
      shipped: new Map(lists.map((l) => [l.id, { path: l.path, list: null }])),
      enabled: new Set(lists.filter((l) => l.enabled).map((l) => l.id)),
      dynamic: NO_RULES,
      session: NO_RULES,
      inForce: [],
      mayRedirect: reachesSites(manifest),
    };
    this.books.set(extension.id, book);
    const kept = this.keptRules()[extension.id];
    if (kept) this.takeReport(extension.id, { ...kept, session: [] }, false);
    else this.readLists(extension.id);
  }

  /** What an extension has in force changed: by its own report, or as written down from the last run. */
  private takeReport(
    id: string,
    report: { enabled: string[]; dynamic: unknown[]; session: unknown[] },
    fromWorker: boolean,
  ): void {
    const book = this.books.get(id);
    if (!book) return;
    book.enabled = new Set(report.enabled.filter((name) => book.shipped.has(name)));
    book.dynamic = new RuleList(readRules(report.dynamic));
    if (fromWorker) book.session = new RuleList(readRules(report.session));
    this.readLists(id);
    if (fromWorker) {
      this.keptRules()[id] = { enabled: [...book.enabled], dynamic: report.dynamic };
      this.saveRules();
    }
  }

  /** Reads the files of the switched-on lists that have not been read yet, then works out what is in force. */
  private readLists(id: string): void {
    const book = this.books.get(id);
    const extension = this.session.extensions.getExtension(id);
    if (!book || !extension) return;
    const settle = (): void => {
      book.inForce = [
        ...[...book.shipped].filter(([name, s]) => book.enabled.has(name) && s.list).map(([, s]) => s.list!),
        book.dynamic,
        book.session,
      ].filter((l) => l.size > 0);
    };
    settle();
    for (const [name, shipped] of book.shipped) {
      if (!book.enabled.has(name) || shipped.list) continue;
      const file = entryPath(extension.path, shipped.path.replace(/^\/+/, ''));
      if (!file) continue;
      void readFile(file, 'utf8').then(
        (text) => {
          try {
            shipped.list = new RuleList(readRules(JSON.parse(text)));
          } catch {
            shipped.list = NO_RULES;
          }
          if (this.books.get(id) === book) settle();
        },
        () => undefined,
      );
    }
  }

  /**
   * What the installed extensions' rules say to do with a request: true to
   * refuse it, an address to send it to instead, or false for neither. The
   * page the person asked for is never refused, and is sent elsewhere only
   * to an address the person could open themselves. A request a rule has
   * already sent elsewhere is not sent on again (`id` tells them apart).
   */
  refuses(
    url: string,
    kind: RequestKind,
    tab: Electron.WebContents,
    method: string,
    from: string | null,
    id: number,
  ): boolean | { redirect: string } {
    if (this.books.size === 0 || tab.session !== this.session) return false;
    const request: RuleRequest = {
      url,
      type: RULE_TYPE[kind] ?? 'other',
      method: method.toLowerCase(),
      initiator: from || null,
      tabId: tab.id,
    };
    if (kind === 'mainFrame') {
      const allowed = new Map<string, number>();
      for (const [extension, book] of this.books) {
        const priority = book.inForce.length ? pageAllowanceOf(book.inForce, request) : 0;
        if (priority) allowed.set(extension, priority);
      }
      this.allowances.set(tab, allowed);
    }
    const allowed = this.allowances.get(tab);
    let redirect: string | null = null;
    for (const [extension, book] of this.books) {
      if (!book.inForce.length) continue;
      const decision = decide(book.inForce, request, allowed?.get(extension) ?? 0, extension, book.mayRedirect);
      if (!decision) continue;
      // Refusing wins over sending elsewhere, whichever extension says it.
      if ('refuse' in decision) return true;
      if (kind === 'mainFrame' && !this.hooks.allowed(decision.redirect)) continue;
      redirect ??= decision.redirect;
    }
    if (!redirect || this.redirected.has(id)) return false;
    this.redirected.add(id);
    if (this.redirected.size > 2000) this.redirected.delete(this.redirected.values().next().value ?? id);
    return { redirect };
  }
  /** Requests a rule has sent elsewhere once already, by the engine's number for them. */
  private readonly redirected = new Set<number>();
  /** How many rules each extension has in force, for the tests and for saying so. */
  rulesInForce(id: string): number {
    return (this.books.get(id)?.inForce ?? []).reduce((n, l) => n + l.size, 0);
  }

  /** Until when Crumpet Browser counts as starting, for the pages extensions open by themselves (guard). */
  private startingUntil = 0;
  /** Extensions the person added in this run: these may open their welcome page. */
  private readonly justAdded = new Set<string>();
  /** Set when the library's interfaces could not be guarded: then no extension is loaded. */
  private unguarded = false;

  private describe(extension: { id: string; name: string; version: string; manifest: unknown }): InstalledExtension {
    return {
      id: extension.id,
      name: extensionName(extension.manifest) || extension.name,
      version: extension.version,
      ...extensionFacts(extension.manifest),
    };
  }

  /** Loads the extensions installed in earlier runs. Never throws. */
  async load(): Promise<void> {
    try {
      if (this.unguarded) return;
      this.startingUntil = Date.now() + STARTING_MS;
      if (existsSync(this.folder)) await loadAllExtensions(this.session, this.folder);
      // Counted again from when they are all loaded: their workers start after that.
      this.startingUntil = Date.now() + STARTING_MS;
    } catch (err) {
      this.hooks.note(`extensions: could not be loaded (${String(err).slice(0, 160)})`);
    }
  }

  /** What is installed, in name order. */
  list(): InstalledExtension[] {
    return this.session.extensions
      .getAllExtensions()
      .map((e) => this.describe(e))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  ids(): string[] {
    return this.session.extensions.getAllExtensions().map((e) => e.id);
  }

  /** Tells the extension interfaces about a page view, and which one is in front. */
  addTab(wc: Electron.WebContents): void {
    if (wc.session !== this.session) return;
    this.api.addTab(wc, this.hooks.window());
    const id = wc.id;
    // What a press allowed an extension to know of this tab ends when the tab shows another page.
    wc.on('did-start-navigation', (_e, _url, isInPlace, isMainFrame) => {
      if (!isMainFrame || isInPlace) return;
      for (const [extension, tab] of this.pressedFor) if (tab === id) this.pressedFor.delete(extension);
    });
  }
  selectTab(wc: Electron.WebContents): void {
    if (wc.session === this.session && !wc.isDestroyed()) this.api.selectTab(wc);
  }

  /**
   * The library's own table of toolbar buttons, and where it keeps the tabs.
   * Both are reached into, as the handlers are in guard(); when a new version
   * of the library keeps them elsewhere this is null and no button is offered.
   */
  private toolbar(): {
    actionMap: Map<string, ActionDetails>;
    getPopupUrl: (id: string, tabId: number) => string | undefined;
    sendClicked: (id: string, tabId: number) => void;
  } | null {
    const lib = this.api as unknown as {
      api?: { browserAction?: { actionMap?: unknown; getPopupUrl?: unknown } };
      ctx?: { store?: { tabDetailsCache?: unknown }; router?: { sendEvent?: unknown } };
    };
    const action = lib.api?.browserAction;
    const cache = lib.ctx?.store?.tabDetailsCache;
    const router = lib.ctx?.router;
    if (
      !action ||
      !(action.actionMap instanceof Map) ||
      typeof action.getPopupUrl !== 'function' ||
      !(cache instanceof Map) ||
      typeof router?.sendEvent !== 'function'
    )
      return null;
    const getPopupUrl = action.getPopupUrl as (id: string, tabId: number) => string | undefined;
    return {
      actionMap: action.actionMap as Map<string, ActionDetails>,
      getPopupUrl: (id, tabId) => getPopupUrl.call(action, id, tabId),
      // Through the router as guard() left it, so the extension is told only what it may know of the tab.
      sendClicked: (id, tabId) =>
        (router.sendEvent as (target: string, name: string, ...args: unknown[]) => void).call(
          router,
          id,
          'browserAction.onClicked',
          (cache as Map<number, unknown>).get(tabId),
        ),
    };
  }

  /**
   * The toolbar buttons of the installed extensions, for the tab in front:
   * what a desk browser shows beside its address bar. Crumpet Browser lists them
   * in its menu. `badge` is the few characters an extension puts on its
   * button (a count, "on").
   */
  buttons(tab: Electron.WebContents | null): ExtensionButton[] {
    const toolbar = this.toolbar();
    if (!toolbar || this.unguarded) return [];
    const tabId = tab && !tab.isDestroyed() && tab.session === this.session ? tab.id : -1;
    const out: ExtensionButton[] = [];
    for (const e of this.list()) {
      const action = toolbar.actionMap.get(e.id);
      if (!action) continue;
      const here = action.tabs?.[tabId];
      const say = (v: unknown, most: number): string =>
        typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '';
      out.push({
        id: e.id,
        name: e.name,
        title: say(here?.title ?? action.title, 80),
        badge: say(here?.text ?? action.text, 6),
      });
    }
    return out;
  }

  /**
   * The person chose an extension's toolbar button with `tab` in front.
   * Gives the address of the extension's panel to show; or, for a button
   * with no panel, tells the extension it was pressed and gives null.
   */
  pressButton(id: string, tab: Electron.WebContents): string | null {
    const toolbar = this.toolbar();
    if (!toolbar || this.unguarded || !isExtensionId(id) || !toolbar.actionMap.has(id)) return null;
    if (tab.isDestroyed() || tab.session !== this.session) return null;
    if (mayUse(this.session.extensions.getExtension(id)?.manifest, 'activeTab')) this.pressedFor.set(id, tab.id);
    const url = toolbar.getPopupUrl(id, tab.id);
    if (url?.startsWith(`chrome-extension://${id}/`)) return url;
    toolbar.sendClicked(id, tab.id);
    return null;
  }

  /** Where the library keeps the entries extensions add to the right-click menu; null if a new version keeps them elsewhere. */
  private menuEntries(): {
    menus: Map<string, Map<string | number, Record<string, unknown>>>;
    clicked: (extension: string, entry: string | number, tab: Electron.WebContents, params: object) => void;
  } | null {
    const api = (this.api as unknown as { api?: { contextMenus?: { menus?: unknown; onClicked?: unknown } } }).api
      ?.contextMenus;
    if (!api || !(api.menus instanceof Map) || typeof api.onClicked !== 'function') return null;
    const onClicked = api.onClicked as (e: string, m: string | number, t: Electron.WebContents, p: object) => void;
    return {
      menus: api.menus as Map<string, Map<string | number, Record<string, unknown>>>,
      clicked: (extension, entry, tab, params) => onClicked.call(api, extension, entry, tab, params),
    };
  }

  /**
   * What extensions add to a page's right-click menu, for the page as a
   * whole: Crumpet Browser has no such menu, so they are rows of its own menu's
   * page about the site. Entries for a link, a picture or chosen text are
   * left out: nothing here says which link or which words.
   */
  pageEntries(tab: Electron.WebContents | null): Array<{ key: string; extension: string; title: string }> {
    const entries = this.menuEntries();
    if (!entries || this.unguarded || !tab || tab.isDestroyed() || tab.session !== this.session) return [];
    const out: Array<{ key: string; extension: string; title: string }> = [];
    for (const e of this.list()) {
      for (const [entryId, props] of entries.menus.get(e.id) ?? []) {
        const contexts = Array.isArray(props['contexts']) ? (props['contexts'] as unknown[]) : ['page'];
        const title = typeof props['title'] === 'string' ? props['title'].replace(/\s+/g, ' ').trim() : '';
        if (!title || title.includes('%s') || (props['type'] ?? 'normal') !== 'normal') continue;
        if (props['enabled'] === false || props['visible'] === false) continue;
        if (!contexts.includes('page') && !contexts.includes('all')) continue;
        // An entry that only holds others is not something to press.
        if ([...(entries.menus.get(e.id) ?? [])].some(([, other]) => other['parentId'] === entryId)) continue;
        out.push({ key: `${e.id}/${String(entryId)}`, extension: e.name, title: title.slice(0, 80) });
        if (out.length >= 12) return out;
      }
    }
    return out;
  }
  /** The person chose one of those rows: the extension is told, as a click in a right-click menu would tell it. */
  chooseEntry(key: string, tab: Electron.WebContents): boolean {
    const entries = this.menuEntries();
    if (!entries || !this.pageEntries(tab).some((e) => e.key === key)) return false;
    const [extension = '', ...rest] = key.split('/');
    const name = rest.join('/');
    const entry = [...(entries.menus.get(extension)?.keys() ?? [])].find((k) => String(k) === name);
    if (entry === undefined) return false;
    if (mayUse(this.session.extensions.getExtension(extension)?.manifest, 'activeTab'))
      this.pressedFor.set(extension, tab.id);
    const url = tab.getURL();
    entries.clicked(extension, entry, tab, {
      pageURL: url,
      frameURL: url,
      mediaType: 'none',
      selectionText: '',
      isEditable: false,
      linkURL: '',
      srcURL: '',
    });
    return true;
  }

  /** Tells the extension interfaces a view is not a tab after all (an extension's panel is not one). */
  removeTab(wc: Electron.WebContents): void {
    if (wc.session === this.session) this.api.removeTab(wc);
  }

  /** Fetches an extension from the store and unpacks it, without switching it on. Throws when it cannot be had. */
  async download(id: string): Promise<DownloadedExtension> {
    if (!isExtensionId(id)) throw new Error('not an extension');
    const path = await this.fetchAndUnpack(id);
    const manifest = JSON.parse(readFileSync(join(path, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    let name = extensionName(manifest);
    if (!name) {
      // The name is a translation: taken from the extension's own default language.
      try {
        const words = JSON.parse(
          readFileSync(join(path, '_locales', text(manifest['default_locale']) || 'en', 'messages.json'), 'utf8'),
        ) as Record<string, { message?: unknown }>;
        const key = /^__MSG_(.+)__$/.exec(String(manifest['name']))?.[1] ?? '';
        const found = Object.entries(words).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]?.message;
        if (typeof found === 'string') name = found.replace(/\s+/g, ' ').trim().slice(0, 80);
      } catch {
        // left without a name
      }
    }
    return {
      id,
      path,
      name: name || id,
      version: text(manifest['version']).slice(0, 40),
      ...extensionFacts(manifest),
    };
  }

  /**
   * Fetches an extension from the store's own download address, checks that
   * it is signed by that extension's key (main/crx.ts), and unpacks it where
   * the library keeps extensions. Nothing is unpacked from a file that fails
   * the check. Throws, saying why, when anything is wrong.
   */
  private async fetchAndUnpack(id: string): Promise<string> {
    const url = new URL('https://clients2.google.com/service/update2/crx');
    url.searchParams.set('response', 'redirect');
    url.searchParams.set('acceptformat', 'crx3');
    url.searchParams.set('x', new URLSearchParams({ id, uc: '' }).toString());
    url.searchParams.set('prodversion', process.versions.chrome ?? '');
    const response = await this.session.fetch(url.toString(), { credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw new Error(`the store answered ${response.status}`);
    const file = Buffer.from(await response.arrayBuffer());
    if (file.length > MAX_EXTENSION_BYTES) throw new Error('the extension is too big');
    const crx = openCrx(file, id);

    const zip = new AdmZip(crx.archive);
    const entries = zip.getEntries();
    if (entries.length > 20_000 || entries.reduce((n, e) => n + e.header.size, 0) > MAX_EXTENSION_BYTES * 4)
      throw new Error('the extension is too big');
    const home = join(this.folder, id);
    const fresh = join(home, `.new-${Date.now().toString(36)}`);
    rmSync(fresh, { recursive: true, force: true });
    try {
      for (const entry of entries) {
        // A name that would land outside the extension's own folder is refused, and the whole extension with it.
        const to = entryPath(fresh, entry.entryName);
        if (!to) throw new Error('the extension has a file that points outside itself');
        if (entry.isDirectory) mkdirSync(to, { recursive: true });
        else {
          mkdirSync(dirname(to), { recursive: true });
          writeFileSync(to, entry.getData());
        }
      }
      const manifestFile = join(fresh, 'manifest.json');
      const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Record<string, unknown>;
      // The key is what gives the extension its id when it is loaded from a folder.
      manifest['key'] = crx.key;
      writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
      const version = text(manifest['version']);
      if (!/^[0-9.]{1,40}$/.test(version)) throw new Error('the extension has no version');
      const path = join(home, `${version}_0`);
      // The version in use is never written over: an update must be another version.
      if (this.session.extensions.getAllExtensions().some((e) => e.path === path))
        throw new Error('that version is the one in use');
      rmSync(path, { recursive: true, force: true });
      renameSync(fresh, path);
      return path;
    } catch (err) {
      rmSync(fresh, { recursive: true, force: true });
      throw err;
    }
  }

  /** Switches on an extension that was downloaded, after the person agreed. */
  async enable(downloaded: DownloadedExtension): Promise<void> {
    if (this.unguarded) throw new Error('extensions cannot be used with this version of the extension library');
    this.justAdded.add(downloaded.id);
    const extension = await this.session.extensions.loadExtension(downloaded.path);
    const manifest = extension.manifest as { manifest_version?: number; background?: { service_worker?: string } };
    if (manifest.manifest_version === 3 && manifest.background?.service_worker) {
      // Refused when the worker is already on its way up, which is the usual case just after loading.
      await this.session.serviceWorkers
        .startWorkerForScope(`chrome-extension://${extension.id}`)
        .catch(() => undefined);
    }
  }

  /** Throws away an extension that was downloaded and refused. */
  discard(downloaded: DownloadedExtension): void {
    // Its folder is <extensions>/<id>/<version>; an extension already in use under the same id is left alone.
    if (this.ids().includes(downloaded.id)) rmSync(downloaded.path, { recursive: true, force: true });
    else rmSync(dirname(downloaded.path), { recursive: true, force: true });
  }

  async remove(id: string): Promise<void> {
    if (!isExtensionId(id)) return;
    await uninstallExtension(id, { session: this.session, extensionsPath: this.folder });
    if (this.keptRules()[id]) {
      delete this.keptRules()[id];
      this.saveRules();
    }
  }

  /** Newer versions that would be able to do more than the version installed: not taken, and said in Settings. */
  private readonly held = new Map<string, { version: string; adds: string[] }>();
  /** An update that was not taken because it would be able to do more, for Settings to say. */
  heldUpdate(id: string): { version: string; adds: string[] } | null {
    return this.held.get(id) ?? null;
  }

  /**
   * Asks the store's update service which installed extensions have newer
   * versions, then fetches each through the same checked path as a first
   * install (signed by the extension's own key, nothing unpacked outside its
   * folder). A newer version that would be able to do more than the one
   * installed is not taken: Settings says what it would add, and the person
   * takes it by adding the extension again, which asks them as a first
   * install does. Never throws.
   */
  async update(): Promise<void> {
    if (this.unguarded) return;
    try {
      const installed = this.session.extensions.getAllExtensions().filter((e) => isExtensionId(e.id));
      if (!installed.length) return;
      const chrome = process.versions.chrome ?? '';
      const response = await this.session.fetch('https://update.googleapis.com/service/update2/json', {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          'content-type': 'application/json',
          'X-Goog-Update-Interactivity': 'bg',
          'X-Goog-Update-AppId': installed.map((e) => e.id).join(','),
          'X-Goog-Update-Updater': `chromiumcrx-${chrome}`,
        },
        body: JSON.stringify({
          request: {
            acceptformat: 'crx3',
            app: installed.map((e) => ({ appid: e.id, updatecheck: {} })),
            os: { platform: process.platform, arch: process.arch },
            prodversion: chrome,
            protocol: '3.1',
            requestid: crypto.randomUUID(),
          },
        }),
      });
      if (!response.ok) throw new Error(`the update service answered ${response.status}`);
      for (const found of updatesFromAnswer(await response.text())) {
        const old = installed.find((e) => e.id === found.id);
        if (!old || !isNewer(old.version, found.version)) continue;
        try {
          await this.replace(old, found.version);
        } catch (err) {
          this.hooks.note(`extensions: ${old.id} could not be updated (${String(err).slice(0, 160)})`);
        }
      }
    } catch (err) {
      this.hooks.note(`extensions: could not be updated (${String(err).slice(0, 160)})`);
    }
  }

  private async replace(old: Electron.Extension, announced: string): Promise<void> {
    const path = await this.fetchAndUnpack(old.id);
    const manifest = JSON.parse(readFileSync(join(path, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    const version = text(manifest['version']);
    if (!isNewer(old.version, version)) {
      rmSync(path, { recursive: true, force: true });
      return;
    }
    const adds = widerAbilities(old.manifest, manifest);
    if (adds.length) {
      rmSync(path, { recursive: true, force: true });
      this.held.set(old.id, { version: version || announced, adds });
      this.hooks.note(`extensions: ${old.id} ${version} would be able to do more; not taken`);
      return;
    }
    this.session.extensions.removeExtension(old.id);
    await this.session.extensions.loadExtension(path);
    rmSync(old.path, { recursive: true, force: true });
    this.held.delete(old.id);
    this.hooks.note(`extensions: ${old.id} updated to ${version}`);
  }
}
