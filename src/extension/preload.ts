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

const extensionPage = typeof location !== 'undefined' && location.protocol === 'chrome-extension:';
if ((process as unknown as { type?: string }).type === 'service-worker' || extensionPage) {
  try {
    (contextBridge as unknown as { executeInMainWorld: (script: { func: () => void }) => void }).executeInMainWorld({
      func: fill,
    });
  } catch {
    // an engine without this call: extensions that use `browser` stay as they were
  }
}
