// A preload for extensions only: their background workers and their own
// pages (chrome-extension://). Never a website.
//
// The engine gives an extension two names for the same interfaces, `chrome`
// and `browser`. The library that supplies what Electron leaves out
// (electron-chrome-extensions) adds its parts to `chrome` alone, so an
// extension that prefers `browser` (uBlock Origin Lite does) finds them
// missing and stops as it starts. This copies across what `browser` lacks,
// and first makes `chrome` an object that can be added to again.
// It exposes nothing: it runs one function in the extension's own world.
import { contextBridge } from 'electron';

function fill(): void {
  const g = globalThis as unknown as { chrome?: Record<string, unknown>; browser?: Record<string, unknown> };
  // The library hands its parts over in a way that leaves `chrome` frozen. In
  // Chrome it is an ordinary object, and extensions add to it (seen 2026-12-03:
  // one that skips parts of videos sets `chrome.contentScripts` as its worker
  // starts, and the worker stopped there). So `chrome` is put back as an
  // object that can be added to, holding the same parts.
  const frozen = g.chrome;
  if (frozen && !Object.isExtensible(frozen)) {
    try {
      const open: Record<string | symbol, unknown> = {};
      for (const key of Reflect.ownKeys(frozen)) {
        const d = Object.getOwnPropertyDescriptor(frozen, key);
        if (!d) continue;
        Object.defineProperty(
          open,
          key,
          'value' in d
            ? { value: d.value as unknown, writable: true, enumerable: d.enumerable ?? true, configurable: true }
            : { ...d, configurable: true },
        );
      }
      Object.defineProperty(globalThis, 'chrome', {
        value: open,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    } catch {
      // where it cannot be replaced it stays as the library left it
    }
  }
  const from = g.chrome;
  const to = g.browser;
  if (!from || !to || from === to) return;
  for (const name of Object.keys(from)) {
    try {
      if (to[name] !== from[name])
        Object.defineProperty(to, name, { value: from[name], enumerable: true, configurable: true });
    } catch {
      // one that cannot be set is left as the engine made it
    }
  }
}

/**
 * An extension that blocks by handing the browser rules: the engine keeps
 * the rules and never acts on them, so Crumpet Browser does (shared/dnr.ts). For
 * that it has to know them. Each call that changes the rules is followed by
 * a report of what is in force now, and a worker reports once as it starts.
 * The rules interface itself is left doing what it did.
 */
function watchRules(reportAtStart: boolean): void {
  const g = globalThis as unknown as {
    chrome?: Record<string, unknown> & { runtime?: { id?: string } };
    browser?: Record<string, unknown>;
  };
  type Rules = Record<string, (...args: unknown[]) => unknown>;
  const rules = g.chrome?.['declarativeNetRequest'] as Rules | undefined;
  const id = g.chrome?.runtime?.id;
  if (!rules || !id || !g.chrome) return;
  // Said through the call the helper library already gives extensions for its own interfaces; the
  // shell checks who is speaking (main/extensions.ts). Nothing more is handed to the extension.
  const invoke = (
    globalThis as unknown as {
      electron?: { invokeExtension?: (id: string, name: string, opts: object, json: string) => unknown };
    }
  ).electron?.invokeExtension;
  if (typeof invoke !== 'function') return;
  const tell = (from: string, json: string): void => {
    void Promise.resolve(invoke(from, 'longboard.rules', {}, json)).catch(() => undefined);
  };
  const asked = (name: string): Promise<unknown> =>
    new Promise((done) => {
      try {
        const answer = rules[name]?.call(rules, done);
        if (answer && typeof (answer as Promise<unknown>).then === 'function')
          (answer as Promise<unknown>).then(done, () => done(undefined));
      } catch {
        done(undefined);
      }
    });
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const report = (): void => {
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      void Promise.all([asked('getEnabledRulesets'), asked('getDynamicRules'), asked('getSessionRules')]).then(
        ([enabled, dynamic, session]) => {
          try {
            tell(id, JSON.stringify({ enabled: enabled ?? [], dynamic: dynamic ?? [], session: session ?? [] }));
          } catch {
            // not told this time
          }
        },
      );
    }, 150);
  };
  const open: Rules = {};
  for (const key of Reflect.ownKeys(rules)) {
    const d = Object.getOwnPropertyDescriptor(rules, key);
    if (d) Object.defineProperty(open, key, { ...d, configurable: true });
  }
  for (const name of ['updateDynamicRules', 'updateSessionRules', 'updateEnabledRulesets', 'updateStaticRules']) {
    const original = rules[name];
    if (typeof original !== 'function') continue;
    open[name] = function (...args: unknown[]): unknown {
      const answer = original.apply(rules, args);
      if (answer && typeof (answer as Promise<unknown>).then === 'function')
        (answer as Promise<unknown>).then(report, () => undefined);
      else setTimeout(report, 300);
      return answer;
    };
  }
  try {
    g.chrome['declarativeNetRequest'] = open;
    if (g.browser && g.browser !== g.chrome)
      Object.defineProperty(g.browser, 'declarativeNetRequest', { value: open, enumerable: true, configurable: true });
  } catch {
    // left as the engine made it: then only the report at the start is had
  }
  if (reportAtStart) report();
}

const extensionPage = typeof location !== 'undefined' && location.protocol === 'chrome-extension:';
if ((process as unknown as { type?: string }).type === 'service-worker' || extensionPage) {
  const inMainWorld = (
    contextBridge as unknown as {
      executeInMainWorld: (script: { func: (...args: never[]) => void; args?: unknown[] }) => void;
    }
  ).executeInMainWorld.bind(contextBridge);
  const worker = (process as unknown as { type?: string }).type === 'service-worker';
  try {
    inMainWorld({ func: fill });
  } catch {
    // an engine without this call: extensions that use `browser` stay as they were
  }
  try {
    inMainWorld({ func: watchRules, args: [worker] });
  } catch {
    // without it, only the lists an extension ships are acted on
  }
}
