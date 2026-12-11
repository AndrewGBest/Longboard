// What a page is told and what is refused: ad blocking by refusing requests
// (Hard rule 5), what each view says it is (Hard rule 3; the wording lives in
// main/useragent.ts and nowhere else), the privacy signals, and setting up
// extensions.
import { app, type WebContents } from 'electron';
import { pageOfRequest } from '../../shared/adblock';
import { identityDevice } from '../../shared/profile';
import { buildYear, chipName, identityFor, systemName, tvBrowserUserAgent, tvUserAgent } from '../useragent';
import { filterSession } from '../adblock';
import { privacySignals } from '../signals';
import { PRODUCT } from '../../shared/product';
import type { Core } from './core';

/** What this part adds to the browser for the other parts to use. */
export interface PrivacyPart {
  /** Puts the privacy settings into effect again after one was changed. */
  applyPrivacy: () => void;
}

export function createPrivacy(core: Core): PrivacyPart {
  // Requests that the public filter lists name are refused, for the views
  // that show websites, when the switch for the site in front is on. That is
  // all: nothing is redirected, rewritten or put into a page (main/adblock.ts).
  // The page a view is on its way to, from the moment it sets off until it
  // has arrived: its first requests can come before the view says it is
  // there (shared/adblock.ts, pageOfRequest).
  const onItsWay = new WeakMap<WebContents, string>();
  core.eachPage((wc) => {
    wc.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) onItsWay.set(wc, details.url);
    });
    wc.on('did-redirect-navigation', (details) => {
      if (details.isMainFrame) onItsWay.set(wc, details.url);
    });
    wc.on('did-navigate', () => onItsWay.delete(wc));
    wc.on('did-fail-load', (_e, _code, _why, _url, isMainFrame) => {
      if (isMainFrame) onItsWay.delete(wc);
    });
  });
  core.eachSession((web) =>
    filterSession(web, (url, kind, wc, from) => {
      if (!wc || wc.isDestroyed() || !core.isPageView(wc)) return false;
      // What an installed extension's own rules say to block or to send elsewhere (shared/dnr.ts): the extension's doing,
      // not the switch for the site, and not counted with what Crumpet Browser's own blocking refused.
      const byRules = core.extensions.refuses(url, kind, wc, from.method, from.document ?? from.referrer, from.id);
      if (byRules) return byRules;
      const pageUrl = pageOfRequest(wc.getURL(), onItsWay.get(wc) ?? null, from);
      if (!core.blockingAt(pageUrl)) return false;
      if (!core.deps.adBlock.filters()?.refuses(url, pageUrl, kind)) return false;
      core.refused.set(wc, (core.refused.get(wc) ?? 0) + 1);
      return true;
    }),
  );
  // What a view says it is: Crumpet Browser's honest identity; for a site whose
  // profile asks for the layout for browsers on TVs, that with the plain
  // words for a television with a browser at the end; and for a site whose
  // profile asks for its TV interface, another identity in its place, which
  // names an engine Crumpet Browser is not (Cobalt, with its Starboard number)
  // and Crumpet Browser as the device (main/useragent.ts; Hard rule 3's
  // exception; DECISIONS.md, 2026-11-23).
  const honestAgent = app.userAgentFallback;
  const identity = identityFor(
    honestAgent,
    tvUserAgent(
      honestAgent,
      PRODUCT.agent,
      app.getVersion(),
      systemName(honestAgent),
      chipName(process.arch),
      buildYear(),
      process.versions.v8.replace(/-.*$/, ''),
    ),
    tvBrowserUserAgent(honestAgent),
    (url) => identityDevice(core.profileFor(url)),
  );
  core.eachPage((wc) =>
    wc.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) identity.follow(wc, details.url);
    }),
  );
  // The privacy settings that act on every website view: the two "do not
  // track" signals (main/signals.ts), and keeping the device's address on the
  // home network from sites that set up calls.
  const signalSession = (web: Electron.Session): void =>
    privacySignals(web, core.config.doNotTrack === true, identity.header);
  const guardAddress = (wc: WebContents): void => {
    if (!wc.isDestroyed())
      wc.setWebRTCIPHandlingPolicy(core.config.hideLocalAddress === true ? 'default_public_interface_only' : 'default');
  };
  core.eachSession(signalSession);
  // Every website view is a tab to the extensions, except an extension's own panel: with the panel
  // open, the tab it was opened over is still the one in front for them.
  core.eachPage((wc) => {
    const place = [...core.views].find(([, view]) => view.webContents === wc)?.[0] ?? '';
    if (!core.isPanel(place)) core.extensions.addTab(wc);
  });
  void core.extensions.load().then(() => {
    // Newer versions of installed extensions, a minute after starting and once a day. Not in a scripted run.
    const refresh = (): void => {
      if (core.config.extensionUpdates !== false && !core.options.automation) void core.extensions.update();
    };
    setTimeout(refresh, 60_000).unref();
    setInterval(refresh, 24 * 60 * 60 * 1000).unref();
  });
  core.eachPage(guardAddress);
  const applyPrivacy = (): void => {
    for (const web of core.wiredSessions) signalSession(web);
    for (const view of core.views.values()) guardAddress(view.webContents);
  };
  // Counted from the moment a new page is asked for: its first requests can
  // be on their way before the shell hears that the page has arrived.
  core.eachPage((wc) =>
    wc.on('did-start-navigation', (_e, _url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace) core.refused.set(wc, 0);
    }),
  );
  return { applyPrivacy };
}
