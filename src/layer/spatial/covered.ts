// The covered rule: what lies wholly under something else the page has put
// in front of it (a banner pinned to an edge, a pop-up, a bar that stays put
// while the page scrolls under it) cannot take the highlight. It is the
// general answer; dialogs.ts knows the kinds of pop-up that also hold the
// highlight inside themselves.
//
// The browser is asked what is on top at five points of the part of the
// control that shows. The control is covered only when at every one of them
// the answer is another layer: something positioned, outside the control and
// not round it, and not simply another piece of the same small widget.
//
// One kind of cover does not count: a bar pinned to an edge of the screen
// over something that scrolls. Moving the highlight there scrolls it out
// from under the bar, so it can be reached and must not be jumped over. A
// pinned layer that also lies over the middle of the screen, where the
// control would be scrolled to, is a pop-up and does count.
import { composedParent, deepContains } from './deep';
import type { Rect } from './geometry';
import { isPinned, shownPart } from './visibility';

/** The same widget: what the two have in common is at most this many times the control's own size. */
const SAME_WIDGET = 4;

/** Where the browser is asked: the middle, and towards each corner. */
const POINTS = [
  [0.5, 0.5],
  [0.2, 0.2],
  [0.8, 0.2],
  [0.2, 0.8],
  [0.8, 0.8],
] as const;

/** The part of `box` that is on the screen and not cut off by what the control is in; null when none is. */
function onScreenPart(el: Element, box: Rect, view: Window): Rect | null {
  // Asked first, and cheaply: a long page has thousands of links off the screen.
  if (box.bottom <= 0 || box.right <= 0 || box.top >= view.innerHeight || box.left >= view.innerWidth) return null;
  const part = shownPart(el, box, view);
  // Without the page's scroll bars, where the browser finds nothing on top.
  // (Seen on a streaming site: a row running off the right edge showed 11
  // pixels, the last 3 of them under the scroll bar, so it was never covered.)
  const page = el.ownerDocument.documentElement;
  const left = Math.max(part.left, 0);
  const top = Math.max(part.top, 0);
  const right = Math.min(part.right, page.clientWidth || view.innerWidth);
  const bottom = Math.min(part.bottom, page.clientHeight || view.innerHeight);
  return right - left >= 2 && bottom - top >= 2 ? { left, top, right, bottom } : null;
}

/**
 * What `top`, found by the browser at a point of `el`, says is in front of
 * it: null when nothing is, else the layer, with the box of it that is
 * pinned to the screen if one is. Nothing is in front when `top` is `el`,
 * inside it or round it; when no positioned box stands between it and what
 * the two have in common (a link stretched over its card by a
 * pseudo-element is the card's own); or when what they have in common is
 * hardly bigger than `el` (a toggle under its own drawn switch).
 */
function layerInFront(el: Element, top: Element, area: number, view: Window): { pinned: Element | null } | null {
  if (deepContains(el, top) || deepContains(top, el)) return null;
  const mine = new Set<Element>();
  for (let n: Element | null = el, i = 0; n && i < 200; n = composedParent(n), i++) mine.add(n);
  let positioned = false;
  let pinned: Element | null = null;
  let shared: Element | null = null;
  for (let n: Element | null = top, i = 0; n && i < 200; n = composedParent(n), i++) {
    if (mine.has(n)) {
      shared = n;
      break;
    }
    const position = view.getComputedStyle(n).position;
    if (position === 'fixed' || position === 'sticky') pinned = n;
    if (/^(fixed|sticky|absolute|relative)$/.test(position)) positioned = true;
  }
  if (!positioned || !shared) return null;
  if (shared !== el.ownerDocument.body && shared !== el.ownerDocument.documentElement) {
    const b = shared.getBoundingClientRect();
    if (b.width * b.height <= area * SAME_WIDGET) return null;
  }
  return { pinned };
}

/**
 * True when every part of `el` that shows lies under another layer. What is
 * off the screen is not covered (nothing can be asked about it), nor is
 * what lets the pointer through, nor anything where the browser cannot say
 * what is on top. The pinned layers found covering it are added to `popups`.
 */
export function isCovered(el: Element, view: Window, popups?: Set<Element>): boolean {
  const doc = el.ownerDocument;
  if (typeof doc.elementFromPoint !== 'function') return false;
  const r = el.getBoundingClientRect();
  const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  const part = onScreenPart(el, box, view);
  if (!part) return false;
  if (view.getComputedStyle(el).pointerEvents === 'none') return false;
  const area = Math.max(1, r.width * r.height);
  const scrolls = !isPinned(el, view);
  const middle = { x: (part.left + part.right) / 2, y: view.innerHeight / 2 };
  const over = new Set<Element>();
  for (const [x, y] of POINTS) {
    const top = doc.elementFromPoint(part.left + (part.right - part.left) * x, part.top + (part.bottom - part.top) * y);
    const front = top && layerInFront(el, top, area, view);
    if (!front) return false;
    // A bar at an edge, over what scrolls: it comes out from under it,
    // unless what it comes out under is a backdrop over the whole screen.
    if (front.pinned && scrolls) {
      const there = doc.elementFromPoint(middle.x, middle.y);
      if (!there || (!deepContains(front.pinned, there) && !underBackdrop(there, view))) return false;
    }
    if (front.pinned) over.add(front.pinned);
  }
  for (const layer of over) popups?.add(layer);
  return true;
}

/**
 * `list` without what is covered. Should that leave nothing on the screen
 * at all, the page is doing something this rule does not understand (a
 * layer that takes the pointer everywhere and holds nothing to press), and
 * the list is given back whole: nothing is ever made unreachable by it.
 *
 * `popups` is filled with the pinned layers that covered something: they
 * are pop-ups, in the page's way, where a bar at an edge is not.
 */
export function uncovered(list: Element[], view: Window, popups?: Set<Element>): Element[] {
  const doc = view.document;
  if (!doc || typeof doc.elementFromPoint !== 'function') return list;
  const found = new Set<Element>();
  let open = list.filter((el) => !isCovered(el, view, found));
  if (open.length === list.length) return list;
  for (const layer of found) popups?.add(layer);
  const onScreen = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < view.innerHeight && r.left < view.innerWidth;
  };
  // Under a backdrop over the whole screen, what is off the screen and
  // scrolls with the page would only scroll in underneath it: it is covered
  // too. (Seen on a streaming site: a cookie notice at the bottom, beside a
  // dark layer over everything that holds nothing to press; Down from the
  // notice's last button went to a link below the screen, which scrolled up
  // under the dark layer, and the highlight was lost behind it.) So is what
  // shows nothing on the screen because what it is in cuts it off: brought
  // into view, it too would be under the dark layer. (Seen there too: a
  // card's second line of tags, cut off by its one-line box, and a row
  // running off the right edge.)
  if ([...found].some((layer) => isBackdrop(layer, view))) {
    const pinned = new Map<Element, boolean>();
    open = open.filter((el) => {
      if (isPinned(el, view, pinned)) return true;
      const r = el.getBoundingClientRect();
      return onScreenPart(el, { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, view) !== null;
    });
  }
  return open.some(onScreen) ? open : list;
}

/** True when `top`, found on top at a point, is in a layer fixed over the whole screen. */
function underBackdrop(top: Element, view: Window): boolean {
  for (let n: Element | null = top, i = 0; n && i < 200; n = composedParent(n), i++)
    if (isBackdrop(n, view)) return true;
  return false;
}

/** True for a layer fixed over the whole screen (a scroll bar's width short of it allowed). */
function isBackdrop(layer: Element, view: Window): boolean {
  if (view.getComputedStyle(layer).position !== 'fixed') return false;
  const r = layer.getBoundingClientRect();
  return r.left <= 2 && r.top <= 2 && r.right >= view.innerWidth * 0.97 && r.bottom >= view.innerHeight * 0.97;
}
