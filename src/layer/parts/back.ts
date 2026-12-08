// Back: closing what is open, leaving the player, then asking the shell to go back.
import { panelAt, playerIsOwnPage, restingPoint } from '../player';
import { firstMatch } from '../profile/rules';
import { press } from '../spatial/controls';
import { deepActiveElement } from '../spatial/deep';
import { isCloser, MENU_ENTRY, openDialog, openMenuOf } from '../spatial/dialogs';
import { deepContains } from '../spatial/deep';
import type { LayerCore } from './core';
import { isTextEntry } from './core';

/** What this part adds for the other parts to use. */
export interface BackPart {
  // Three waits that OK starts (dispatch.ts) and the next key cancels.
  /** In a player: before the highlight is picked up again, when pressing a control replaced it. */
  refocusTimer: number | undefined;
  /** On a page: before the highlight follows into a pop-up, or to what the press brought on screen. */
  followTimer: number | undefined;
  /** The watch for something opening over the whole screen in front of what was pressed. */
  coverTimer: number | undefined;
  /** A menu was seen to open in the player and no Escape has been sent for it yet. */
  playerMenuSeen: boolean;
  /** The address the user was last browsing at, outside the player. */
  browseUrl: string | null;
  /** Back: closes the innermost thing that is open; with nothing open, asks the shell to go back. */
  back: () => void;
}

export function createBack(
  core: LayerCore,
): Omit<BackPart, 'refocusTimer' | 'followTimer' | 'coverTimer' | 'playerMenuSeen' | 'browseUrl'> {
  core.refocusTimer = undefined;
  core.followTimer = undefined;
  core.coverTimer = undefined;
  /** When Back last sent the player its Escape key, and how many times in a row. */
  let lastCloseAt = 0;
  let backStreak = 0;
  core.playerMenuSeen = false;
  core.browseUrl = null;
  /** Panels Back has already moved the pointer off once: the next Back for one still there goes on as before. */
  const movedOff = new WeakSet<Element>();
  /**
   * The pointer is kept in the middle of the screen to keep a player's
   * controls up (player-controls.ts), and a panel the player opens there
   * stays open while the pointer is over it. (Seen on a film service's
   * player, in a photograph from a TV: its list of audio and subtitle
   * languages could not be closed, and the pointer's own highlight sat on
   * the entry in the middle of the screen.) Back moves the pointer onto the
   * picture, clear of the panel, once for each panel. True when it did.
   */
  const pointerOffPanel = (): boolean => {
    const w = core.view.innerWidth;
    const h = core.view.innerHeight;
    const panel = panelAt(core.doc, core.view, w / 2, h / 2);
    if (!panel || movedOff.has(panel)) return false;
    const to = restingPoint(w, h, (x, y) => panelAt(core.doc, core.view, x, y) !== null);
    if (!to) return false;
    movedOff.add(panel);
    core.ignorePointerUntil = Date.now() + 500;
    core.send({ kind: 'hover', x: to.x, y: to.y });
    return true;
  };
  const back = (): void => {
    // An app made for TVs does its own going back, whichever key or button
    // asked for it. The page's history is no guide: such an app adds to it
    // each time a video is left, and going back through it opens them again.
    if (core.rules.ownRemote) {
      core.pressKey('close');
      return;
    }
    const active = deepActiveElement(core.doc);
    if (isTextEntry(active)) {
      (active as HTMLElement).blur();
      // A field that takes the cursor straight back must not make Back useless.
      if (deepActiveElement(core.doc) !== active) return;
    }
    if (core.hooks?.back?.()) return;
    // Something the profile says Back closes first (a banner, a panel).
    const closer = core.visibleMatch(core.rules.selectors.dismiss);
    if (closer) {
      press(closer);
      return;
    }
    if (core.openToggle) {
      const { label, input } = core.openToggle;
      core.openToggle = null;
      if (label.isConnected && input.checked) {
        label.click();
        core.nav.focus(label);
        return;
      }
    }
    const dialog = openDialog(core.doc);
    if (dialog) {
      // The site closes its own pop-ups on Escape.
      core.pressKey('close');
      core.leaveDialog();
      // Or does not: then its own close button is pressed for it. (Measured
      // on a film service's page about a title, which Escape leaves open.)
      core.view.clearTimeout(core.followTimer);
      core.followTimer = core.view.setTimeout(() => {
        if (openDialog(core.doc) !== dialog) return;
        const closer = core.nav.candidates().find((el) => deepContains(dialog, el) && isCloser(el));
        if (!closer) return;
        press(closer);
        core.leaveDialog();
      }, 450);
      return;
    }
    // A menu a button has opened is shut the same way, and the highlight
    // goes back to the button. Not in a player, whose menus have their own rules below.
    const at = core.nav.focused;
    const popup = at && !core.inPlayer() ? openMenuOf(at, core.doc) : null;
    if (popup) {
      core.pressKey('close');
      core.view.clearTimeout(core.followTimer);
      core.followTimer = core.view.setTimeout(() => {
        if (!popup.trigger.isConnected) return;
        if (popup.trigger.getAttribute('aria-expanded') === 'true') press(popup.trigger);
        core.nav.focus(popup.trigger);
      }, 350);
      return;
    }
    if (core.hoverHost) {
      // Close the menu and put focus back on the button that opened it.
      core.unhover();
      if (core.hoverTrigger?.isConnected) core.nav.focus(core.hoverTrigger);
      return;
    }
    if (core.inPlayer()) {
      const off = pointerOffPanel();
      // First Back leaves the controls and returns to the picture.
      if (core.onPlayerControl()) {
        core.nav.clear();
        return;
      }
      // Off the controls already, a Back that moved the pointer off a panel has done its work.
      if (off) return;
      // A player in an embedded frame is left by leaving the frame: the page
      // round it is still there, and the highlight goes back to the frame.
      if (core.frame) {
        core.frame.exit('back');
        return;
      }
      const close = firstMatch(core.doc, core.rules.selectors.playerClose);
      if (close) {
        press(close);
        return;
      }
      // A player that is a page of its own is left like any page, once any
      // menu it has open is closed with the site's own Escape key.
      // A menu's entry can open a view with no entries of its own (a slider,
      // on Steamboat's service), so having seen the menu open counts until one
      // Escape has been sent for it.
      const menuOpen = core.playerMenuSeen || core.nav.candidates().some((el) => el.matches(MENU_ENTRY));
      core.playerMenuSeen = false;
      if (!menuOpen && playerIsOwnPage(core.browseUrl, core.view.location.href) && core.view.history.length > 1) {
        core.view.history.back();
        return;
      }
      // Ask the site's player with its own Escape key. With a menu open the
      // first Escape closes the menu and the next one the player, so history
      // is only the last resort: the third Back in a row that leaves the
      // player still open. Nothing is done on a timer; a closing player can
      // linger for a moment, and going back then would lose the title page.
      backStreak = Date.now() - lastCloseAt < 4000 ? backStreak + 1 : 1;
      lastCloseAt = Date.now();
      if (backStreak >= 3) {
        backStreak = 0;
        if (core.view.history.length > 1) core.view.history.back();
        return;
      }
      core.pressPlayerKey('close');
      return;
    }
    goBack();
  };
  // The shell does the going back: it knows whether there is a page to go
  // back to, and shows Home when there is not.
  const goBack = (): void => (core.frame ? core.frame.exit('back') : core.send({ kind: 'back' }));
  return { back };
}
