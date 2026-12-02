// The page as the layer sees it: its player, what the highlight may reach, the overlay and the navigator.
import type { BridgeMessage, LayerOptions } from '../../shared/actions';
import { isSecretField } from '../../shared/osk';
import {
  coversPicture,
  findMainVideo,
  GENERIC_PLAYER_SHARE,
  isFullScreenButton,
  pageVideo,
  playerScope,
  shownPlayerRoot,
} from '../player';
import type { SiteRules } from '../profile/rules';
import { press } from '../spatial/controls';
import { deepContains, deepQueryAll } from '../spatial/deep';
import { coveringLayer, openDialog } from '../spatial/dialogs';
import { SpatialNavigator, type NavigatorOptions } from '../spatial/navigator';
import { HOST_TAG, Overlay } from '../ui/overlay';
import type { LayerCore } from './core';

/** What this part adds for the other parts to use. */
export interface PagePart {
  // The first six are what the layer was started with (LayerDeps in core.ts).
  doc: Document;
  options: LayerOptions;
  rules: SiteRules;
  send: (msg: BridgeMessage) => void;
  hooks: { back?: () => boolean; edge?: (dir: 'up' | 'down' | 'left' | 'right') => boolean } | undefined;
  frame: { exit: (how: 'up' | 'down' | 'left' | 'right' | 'back') => void; field: (el: Element) => void } | undefined;
  /** The page's window. */
  view: Window & typeof globalThis;
  /** The profile's selectors for what the site's player lives in. */
  playerRoots: string[];
  /** How much of the window a video must fill to count as being watched, 0 to 1. */
  playerShare: () => number;
  /** True when a player is one part of a longer page that the arrows must also reach. */
  playerInPage: () => boolean;
  /** The video being watched, or null on a page that is being browsed. */
  mainVideo: () => HTMLVideoElement | null;
  /** True for the length of one move out of a player that is part of a longer page: the whole page is in reach. */
  leavingPlayer: boolean;
  /** True while a video is being watched: the keys are the player's, and the highlight stays among its controls. */
  inPlayer: () => boolean;
  /** The picture of a player in a longer page while the highlight is on it (nothing else highlighted); null otherwise. */
  pictureStop: () => HTMLVideoElement | null;
  /** Fills the screen with the picture of a player in a longer page: by the player's own full-screen button when it has one. */
  fillWithPicture: () => void;
  /** The pop-up or covering layer in front, when it is pinned to the screen and so does not move with the page. */
  pinnedLayer: () => Element | null;
  /** What the highlight is kept inside for now: an open dialog or menu, a covering layer, the player. Null for the whole page. */
  scope: () => Element | null;
  /** What the layer draws: the ring, the keyboard, the pointer, messages. */
  overlay: Overlay;
  /** A scripted run never types a password or a one-time code (Hard rule 10). A person may. */
  keyboardBarred: (el: Element) => boolean;
  /** Things that jump elsewhere when they get the cursor (moveInPage in moving.ts finds them). */
  jumpers: WeakSet<Element>;
  /** What the navigator goes by. It keeps this object, so a change here takes effect at once. */
  navOptions: NavigatorOptions;
  /** Finds what the highlight can go to, and moves it. */
  nav: SpatialNavigator;
}

export function createPage(core: LayerCore): Omit<PagePart, 'leavingPlayer'> {
  const { doc, options, rules, send, hooks, frame } = core.deps;
  if (!doc.defaultView) throw new Error('layer needs a window');
  const view: Window & typeof globalThis = doc.defaultView;

  const playerRoots = rules.selectors.playerRoot;
  // With no profile for this page everything is worked out from the page
  // itself. Read each time: the profile can change while the page stays (setRules).
  const playerShare = (): number => (rules.generic ? GENERIC_PLAYER_SHARE : 0.5);
  // A player that is one part of a longer page (a sports network's live
  // page: its tabs above the picture, a row of channels below). It is a
  // player while the highlight is in it or nowhere; with the highlight on
  // something else of the page, the page is being browsed. Sites with no
  // profile only, and not in a frame or full screen, where the player is all
  // there is.
  const playerInPage = (): boolean =>
    rules.generic &&
    !frame &&
    !doc.fullscreenElement &&
    (doc.scrollingElement?.scrollHeight ?? 0) > view.innerHeight * 1.25;
  /** The highlight is on something inside that page's big video's own player. */
  const onPagePlayer = (): HTMLVideoElement | null => {
    const on = nav.focused;
    if (!on || !playerInPage()) return null;
    const v = pageVideo(doc);
    return v && deepContains(playerScope(v, playerRoots), on) ? v : null;
  };
  // The video being watched: the one that fills the window. In a longer
  // page it is also the big one whose controls the highlight is on, though
  // bringing a control at its bottom edge on screen has scrolled part of
  // the picture away.
  const mainVideo = (): HTMLVideoElement | null => findMainVideo(doc, playerRoots, playerShare()) ?? onPagePlayer();
  core.leavingPlayer = false;
  const inPlayer = (): boolean => {
    if (core.leavingPlayer) return false;
    const v = mainVideo();
    // An embedded frame that a video fills is a player whether or not the
    // video has started: the frame is there for nothing else.
    if (!v || !(frame || ((!v.paused || v.currentTime > 0) && v.readyState > 0))) return false;
    if (!playerInPage()) return true;
    const on = nav.focused;
    return !on || deepContains(playerScope(v, playerRoots), on);
  };
  const pictureStop = (): HTMLVideoElement | null =>
    !nav.focused && playerInPage() && inPlayer() ? pageVideo(doc) : null;
  // OK on the picture of a player in a longer page. The player's own button
  // when it has one, so the site lays its player out for the whole screen
  // as it does for a click; failing that, the player itself is asked to.
  // Either way it is the page's ordinary full screen, which Back leaves.
  const fillWithPicture = (): void => {
    const v = pageVideo(doc);
    if (!v) return;
    const holder = playerScope(v, playerRoots);
    const own = deepQueryAll(holder, 'button, [role="button"]').find(isFullScreenButton);
    if (own) press(own);
    view.setTimeout(
      () => {
        if (doc.fullscreenElement || !v.isConnected) return;
        const whole = holder === v && v.parentElement ? v.parentElement : holder;
        void whole.requestFullscreen().catch(() => undefined);
      },
      own ? 600 : 0,
    );
  };
  const pinnedLayer = (): Element | null => {
    const layer = openDialog(doc) ?? (inPlayer() ? null : coveringLayer(doc));
    for (let el: Element | null = layer; el; el = el.parentElement)
      if (view.getComputedStyle(el).position === 'fixed') return layer;
    return null;
  };
  const scope = (): Element | null => {
    // A pop-up the page opened in front of everything: only it can be reached.
    const dialog = openDialog(doc);
    // An open hover menu lies over the page; what is underneath is not
    // reachable until it is closed. A pop-up opened from the menu is in front of both.
    if (core.hoverHost?.isConnected && !(dialog && !deepContains(core.hoverHost, dialog))) return core.hoverHost;
    if (dialog) return dialog;
    // The site's player, shown over the page, before its video has started
    // (loading, an advertisement on its way): the highlight stays in it,
    // not on the title's page underneath.
    if (!inPlayer()) return shownPlayerRoot(doc, playerRoots, playerShare()) ?? coveringLayer(doc);
    const v = mainVideo();
    // While the player is open, focus stays among its own controls.
    return v ? playerScope(v, playerRoots) : null;
  };

  const overlay = new Overlay(doc);
  const keyboardBarred = (el: Element): boolean =>
    options.automation &&
    isSecretField(
      el.getAttribute('type'),
      el.getAttribute('autocomplete'),
      `${el.getAttribute('name') ?? ''} ${el.id}`,
    );
  const jumpers = new WeakSet<Element>();
  // The navigator keeps this object, so setRules can change what it goes by.
  const navOptions: NavigatorOptions = {
    extraFocusable: rules.selectors.extraFocusable,
    ignoreWithin: HOST_TAG,
    avoid: (el) => jumpers.has(el) || (coversPicture(el, view) && inPlayer()),
    onFocusChange: (el) => {
      overlay.track(el);
      // The highlight passing over a text field does not bring the keyboard
      // up: OK on the field does (DESIGN.md 3.2).
      if (core.typedInto !== el) core.typedInto = null;
    },
    scope,
    skip: [...rules.selectors.rowPrev, ...rules.selectors.rowNext],
    exclude: rules.selectors.exclude,
    groups: rules.groups,
    initial: rules.initial ?? undefined,
    closeFirst: rules.selectors.dismiss,
    looksClickable: rules.generic,
    cursorHiddenClass: 'longboard-no-pointer',
    readingScroll: rules.generic,
    growPicturesOnly: rules.generic,
  };
  const nav = new SpatialNavigator(doc, navOptions);
  // Into full screen the ring leaves the picture. Back out, the page is
  // where it was put before (at the top, as measured with a made-up page):
  // the picture is brought back on screen, with the ring round it.
  let filled: HTMLVideoElement | null = null;
  doc.addEventListener('fullscreenchange', () => {
    if (doc.fullscreenElement) {
      const v = pageVideo(doc);
      filled = v && deepContains(doc.fullscreenElement, v) ? v : null;
    } else if (filled && !nav.focused) {
      const v = filled;
      filled = null;
      for (const wait of [50, 400])
        view.setTimeout(() => {
          if (nav.focused || !v.isConnected || !playerInPage()) return;
          v.scrollIntoView({ block: 'center', behavior: 'instant' });
          overlay.track(pictureStop());
        }, wait);
    }
    if (!nav.focused) overlay.track(pictureStop());
  });
  return {
    doc,
    options,
    rules,
    send,
    hooks,
    frame,
    view,
    playerRoots,
    playerShare,
    playerInPage,
    mainVideo,
    inPlayer,
    pictureStop,
    fillWithPicture,
    pinnedLayer,
    scope,
    overlay,
    keyboardBarred,
    jumpers,
    navOptions,
    nav,
  };
}
