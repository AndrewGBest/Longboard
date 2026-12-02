// What a page puts in front of itself: a modal dialog, an unmarked layer
// over the whole screen, a notice pinned to an edge, a menu's entries. A
// dialog or a covering layer holds the highlight; a pinned notice does not.
import { composedParent, deepContains } from './deep';
import { isPinned, isVisible } from './visibility';

/** What a menu's entries are. */
export const MENU_ENTRY =
  '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"]';

/**
 * True for a control whose only job is to shut what it is in: its whole
 * name is "close" or "dismiss", alone or with one word for the thing shut
 * ("Close dialog"), that word then saying what for ("Close modal for
 * <the game>", seen on a sports service), or it shows nothing but a cross.
 * A name that goes on otherwise ("Close account", "Dismiss all
 * notifications") is something else, and Back presses what this says yes
 * to. English and the symbols only.
 */
export function isCloser(el: Element): boolean {
  const named = (attr: string): string | null => {
    const v = el.getAttribute(attr)?.trim();
    return v ? v : null;
  };
  const name = (named('aria-label') ?? named('title') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ');
  return (
    /^(close|dismiss)( (dialog|window|this|panel|popup|pop-up|modal|overlay|message|banner|notice)( for .+)?)?$/i.test(
      name,
    ) || /^[x\u00d7\u2715\u2716\u2a2f]$/i.test(name)
  );
}

/**
 * True for a control whose whole name says it starts watching: "Play",
 * "Watch live", "Resume". A pop-up about something to watch is gone into
 * there when it has one. (Andrew, 2026-11-29, of a film service: start "on
 * play or resume"; and on a sports service the pop-up's first control was
 * the choice of broadcast, above "Watch Live".) English only.
 */
export function isWatchAction(el: Element): boolean {
  const name = (el.getAttribute('aria-label')?.trim() || el.textContent || '').trim().replace(/\s+/g, ' ');
  return /^(play|play now|watch|watch now|watch live|resume|resume watching|resume playing|continue watching|start watching)$/i.test(
    name,
  );
}

/**
 * The pop-up menu `el` is in, or has opened, with the button that opened
 * it: a list that calls itself a menu and is tied to a control that says it
 * is expanded. A list that is simply part of the page is not one.
 */
export function openMenuOf(el: Element, doc: Document): { menu: Element; trigger: Element } | null {
  const expanded = (t: Element | null): t is Element => !!t && t.getAttribute('aria-expanded') === 'true';
  const shows = (m: Element): boolean => {
    const r = m.getBoundingClientRect();
    return r.width >= 4 && r.height >= 4 && doc.defaultView?.getComputedStyle(m).visibility !== 'hidden';
  };
  const triggerOf = (menu: Element): Element | null => {
    const named = menu.getAttribute('aria-labelledby');
    const byName = named ? doc.getElementById(named.split(/\s+/)[0] ?? '') : null;
    if (expanded(byName)) return byName;
    if (menu.id) {
      for (const t of doc.querySelectorAll('[aria-expanded="true"][aria-controls]'))
        if ((t.getAttribute('aria-controls') ?? '').split(/\s+/).includes(menu.id)) return t;
    }
    return null;
  };
  const menu = el.closest('[role="menu"], [role="listbox"]');
  if (menu && shows(menu)) {
    const trigger = triggerOf(menu);
    return trigger ? { menu, trigger } : null;
  }
  if (!expanded(el) || !el.hasAttribute('aria-haspopup')) return null;
  for (const m of doc.querySelectorAll('[role="menu"], [role="listbox"]'))
    if (shows(m) && triggerOf(m) === el) return { menu: m, trigger: el };
  return null;
}

/**
 * True when a dialog that does not call itself modal is one all the same:
 * shown, over the middle of the screen, and inside a layer over the whole
 * screen that takes the pointer at each corner, so nothing of the page
 * beneath can be reached. (Seen on a sports service: its "watch live"
 * pop-up is a dialog without `aria-modal`, on a backdrop over the whole
 * page, and the highlight stayed on the page underneath it.) A notice in a
 * corner, a side panel or a dialog parked out of sight is none of this.
 */
function actsModal(el: Element, doc: Document, view: Window): boolean {
  if (typeof doc.elementFromPoint !== 'function') return false;
  if (el.closest('[aria-hidden="true"], [inert]') || !isVisible(el, view)) return false;
  const r = el.getBoundingClientRect();
  const w = view.innerWidth;
  const h = view.innerHeight;
  if (r.left > w / 2 || r.right < w / 2 || r.top > h / 2 || r.bottom < h / 2) return false;
  let layer: Element | null = null;
  for (let node: Element | null = el, i = 0; node && node !== doc.body && i < 20; node = composedParent(node), i++) {
    if (view.getComputedStyle(node).position !== 'fixed') continue;
    const b = node.getBoundingClientRect();
    if (b.left <= 2 && b.top <= 2 && b.right >= w - 2 && b.bottom >= h - 2) layer = node;
  }
  if (!layer) return false;
  const covering = layer;
  const corners = [
    [0.03, 0.03],
    [0.97, 0.03],
    [0.03, 0.97],
    [0.97, 0.97],
  ] as const;
  return corners.every(([x, y]) => {
    const hit = doc.elementFromPoint(w * x, h * y);
    return !!hit && deepContains(covering, hit);
  });
}

/**
 * The pop-up the page has put in front of everything, if any: the last
 * laid-out modal dialog, or one that acts as such without saying so.
 * While one is open, only its controls can be reached.
 */
export function openDialog(doc: Document): Element | null {
  let found: Element | null = null;
  for (const el of doc.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const view = doc.defaultView;
    const modal = el.getAttribute('aria-modal') === 'true' || el.matches('dialog[open]');
    if (!modal && (!view || !actsModal(el, doc, view))) continue;
    if (view && view.innerWidth > 0 && view.innerHeight > 0) {
      // Parked off the screen: not open, whatever it says. (Seen on a shop:
      // its side menu is built when its button gets the cursor, sits off the
      // left edge until asked for, and already calls itself a modal dialog.
      // Taken at its word, nothing on the page could be reached.)
      if (r.right <= 0 || r.bottom <= 0 || r.left >= view.innerWidth || r.top >= view.innerHeight) continue;
      // A small notice in a corner that calls itself modal does not keep the
      // page from being used, so it does not keep the highlight either.
      // (Seen on a mail site: a 420 by 300 notice at the bottom right.)
      const share =
        ((Math.min(r.right, view.innerWidth) - Math.max(r.left, 0)) *
          (Math.min(r.bottom, view.innerHeight) - Math.max(r.top, 0))) /
        (view.innerWidth * view.innerHeight);
      const overMiddle =
        r.left <= view.innerWidth / 2 &&
        r.right >= view.innerWidth / 2 &&
        r.top <= view.innerHeight / 2 &&
        r.bottom >= view.innerHeight / 2;
      if (!overMiddle && share < 0.3) continue;
    }
    // It must really be in front. Seen on the live site: a station's pop-up
    // stays open underneath the player it started. Where the browser cannot
    // say what is on top (no layout), the dialog is taken at its word.
    const top =
      typeof doc.elementFromPoint === 'function'
        ? doc.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
        : null;
    if (top && !el.contains(top) && !top.contains(el)) continue;
    found = el;
  }
  return found;
}

/**
 * A layer fixed over the whole screen that takes the pointer everywhere, with
 * something in it to press: a gate or a notice the page has put in front of
 * itself without saying so in its markup. (Seen on a site for adults: its
 * age question is such a layer over a page that is locked from scrolling,
 * and the highlight wandered among the links hidden behind it.) A web app
 * whose whole page lives in one fixed box is also this, and loses nothing.
 *
 * It only says where the highlight may go. Back is not turned into the
 * page's "close" key for it, as it is for a real dialog: Back at a gate has
 * to leave the site.
 */
export function coveringLayer(doc: Document): Element | null {
  const view = doc.defaultView;
  if (!view || typeof doc.elementFromPoint !== 'function' || view.innerWidth < 1 || view.innerHeight < 1) return null;
  let layer: Element | null = null;
  for (const [x, y] of [
    [0.5, 0.5],
    [0.2, 0.2],
    [0.8, 0.2],
    [0.2, 0.8],
    [0.8, 0.8],
  ] as const) {
    let over: Element | null = null;
    for (
      let node = doc.elementFromPoint(view.innerWidth * x, view.innerHeight * y), i = 0;
      node && node !== doc.body && node !== doc.documentElement && i < 60;
      node = composedParent(node), i++
    ) {
      if (view.getComputedStyle(node).position !== 'fixed') continue;
      const r = node.getBoundingClientRect();
      if (r.left <= 2 && r.top <= 2 && r.right >= view.innerWidth - 2 && r.bottom >= view.innerHeight - 2) over = node;
    }
    if (!over || (layer && over !== layer)) return null;
    layer = over;
  }
  return layer?.querySelector('a[href], button, input, select, textarea, [role="button"], [role="link"], [tabindex]')
    ? layer
    : null;
}

/**
 * Notices on screen that call themselves dialogs and are pinned to it: a
 * cookie notice across the bottom, a sign-up prompt in a corner. Not what
 * `openDialog` or `coveringLayer` answer for; those hold the highlight.
 */
export function pinnedNotices(doc: Document, view: Window): Element[] {
  const out: Element[] = [];
  for (const el of doc.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= view.innerWidth || r.top >= view.innerHeight) continue;
    if (!isPinned(el, view) || !isVisible(el, view)) continue;
    out.push(el);
  }
  return out;
}

/**
 * True when something the size of the screen has come up in front of `el`
 * (a player opening over the page, say): what the user selected is no longer
 * what they are looking at.
 */
export function coveredByScreen(el: Element, view: Window): boolean {
  const r = el.getBoundingClientRect();
  const top = el.ownerDocument.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  // For a control inside a shadow root the browser names its outermost host.
  if (!top || deepContains(el, top) || deepContains(top, el)) return false;
  for (let c: Element | null = top; c && !deepContains(c, el); c = composedParent(c)) {
    const b = c.getBoundingClientRect();
    if (b.width >= view.innerWidth * 0.9 && b.height >= view.innerHeight * 0.9) return true;
  }
  return false;
}
