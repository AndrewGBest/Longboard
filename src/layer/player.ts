// Finds the site's player and answers questions about it. Observation only:
// nothing here controls the video element or touches the media pipeline or
// DRM (Hard rule 2). Control is sent as ordinary key presses (see
// shared/player-keys.ts).

/** The part of an element's box that lies inside the window, in square pixels. */
function shownArea(el: Element): number {
  const view = el.ownerDocument.defaultView;
  const r = el.getBoundingClientRect();
  if (!view) return r.width * r.height;
  const w = Math.min(r.right, view.innerWidth) - Math.max(r.left, 0);
  const h = Math.min(r.bottom, view.innerHeight) - Math.max(r.top, 0);
  return Math.max(0, w) * Math.max(0, h);
}

/**
 * How much of the window a page's video must cover to be its player, a stop
 * of its own. Half, from a sports service's page (2026-12-02), was too much
 * for a streaming site's channel page: its player is beside the chat, and
 * covered 35% of the window in one run and 27% in another a few minutes
 * later (measured 2026-12-10, at the size Crumpet Browser draws every page on a
 * TV). A muted video never counts. **The agent's choice (assumption).**
 */
export const PAGE_PLAYER_SHARE = 0.2;

/** How much longer than the box it shows in a page's content must be to count as a longer page. */
export const LONGER_PAGE = 1.25;

/**
 * True when `video` sits in a box of its own page that scrolls: a page that
 * scrolls inside a main box, not as a whole. (Seen on a streaming site: the
 * document is the window's height, and the channel's page scrolls in a box
 * under the top bar, the player at its top.) Measured by the content's
 * height against the box's.
 */
export function scrollsAround(video: Element, view: Window): boolean {
  for (let n = video.parentElement, i = 0; n && n !== video.ownerDocument.body && i < 40; n = n.parentElement, i++)
    if (isPageBox(n, view)) return true;
  return false;
}

/** True for a box a page scrolls in: it scrolls up and down, over content much taller than it. */
function isPageBox(el: Element, view: Window): boolean {
  if (!/^(auto|scroll)$/.test(view.getComputedStyle(el).overflowY)) return false;
  return el.clientHeight > 0 && el.scrollHeight > el.clientHeight * LONGER_PAGE;
}

/**
 * True for something laid over the page's video and no bigger or smaller
 * than it, give or take a tenth: a frame of the site's add-ons over the
 * picture, or a layer that takes clicks on it. On the picture it is the
 * picture, not something else to land on. (Seen on a streaming site: a
 * frame from elsewhere, exactly the player's size, over its picture.)
 */
export function samePlaceAsPicture(el: Element, video: Element): boolean {
  if (el === video || el instanceof HTMLMediaElement) return false;
  const a = el.getBoundingClientRect();
  const b = video.getBoundingClientRect();
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (w <= 0 || h <= 0) return false;
  const both = w * h;
  return both >= a.width * a.height * 0.9 && both >= b.width * b.height * 0.9;
}

/**
 * The big video of a page that is longer than the screen: the largest
 * unmuted one whose whole box, on screen or scrolled away, is at least
 * `minShare` of the window. Null when there is none. For a page where the
 * player is one stop among others (a row of channels below it, the site's
 * tabs above), so that the arrows can come back to the picture.
 */
export function pageVideo(doc: Document, minShare = PAGE_PLAYER_SHARE): HTMLVideoElement | null {
  const view = doc.defaultView;
  if (!view) return null;
  let best: HTMLVideoElement | null = null;
  let bestArea = 0;
  for (const v of doc.querySelectorAll('video')) {
    if (v.muted) continue;
    const r = v.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > bestArea) {
      best = v;
      bestArea = area;
    }
  }
  return best && bestArea >= minShare * view.innerWidth * view.innerHeight ? best : null;
}

/**
 * True when a move up or down went from one side of a box to the other
 * without stopping in it: `from` and `to` are where the highlight was and
 * is, `box` is the picture's. All in the same coordinates.
 */
export function passedOver(
  from: { top: number; bottom: number },
  to: { top: number; bottom: number },
  box: { top: number; bottom: number },
  dir: 'up' | 'down',
): boolean {
  const slack = 4;
  return dir === 'up'
    ? from.top >= box.bottom - slack && to.bottom <= box.top + slack
    : from.bottom <= box.top + slack && to.top >= box.bottom - slack;
}

/** The video in `scope` with the most of itself on screen, and that area in square pixels. */
function largestVideo(scope: ParentNode, skipMuted: boolean): { video: HTMLVideoElement; area: number } | null {
  let best: HTMLVideoElement | null = null;
  let bestArea = 0;
  for (const v of scope.querySelectorAll('video')) {
    // Background trailers on browse and title pages start muted; the player does not.
    if (skipMuted && v.muted) continue;
    // What of it is on screen: a video the page has scrolled half away is
    // not "being watched" over the page that is now showing beside it.
    const area = shownArea(v);
    if (area > bestArea) {
      best = v;
      bestArea = area;
    }
  }
  return best ? { video: best, area: bestArea } : null;
}

/**
 * The video the user is watching, or null on a browse page.
 *
 * `playerRoots` are the profile's selectors for the element the site's player lives
 * in. When any of them matches, only videos inside it count, which keeps a
 * full-width background trailer from being mistaken for the player. When none
 * matches (no profile, or a stale one) the generic rule applies: the largest
 * unmuted video, if it covers at least `minShare` of the viewport.
 */
export function findMainVideo(
  doc: Document,
  playerRoots: readonly string[] = [],
  minShare = 0.5,
): HTMLVideoElement | null {
  const view = doc.defaultView;
  if (!view) return null;
  const viewport = view.innerWidth * view.innerHeight;
  if (viewport <= 0) return null;

  const roots: Element[] = [];
  for (const sel of playerRoots) {
    try {
      roots.push(...doc.querySelectorAll(sel));
    } catch {
      // A bad selector must never break playback detection.
    }
  }

  let found: { video: HTMLVideoElement; area: number } | null = null;
  if (roots.length > 0) {
    for (const root of roots) {
      const hit = largestVideo(root, false);
      if (hit && (!found || hit.area > found.area)) found = hit;
    }
  } else {
    found = largestVideo(doc, true);
  }
  if (!found) return null;
  // A video the page has put in full screen is being watched, whatever its box says.
  const full = doc.fullscreenElement;
  if (full && (full === found.video || full.contains(found.video))) return found.video;
  return found.area / viewport >= minShare ? found.video : null;
}

/**
 * How much of the screen a video must fill to count as "being watched" on a
 * site with no profile: all of it, near enough. A video that only takes up
 * most of a page still has a page around it that the arrows must reach.
 */
export const GENERIC_PLAYER_SHARE = 0.85;

/** True when the main video has started: it is playing, or paused part-way through. */
export function isPlayerActive(doc: Document, playerRoots: readonly string[] = [], minShare = 0.5): boolean {
  const v = findMainVideo(doc, playerRoots, minShare);
  return !!v && (!v.paused || v.currentTime > 0) && v.readyState > 0;
}

/**
 * The element holding the player and its controls: the profile's root when it
 * contains the video, otherwise the highest ancestor that is no bigger than
 * the viewport (the page behind a full-window player is taller or absent)
 * nor than twice the picture, and never the box a page scrolls in. The
 * last two matter only on a page that is exactly the window's size and
 * scrolls in a box of its own: the first rule alone took in the whole page,
 * its search field too. (Seen on a streaming site's channel page.)
 */
export function playerScope(video: HTMLVideoElement, playerRoots: readonly string[] = []): Element {
  for (const sel of playerRoots) {
    try {
      const root = video.closest(sel);
      if (root) return root;
    } catch {
      // A selector this browser cannot parse names no root.
    }
  }
  const view = video.ownerDocument.defaultView;
  const maxW = (view?.innerWidth ?? 0) + 2;
  const maxH = (view?.innerHeight ?? 0) + 2;
  // Never the page itself: a video placed straight in the body has no
  // player around it, and its "controls" would be everything on the page.
  const page = (el: Element | null): boolean =>
    !el || el === video.ownerDocument.body || el === video.ownerDocument.documentElement;
  if (page(video.parentElement)) return video;
  const picture = video.getBoundingClientRect();
  const most = picture.width * picture.height * 2 || Infinity;
  let scope: Element = video.parentElement ?? video;
  if (view && isPageBox(scope, view)) return video;
  for (let el = scope.parentElement; !page(el) && el; el = el.parentElement) {
    const r = el.getBoundingClientRect();
    if (r.width > maxW || r.height > maxH || r.width * r.height > most) break;
    if (view && isPageBox(el, view)) break;
    scope = el;
  }
  return scope;
}

/**
 * True when the site's player is a page of its own: the address now is not
 * the address the user was browsing at when they started it. Such a player is
 * left the way any page is, by going back. (Seen on Steamboat's service: the player
 * lives at its own path and ignores Escape.) A player laid over the page it
 * was started from has the same address and is closed with the site's key.
 */
export function playerIsOwnPage(browseUrl: string | null, currentUrl: string): boolean {
  if (!browseUrl) return false;
  try {
    const a = new URL(browseUrl);
    const b = new URL(currentUrl);
    return a.origin !== b.origin || a.pathname !== b.pathname;
  } catch {
    return false;
  }
}

/**
 * The player's progress bar, not a volume control: a slider at least half as
 * wide as the screen. Many players draw the bar from plain boxes and never
 * say it is a slider (seen on an open-source player a video site embeds), so
 * inside a player a thin strip across most of the screen counts as well,
 * unless it is plainly something else.
 */
export function isSeekBar(el: Element, view: Window): boolean {
  const r = el.getBoundingClientRect();
  const slider = el.getAttribute('role') === 'slider' || (el instanceof HTMLInputElement && el.type === 'range');
  if (slider) return r.width >= view.innerWidth / 2;
  if (
    el.matches(
      'a[href], button, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"]',
    )
  )
    return false;
  return r.width >= view.innerWidth * 0.6 && r.height > 0 && r.height <= 48;
}

/**
 * True for a slider whose value follows the video: it stands where the
 * video stands, as a share of the whole. That tells a player's progress
 * knob, however small it is drawn, from its volume control. (On a film
 * service the knob is a button thirteen pixels across that says it is a slider.)
 */
export function tracksPlayback(el: Element, video: HTMLVideoElement): boolean {
  const range = el instanceof HTMLInputElement && el.type === 'range';
  if (el.getAttribute('role') !== 'slider' && !range) return false;
  if (/volume|sound|loud/i.test(`${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`))
    return false;
  const least = Number(el.getAttribute('aria-valuemin') ?? (range ? el.min : 0)) || 0;
  const most = Number(el.getAttribute('aria-valuemax') ?? (range ? el.max || 100 : NaN));
  const now = Number(el.getAttribute('aria-valuenow') ?? (range ? el.value : NaN));
  const length = video.duration;
  if (!Number.isFinite(most) || !Number.isFinite(now) || most <= least || !Number.isFinite(length) || length <= 0)
    return false;
  // Within three hundredths of the whole or two seconds, whichever is more,
  // but never more than six hundredths: a knob is moved a few times a
  // second, and on a short clip two seconds would be a fifth of it.
  const near = Math.min(Math.max(0.03, 2 / length), 0.06);
  return Math.abs((now - least) / (most - least) - video.currentTime / length) <= near;
}

/**
 * A full-picture hit area: something pressable laid over the whole player so
 * that a click anywhere on the picture plays or pauses. It is not a control
 * to land on (OK on the bare picture already plays and pauses), and a ring
 * round the whole screen says nothing.
 */
export function coversPicture(el: Element, view: Window): boolean {
  if (el instanceof HTMLMediaElement) return false;
  const r = el.getBoundingClientRect();
  return r.width >= view.innerWidth * 0.8 && r.height >= view.innerHeight * 0.7;
}

const PLAY_WORD = /^\s*(play|pause)\b/i;
const NOT_PLAY = /next|previous|speed|rate|list|episode|trailer|from|all/i;

/**
 * The control to land on when the controls are brought up from the bare
 * picture (the whole window's, or `picture`, the box of a player in a
 * longer page): the play button. By its name where the player gives one in
 * English; otherwise by where players put it, first in the lowest row of
 * buttons. Null when the lower part of the screen has no buttons.
 */
export function playControl(
  controls: readonly Element[],
  view: Window,
  picture: { top: number; bottom: number } = { top: 0, bottom: view.innerHeight },
): Element | null {
  const lowerPart = picture.top + (picture.bottom - picture.top) * 0.6;
  const low = controls.filter((el) => {
    if (el.getAttribute('role') === 'slider' || el instanceof HTMLInputElement) return false;
    const r = el.getBoundingClientRect();
    return (r.top + r.bottom) / 2 >= lowerPart;
  });
  if (low.length === 0) return null;
  const named = low.find((el) => {
    const name = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '';
    return PLAY_WORD.test(name) && !NOT_PLAY.test(name);
  });
  if (named) return named;
  const mid = (el: Element): number => (el.getBoundingClientRect().top + el.getBoundingClientRect().bottom) / 2;
  const lowest = Math.max(...low.map(mid));
  const row = low.filter((el) => lowest - mid(el) <= 24);
  return row.reduce((a, b) => (b.getBoundingClientRect().left < a.getBoundingClientRect().left ? b : a));
}

/**
 * The site's player, named by its profile, while it is shown over most of
 * the window: Null when no profile names one, or none is shown that big.
 * It may be up before its video has started (loading, or an advertisement
 * on its way), and is the player all the same.
 */
export function shownPlayerRoot(doc: Document, playerRoots: readonly string[], minShare = 0.5): Element | null {
  const view = doc.defaultView;
  if (!view || playerRoots.length === 0) return null;
  const viewport = view.innerWidth * view.innerHeight;
  if (viewport <= 0) return null;
  for (const sel of playerRoots) {
    let roots: Element[];
    try {
      roots = [...doc.querySelectorAll(sel)];
    } catch {
      continue;
    }
    for (const root of roots) {
      const r = root.getBoundingClientRect();
      const w = Math.min(r.right, view.innerWidth) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, view.innerHeight) - Math.max(r.top, 0);
      if (w <= 0 || h <= 0 || (w * h) / viewport < minShare) continue;
      const style = view.getComputedStyle(root);
      if (style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
      return root;
    }
  }
  return null;
}

/**
 * Whether a player's button is the one that fills the screen with the
 * picture ("Full screen", "Toggle fullscreen", "Enter full screen"), not one
 * that leaves it. Read from what the button is called.
 */
export function isFullScreenButton(el: Element): boolean {
  const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '')
    .trim()
    .replace(/\s+/g, ' ');
  return name.length <= 40 && /\bfull ?screen\b/i.test(name) && !/\b(exit|leave|close|quit)\b/i.test(name);
}

/** Share of the screen at or above which a thing under the pointer is the picture, or a layer over all of it, and not a panel. */
export const PANEL_MOST_SHARE = 0.6;

/**
 * A panel laid over the picture at a point (a list of audio and subtitle
 * languages, say): the biggest thing there that is still smaller than
 * `PANEL_MOST_SHARE` of the screen. Null when what is there is the picture
 * itself or a layer over all of it.
 */
export function panelAt(doc: Document, view: Window, x: number, y: number): Element | null {
  const screen = view.innerWidth * view.innerHeight;
  let panel: Element | null = null;
  for (
    let el = doc.elementFromPoint(x, y);
    el && el !== doc.body && el !== doc.documentElement;
    el = el.parentElement
  ) {
    const r = el.getBoundingClientRect();
    if (r.width * r.height >= PANEL_MOST_SHARE * screen) break;
    panel = el;
  }
  return panel;
}

/**
 * Where the pointer can rest in a player without being over a panel: the
 * first of a few points on the picture, away from the middle where panels
 * open and the edges where control bars are, that `isPanel` says no to.
 * Null when every one is covered.
 */
export function restingPoint(
  width: number,
  height: number,
  isPanel: (x: number, y: number) => boolean,
): { x: number; y: number } | null {
  const points: Array<[number, number]> = [
    [0.1, 0.45],
    [0.9, 0.45],
    [0.5, 0.3],
    [0.1, 0.3],
    [0.9, 0.3],
  ];
  for (const [fx, fy] of points) {
    const x = Math.round(width * fx);
    const y = Math.round(height * fy);
    if (!isPanel(x, y)) return { x, y };
  }
  return null;
}
