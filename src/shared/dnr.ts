// Rules an extension hands the browser to block by (Chrome's
// declarativeNetRequest). The engine Crumpet Browser is built on keeps such rules
// and never acts on them (measured 2026-11-19), so Crumpet Browser reads them
// itself and refuses what they say to block.
//
// A rule can say "block", "allow", "allowAllRequests" (allow everything a
// page asks for), "redirect" (send the request somewhere else) or
// "upgradeScheme" (ask over https instead). All of those are acted on
// (redirects since Andrew's word of 2026-12-03: an extension the person
// added may do that). A rule that rewrites a request's headers is not. The
// page the person asked for is never refused, though a rule may send it
// elsewhere.
//
// This file is pure: reading rules, and deciding about one request.

/** The kinds of request, as the rules name them. */
export type RuleResourceType =
  | 'main_frame'
  | 'sub_frame'
  | 'stylesheet'
  | 'script'
  | 'image'
  | 'font'
  | 'object'
  | 'xmlhttprequest'
  | 'ping'
  | 'csp_report'
  | 'media'
  | 'websocket'
  | 'webtransport'
  | 'webbundle'
  | 'other';

/** One request, as a rule sees it. */
export interface RuleRequest {
  url: string;
  type: RuleResourceType;
  /** Lower case: "get", "post". */
  method: string;
  /** The address of the document that asked, or null when it is not known. */
  initiator: string | null;
  /** The tab it is for, or -1. */
  tabId: number;
}

type Action = 'block' | 'allow' | 'allowAllRequests' | 'upgradeScheme' | 'redirect';
// Which wins between rules of the same priority: Chrome's order.
const RANK: Record<Action, number> = { allow: 5, allowAllRequests: 4, block: 3, upgradeScheme: 2, redirect: 1 };

/** Where a redirect rule sends a request: one of these, as the rule wrote it. */
export interface RedirectTo {
  url?: string;
  /** A file of the extension's own, as a path from its folder. */
  extensionPath?: string;
  /** With an expression for the address: the new address, with \\1 to \\9 standing for what its brackets caught. */
  regexSubstitution?: string;
  transform?: Record<string, unknown>;
}

/** A rule that was understood and is acted on. */
export interface Rule {
  priority: number;
  action: Action;
  types: ReadonlySet<string> | null;
  notTypes: ReadonlySet<string> | null;
  methods: ReadonlySet<string> | null;
  notMethods: ReadonlySet<string> | null;
  /** Domains the request must be to. When set, the rule is filed under them and they are not looked at again. */
  to: readonly string[] | null;
  notTo: readonly string[] | null;
  from: readonly string[] | null;
  notFrom: readonly string[] | null;
  party: 'firstParty' | 'thirdParty' | null;
  tabs: ReadonlySet<number> | null;
  notTabs: ReadonlySet<number> | null;
  /** For a redirect rule, where to. */
  redirect?: RedirectTo;
  /** The address pattern as written, made into an expression the first time it is needed. */
  filter: { text: string; regex: boolean; caseSensitive: boolean } | null;
  compiled?: RegExp | null;
}

/** The most rules read from one list, and the longest pattern kept: what Chrome allows, roughly. */
const MAX_RULES = 400_000;
const MAX_PATTERN = 2000;

const strings = (v: unknown, most = 100_000): string[] | null =>
  Array.isArray(v) && v.length > 0 && v.length <= most && v.every((s) => typeof s === 'string')
    ? v.map((s) => s.toLowerCase())
    : null;
const numbers = (v: unknown): Set<number> | null =>
  Array.isArray(v) && v.length > 0 && v.length <= 1000 && v.every((n) => Number.isInteger(n))
    ? new Set(v as number[])
    : null;

/**
 * Reads rules as an extension wrote them. What is not a block or allow rule,
 * or is not understood, is left out; nothing here throws.
 */
export function readRules(raw: unknown): Rule[] {
  if (!Array.isArray(raw)) return [];
  const out: Rule[] = [];
  for (const item of raw.slice(0, MAX_RULES) as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const r = item as { priority?: unknown; action?: { type?: unknown }; condition?: Record<string, unknown> };
    const action = r.action?.type;
    if (
      action !== 'block' &&
      action !== 'allow' &&
      action !== 'allowAllRequests' &&
      action !== 'upgradeScheme' &&
      action !== 'redirect'
    )
      continue;
    const redirect = action === 'redirect' ? readRedirect((r.action as { redirect?: unknown }).redirect) : undefined;
    if (action === 'redirect' && !redirect) continue;
    const c = r.condition && typeof r.condition === 'object' ? r.condition : {};
    const text =
      typeof c['regexFilter'] === 'string'
        ? c['regexFilter']
        : typeof c['urlFilter'] === 'string'
          ? c['urlFilter']
          : '';
    if (text.length > MAX_PATTERN) continue;
    const types = strings(c['resourceTypes'], 20);
    const notTypes = strings(c['excludedResourceTypes'], 20);
    const methods = strings(c['requestMethods'], 20);
    const notMethods = strings(c['excludedRequestMethods'], 20);
    // The older names for the same thing are still read by Chrome.
    const to = strings(c['requestDomains']) ?? strings(c['domains']);
    const from = strings(c['initiatorDomains']);
    const party = c['domainType'] === 'firstParty' || c['domainType'] === 'thirdParty' ? c['domainType'] : null;
    out.push({
      priority: Number.isInteger(r.priority) && (r.priority as number) > 0 ? (r.priority as number) : 1,
      action,
      types: types ? new Set(types) : null,
      notTypes: notTypes ? new Set(notTypes) : null,
      methods: methods ? new Set(methods) : null,
      notMethods: notMethods ? new Set(notMethods) : null,
      to,
      notTo: strings(c['excludedRequestDomains']) ?? strings(c['excludedDomains']),
      from,
      notFrom: strings(c['excludedInitiatorDomains']),
      party,
      tabs: numbers(c['tabIds']),
      notTabs: numbers(c['excludedTabIds']),
      ...(redirect ? { redirect } : {}),
      filter: text
        ? {
            text,
            regex: typeof c['regexFilter'] === 'string',
            caseSensitive: c['isUrlFilterCaseSensitive'] === true,
          }
        : null,
    });
  }
  return out;
}

function readRedirect(raw: unknown): RedirectTo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const short = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 4000;
  if (short(r['url'])) return { url: r['url'] };
  if (short(r['extensionPath'])) return { extensionPath: r['extensionPath'] };
  if (short(r['regexSubstitution'])) return { regexSubstitution: r['regexSubstitution'] };
  if (r['transform'] && typeof r['transform'] === 'object')
    return { transform: r['transform'] as Record<string, unknown> };
  return undefined;
}

/** An address pattern in the rules' own short form (`||host^`, `|start`, `end|`, `*`) as an expression. */
export function urlFilterToRegExp(filter: string, caseSensitive: boolean): RegExp {
  let text = filter;
  let head = '';
  let tail = '';
  if (text.startsWith('||')) {
    head = '^[a-z][a-z0-9+.-]*://(?:[^/?#]*\\.)?';
    text = text.slice(2);
  } else if (text.startsWith('|')) {
    head = '^';
    text = text.slice(1);
  }
  if (text.endsWith('|')) {
    tail = '$';
    text = text.slice(0, -1);
  }
  const body = text
    .replace(/[.+?${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\^/g, '(?:[^A-Za-z0-9_.%-]|$)');
  return new RegExp(head + body + tail, caseSensitive ? '' : 'i');
}

/** The host of an address, lower case, or '' when it has none. */
export function hostOf(url: string | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** True when `host` is `domain` or a name under it. */
const under = (host: string, domain: string): boolean =>
  host === domain ||
  (host.length > domain.length && host.endsWith(domain) && host[host.length - domain.length - 1] === '.');
const underAny = (host: string, domains: readonly string[]): boolean => domains.some((d) => under(host, d));

/**
 * The part of a host that names the site: its last two labels, or three
 * where the last two are a public ending of the "co.uk" kind. A rough
 * stand-in for the full list of public endings, good enough to tell a
 * site's own requests from another's.
 */
export function siteOf(host: string): string {
  const labels = host.split('.');
  if (labels.length <= 2) return host;
  const two =
    /^(co|com|org|net|gov|ac|edu|ne|or|go)$/.test(labels[labels.length - 2] ?? '') &&
    (labels[labels.length - 1] ?? '').length === 2;
  return labels.slice(two ? -3 : -2).join('.');
}

/** The host a short-form pattern is tied to (`||ads.example.com^` gives `ads.example.com`), or null. */
function hostOfFilter(filter: Rule['filter']): string | null {
  if (!filter || filter.regex || !filter.text.startsWith('||')) return null;
  const host = /^\|\|([a-z0-9.-]+)(?=[\^/:?|]|$)/i.exec(filter.text)?.[1]?.toLowerCase() ?? null;
  // A whole host, not the front of one ("||ads." would be a prefix of many).
  return host && !host.endsWith('.') && host.includes('.') ? host : null;
}

/**
 * A word a short-form pattern can be filed under: its longest run of letters
 * and digits that must appear whole in any address the pattern fits. Whole
 * means it has something on each side that is neither a letter, a digit nor
 * `*` (or the pattern is tied to the start or end there); `/ad*` could be
 * the front of "ads", so "ad" will not do. Null when there is none, and for
 * expressions.
 */
export function wordOfFilter(filter: Rule['filter']): string | null {
  if (!filter || filter.regex) return null;
  const text = filter.text.toLowerCase();
  let best: string | null = null;
  for (const m of text.matchAll(/[a-z0-9]+/g)) {
    const word = m[0];
    if (word.length < 3 || (best && word.length <= best.length)) continue;
    const before = text[m.index - 1];
    const after = text[m.index + word.length];
    // At the very start or end a word is whole only when the pattern is tied there, which the "|" beside it says.
    if (before === undefined || before === '*' || after === undefined || after === '*') continue;
    best = word;
  }
  return best;
}

/** What a set of rules says about one request: the winning rule's action and priority, or null. */
export interface RuleVerdict {
  action: Action;
  priority: number;
  rule: Rule;
}

/** A set of rules, filed so that one request is asked about as few of them as can be. */
export class RuleList {
  private readonly byHost = new Map<string, Rule[]>();
  /** Rules with no host to file them under, by a word their pattern needs (wordOfFilter). */
  private readonly byWord = new Map<string, Rule[]>();
  private readonly rest: Rule[] = [];
  readonly size: number;

  constructor(rules: readonly Rule[]) {
    this.size = rules.length;
    const file = (host: string, rule: Rule): void => {
      const held = this.byHost.get(host);
      if (held) held.push(rule);
      else this.byHost.set(host, [rule]);
    };
    for (const rule of rules) {
      if (rule.to) for (const host of rule.to) file(host, rule);
      else {
        const host = hostOfFilter(rule.filter);
        const word = host ? null : wordOfFilter(rule.filter);
        if (host) file(host, rule);
        else if (word) {
          const held = this.byWord.get(word);
          if (held) held.push(rule);
          else this.byWord.set(word, [rule]);
        } else this.rest.push(rule);
      }
    }
  }

  /** The winning rule for a request among those with one of `actions`; null when none applies. */
  verdict(request: RuleRequest, actions?: ReadonlySet<Action>): RuleVerdict | null {
    const host = hostOf(request.url);
    const from = hostOf(request.initiator);
    let best: RuleVerdict | null = null;
    const consider = (rules: readonly Rule[]): void => {
      for (const rule of rules) {
        if (actions && !actions.has(rule.action)) continue;
        if (
          best &&
          (rule.priority < best.priority || (rule.priority === best.priority && RANK[rule.action] <= RANK[best.action]))
        )
          continue;
        if (applies(rule, request, host, from)) best = { action: rule.action, priority: rule.priority, rule };
      }
    };
    // Rules filed under the host, and under every name above it.
    for (let name = host; name;) {
      const rules = this.byHost.get(name);
      if (rules) consider(rules);
      const dot = name.indexOf('.');
      if (dot < 0) break;
      name = name.slice(dot + 1);
    }
    if (this.byWord.size)
      for (const word of new Set(request.url.toLowerCase().split(/[^a-z0-9]+/))) {
        const rules = word.length >= 3 ? this.byWord.get(word) : undefined;
        if (rules) consider(rules);
      }
    consider(this.rest);
    return best;
  }
}

function applies(rule: Rule, request: RuleRequest, host: string, from: string): boolean {
  // Only a request over plain http can be asked for over https instead.
  if (rule.action === 'upgradeScheme' && !/^(http|ws):/i.test(request.url)) return false;
  // With no kinds named, a rule is for everything but the page itself.
  if (rule.types ? !rule.types.has(request.type) : request.type === 'main_frame' && rule.action !== 'allowAllRequests')
    return false;
  if (rule.notTypes?.has(request.type)) return false;
  if (rule.methods && !rule.methods.has(request.method)) return false;
  if (rule.notMethods?.has(request.method)) return false;
  if (rule.tabs && !rule.tabs.has(request.tabId)) return false;
  if (rule.notTabs?.has(request.tabId)) return false;
  if (rule.notTo && underAny(host, rule.notTo)) return false;
  if (rule.from && !(from && underAny(from, rule.from))) return false;
  if (rule.notFrom && from && underAny(from, rule.notFrom)) return false;
  if (rule.party && from) {
    const same = siteOf(host) === siteOf(from);
    if ((rule.party === 'firstParty') !== same) return false;
  }
  if (!rule.filter) return true;
  if (rule.compiled === undefined) {
    try {
      rule.compiled = rule.filter.regex
        ? new RegExp(rule.filter.text, rule.filter.caseSensitive ? '' : 'i')
        : urlFilterToRegExp(rule.filter.text, rule.filter.caseSensitive);
    } catch {
      // A pattern this engine cannot read applies to nothing.
      rule.compiled = null;
    }
  }
  return rule.compiled !== null && rule.compiled.test(request.url);
}

const ALLOW_ALL: ReadonlySet<Action> = new Set<Action>(['allowAllRequests']);

/** What an extension's rules say to do with a request: refuse it, send it to another address, or nothing. */
export type RuleDecision = { refuse: true } | { redirect: string } | null;

/**
 * Decides about one request for one extension. `lists` is everything it has
 * in force: the lists shipped in it that are switched on, and the rules it
 * added while running. `pageAllowance` is the priority of an "allow
 * everything this page asks for" rule that matched the page the request is
 * for, or 0. `extensionId` is for a redirect to one of its own files;
 * `mayRedirect` is false for an extension that did not ask for access to
 * sites, whose redirect rules are then not acted on (as in Chrome).
 */
export function decide(
  lists: readonly RuleList[],
  request: RuleRequest,
  pageAllowance: number,
  extensionId: string,
  mayRedirect: boolean,
): RuleDecision {
  let best: RuleVerdict | null = null;
  for (const list of lists) {
    const v = list.verdict(request);
    if (
      v &&
      (!best || v.priority > best.priority || (v.priority === best.priority && RANK[v.action] > RANK[best.action]))
    )
      best = v;
  }
  if (!best || pageAllowance >= best.priority) return null;
  if (best.action === 'block') return request.type === 'main_frame' ? null : { refuse: true };
  if (best.action === 'upgradeScheme') return { redirect: request.url.replace(/^(http|ws):/i, '$1s:') };
  if (best.action !== 'redirect' || !mayRedirect) return null;
  const to = redirectTarget(best.rule, request.url, extensionId);
  return to && to !== request.url ? { redirect: to } : null;
}

/** True when an extension's rules say to refuse this request. The page the person asked for is never refused. */
export function refusedBy(lists: readonly RuleList[], request: RuleRequest, pageAllowance: number): boolean {
  const decision = decide(lists, request, pageAllowance, '', false);
  return !!decision && 'refuse' in decision;
}

/**
 * Where a redirect rule sends an address, or null when it names nowhere
 * usable. The result is always http, https, ws, wss, or a file of the
 * extension's own: never a script or a file on this machine.
 */
export function redirectTarget(rule: Rule, url: string, extensionId: string): string | null {
  const to = rule.redirect;
  if (!to) return null;
  const usable = (address: string): string | null => {
    try {
      return /^(https?|wss?):$/.test(new URL(address).protocol) ? new URL(address).href : null;
    } catch {
      return null;
    }
  };
  if (to.url) return usable(to.url);
  if (to.extensionPath)
    return /^[a-p]{32}$/.test(extensionId) && to.extensionPath.startsWith('/') && !to.extensionPath.includes('..')
      ? `chrome-extension://${extensionId}${to.extensionPath}`
      : null;
  if (to.regexSubstitution) {
    if (!rule.filter?.regex) return null;
    try {
      const found = new RegExp(rule.filter.text, rule.filter.caseSensitive ? '' : 'i').exec(url);
      if (!found) return null;
      return usable(to.regexSubstitution.replace(/\\([0-9])/g, (_all, n: string) => found[Number(n)] ?? ''));
    } catch {
      return null;
    }
  }
  if (to.transform) {
    try {
      const next = new URL(url);
      const t = to.transform;
      const text = (key: string): string | null => (typeof t[key] === 'string' ? t[key] : null);
      const scheme = text('scheme');
      if (scheme) next.protocol = `${scheme}:`;
      const host = text('host');
      if (host) next.hostname = host;
      if (text('port') !== null) next.port = text('port') ?? '';
      if (text('path') !== null) next.pathname = text('path') ?? '';
      if (text('query') !== null) next.search = text('query') ?? '';
      if (text('fragment') !== null) next.hash = text('fragment') ?? '';
      if (text('username') !== null) next.username = text('username') ?? '';
      if (text('password') !== null) next.password = text('password') ?? '';
      const q = t['queryTransform'] as { removeParams?: unknown; addOrReplaceParams?: unknown } | undefined;
      if (q && typeof q === 'object') {
        if (Array.isArray(q.removeParams))
          for (const name of q.removeParams) if (typeof name === 'string') next.searchParams.delete(name);
        if (Array.isArray(q.addOrReplaceParams))
          for (const p of q.addOrReplaceParams as Array<Record<string, unknown>>) {
            if (!p || typeof p['key'] !== 'string' || typeof p['value'] !== 'string') continue;
            if (p['replaceOnly'] === true && !next.searchParams.has(p['key'])) continue;
            next.searchParams.set(p['key'], p['value']);
          }
      }
      return usable(next.href);
    } catch {
      return null;
    }
  }
  return null;
}

/** The priority of the strongest "allow everything this page asks for" rule that matches a page, or 0. */
export function pageAllowanceOf(lists: readonly RuleList[], page: RuleRequest): number {
  let most = 0;
  for (const list of lists) most = Math.max(most, list.verdict(page, ALLOW_ALL)?.priority ?? 0);
  return most;
}

/** The lists an extension's manifest ships: each one's id, file and whether it starts switched on. */
export function shippedLists(manifest: unknown): Array<{ id: string; path: string; enabled: boolean }> {
  const resources = (manifest as { declarative_net_request?: { rule_resources?: unknown } } | null)
    ?.declarative_net_request?.rule_resources;
  if (!Array.isArray(resources)) return [];
  const out: Array<{ id: string; path: string; enabled: boolean }> = [];
  for (const r of resources.slice(0, 200) as Array<Record<string, unknown>>) {
    if (!r || typeof r['id'] !== 'string' || typeof r['path'] !== 'string') continue;
    out.push({ id: r['id'].slice(0, 200), path: r['path'], enabled: r['enabled'] === true });
  }
  return out;
}

/**
 * What an extension has in force beyond its manifest, as its own worker
 * reports it: which shipped lists are switched on, and the rules it added.
 * Null when the report is not in that shape.
 */
export interface RuleReport {
  enabled: string[];
  dynamic: unknown[];
  session: unknown[];
}
export function readReport(raw: unknown): RuleReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const enabled = r['enabled'];
  if (!Array.isArray(enabled) || enabled.length > 200 || !enabled.every((e) => typeof e === 'string')) return null;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v.slice(0, 35_000) as unknown[]) : []);
  return { enabled: enabled, dynamic: list(r['dynamic']), session: list(r['session']) };
}
