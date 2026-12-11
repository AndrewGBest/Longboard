// Browser extensions from the Chrome Web Store. Pure, so the rules are
// unit-tested; main/extensions.ts does the downloading and loading.
//
// An extension is someone else's program, run with the person's say-so: it
// is downloaded only when they ask for it by name, and it is described to
// them, with what it will be able to do, before it is switched on.

/** An extension's name in the store: 32 letters from a to p. */
const ID = /^[a-p]{32}$/;
export function isExtensionId(text: unknown): text is string {
  return typeof text === 'string' && ID.test(text);
}

/** The extension a Chrome Web Store page is about, from its address; null for any other page. */
export function storeExtensionId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || (u.hostname !== 'chromewebstore.google.com' && u.hostname !== 'chrome.google.com'))
      return null;
    const parts = u.pathname.split('/').filter(Boolean);
    const at = parts.indexOf('detail');
    if (at < 0) return null;
    const id = parts.slice(at + 1).find((p) => ID.test(p));
    return id ?? null;
  } catch {
    return null;
  }
}

/** The extension a page of an extension's own belongs to; null for any other address. */
export function extensionOfPage(url: string): string | null {
  const m = /^chrome-extension:\/\/([a-p]{32})\//.exec(url);
  return m ? m[1]! : null;
}

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
/** A page inside the extension's own folder, as its manifest names it; null when it names none or points outside. */
const ownPage = (value: unknown): string | null => {
  const page = text(value, 300).replace(/^\/+/, '');
  return page && !page.includes('..') && !/^[a-z][a-z0-9+.-]*:/i.test(page) ? page : null;
};

const ALL_SITES = /^(<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*|file:\/\/\/\*)$/;

/** What an extension's manifest says about it, in the form Crumpet Browser shows. */
export interface ExtensionFacts {
  /** The page it shows from a browser's toolbar, and its settings page, inside its own folder. */
  popup: string | null;
  options: string | null;
  /** What it will be able to do, in plain words, most serious first. */
  can: string[];
  /** What it is made to do and will not manage in this browser, in plain words. Usually empty. */
  cannot: string[];
}

/** Reads a manifest. Never throws; an unreadable one can do nothing and has no pages. */
export function extensionFacts(manifest: unknown): ExtensionFacts {
  const m = manifest && typeof manifest === 'object' ? (manifest as Record<string, unknown>) : {};
  const action = (m['action'] ?? m['browser_action']) as Record<string, unknown> | undefined;
  const optionsUi = m['options_ui'] as Record<string, unknown> | undefined;
  const permissions = [...list(m['permissions']), ...list(m['optional_permissions'])];
  const hosts = [
    ...list(m['host_permissions']),
    ...list(m['optional_host_permissions']),
    ...permissions.filter((p) => p.includes('://') || p === '<all_urls>'),
  ];
  const scripts = Array.isArray(m['content_scripts'])
    ? m['content_scripts'].flatMap((c) => list((c as Record<string, unknown> | null)?.['matches']))
    : [];
  const everywhere = [...hosts, ...scripts].some((h) => ALL_SITES.test(h));
  const sites = [
    ...new Set(
      [...hosts, ...scripts]
        .filter((h) => !ALL_SITES.test(h))
        .map((h) =>
          h
            .replace(/^[^:]+:\/\//, '')
            .replace(/\/.*$/, '')
            .replace(/^\*\./, ''),
        ),
    ),
  ].filter(Boolean);
  const can: string[] = [];
  if (everywhere) can.push('Read and change every page you open');
  else if (sites.length)
    can.push(
      `Read and change pages on ${sites.slice(0, 4).join(', ')}${sites.length > 4 ? ` and ${sites.length - 4} more` : ''}`,
    );
  const has = (...names: string[]): boolean => names.some((n) => permissions.includes(n));
  if (has('webRequest', 'declarativeNetRequest', 'declarativeNetRequestWithHostAccess'))
    can.push('See or block what pages ask the network for');
  if (has('cookies')) can.push('Read and change what sites have stored about you');
  if (has('history', 'tabs', 'webNavigation', 'activeTab')) can.push('See which pages you open');
  if (has('downloads')) can.push('Download files');
  if (has('clipboardRead')) can.push('Read what you copy');
  if (has('nativeMessaging')) can.push('Talk to programs on this machine');
  if (!can.length) can.push('Nothing on the pages you open');
  const cannot: string[] = [];
  // Measured 2026-11-19 on castLabs Electron 45.2.1: the engine keeps such rules and never acts on them.
  // Since 2026-12-03 Crumpet Browser acts on those that block or allow (shared/dnr.ts); the rest stay unacted on.
  if (has('declarativeNetRequest', 'declarativeNetRequestWithHostAccess') || m['declarative_net_request'])
    cannot.push(
      'It works by handing the browser a list of rules. Rules that block a request or send it elsewhere are acted on here; rules that change what a request says are not',
    );
  return {
    popup: ownPage(action?.['default_popup']),
    options: ownPage(optionsUi?.['page'] ?? m['options_page']),
    can,
    cannot,
  };
}

/** An extension's name as its manifest gives it. A name that is a placeholder for a translation ("__MSG_name__") is given as empty. */
export function extensionName(manifest: unknown): string {
  const m = manifest && typeof manifest === 'object' ? (manifest as Record<string, unknown>) : {};
  const name = text(m['name'], 80);
  return /^__MSG_.+__$/.test(name) ? text(m['short_name'], 80).replace(/^__MSG_.+__$/, '') : name;
}

// What an extension may use of the interfaces the extension library gives
// every extension. The library hands every one of them the cookie and tab
// interfaces whatever its manifest says (seen in electron-chrome-extensions
// 4.10: no permission is asked for), so these are Crumpet Browser's own rules,
// as Chrome's are: what the person was told at install is what it gets.

/** The permissions and site access a manifest asks for, optional ones included (the install prompt names those too). */
function asked(manifest: unknown): { permissions: Set<string>; hosts: boolean } {
  const m = manifest && typeof manifest === 'object' ? (manifest as Record<string, unknown>) : {};
  const permissions = [...list(m['permissions']), ...list(m['optional_permissions'])];
  const hosts =
    list(m['host_permissions']).length > 0 ||
    list(m['optional_host_permissions']).length > 0 ||
    permissions.some((p) => p.includes('://') || p === '<all_urls>');
  return { permissions: new Set(permissions), hosts };
}

/**
 * The permission one of the library's interfaces needs, or null for one
 * any extension may use. Cookies need "cookies"; frame-by-frame navigation
 * needs "webNavigation". The tab interfaces are for every extension, but
 * what they say about pages is not (seesPages).
 */
export function permissionFor(name: string): string | null {
  if (name.startsWith('cookies.')) return 'cookies';
  if (name.startsWith('webNavigation.')) return 'webNavigation';
  // The library asks for neither; Chrome asks for both.
  if (name.startsWith('contextMenus.')) return 'contextMenus';
  if (name.startsWith('notifications.')) return 'notifications';
  return null;
}

/** True when an extension's manifest asks for `permission`. */
export function mayUse(manifest: unknown, permission: string): boolean {
  return asked(manifest).permissions.has(permission);
}

/** True when an extension asked for access to sites: only such a one may have its redirect rules acted on. */
export function reachesSites(manifest: unknown): boolean {
  return asked(manifest).hosts;
}

/** True when an extension may be told which pages are open: it asked for "tabs" or for access to sites. */
export function seesPages(manifest: unknown): boolean {
  const a = asked(manifest);
  return a.permissions.has('tabs') || a.hosts;
}

/** Interfaces that only an extension's own pages and worker may call, never a script it puts into a website. */
export function ownPagesOnly(name: string): boolean {
  return /^(cookies|tabs|windows|webNavigation)\./.test(name);
}

/**
 * What the tab and window interfaces say, with every page's address, title
 * and icon taken out. `except` is the id of one tab left as it is: the tab
 * an extension that asked for "activeTab" had its button pressed for.
 */
export function withoutPages(value: unknown, except?: number): unknown {
  if (Array.isArray(value)) return value.map((v) => withoutPages(v, except));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  if (Array.isArray(out['tabs'])) out['tabs'] = out['tabs'].map((v) => withoutPages(v, except));
  if (except !== undefined && out['id'] === except && 'active' in out) return out;
  for (const key of ['url', 'pendingUrl', 'title', 'favIconUrl']) delete out[key];
  return out;
}

/** True when version `b` is later than version `a` (dotted numbers, as extensions use). */
export function isNewer(a: string, b: string): boolean {
  const x = a.split('.').map((n) => Number(n) || 0);
  const y = b.split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (y[i] ?? 0) - (x[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

/**
 * The newer versions the store's update service says exist, from its
 * answer (JSON after a ")]}'" line). Only well-formed ids and versions are
 * kept; anything else in the answer is ignored. Never throws.
 */
export function updatesFromAnswer(text: string): { id: string; version: string }[] {
  const body = text.startsWith(")]}'") ? text.slice(text.indexOf('\n') + 1) : text;
  try {
    const apps = (JSON.parse(body) as { response?: { app?: unknown } })?.response?.app;
    if (!Array.isArray(apps)) return [];
    const out: { id: string; version: string }[] = [];
    for (const a of apps as Record<string, unknown>[]) {
      const check = a?.['updatecheck'] as Record<string, unknown> | undefined;
      const version = (check?.['manifest'] as Record<string, unknown> | undefined)?.['version'];
      if (check?.['status'] !== 'ok' || !isExtensionId(a['appid']) || typeof version !== 'string') continue;
      if (/^[0-9]{1,9}(\.[0-9]{1,9}){0,3}$/.test(version)) out.push({ id: a['appid'], version });
    }
    return out;
  } catch {
    return [];
  }
}

/** What a new version of an extension would be able to do that the one installed cannot, in the install prompt's words. */
export function widerAbilities(installed: unknown, update: unknown): string[] {
  const before = new Set(extensionFacts(installed).can);
  return extensionFacts(update).can.filter((c) => !before.has(c) && c !== 'Nothing on the pages you open');
}
