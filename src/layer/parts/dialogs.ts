// Pop-ups and dialogs: the highlight goes in when one opens and comes back when it closes.
import { deepActiveElement, deepContains } from '../spatial/deep';
import { isCloser, isWatchAction, openDialog } from '../spatial/dialogs';
import { isVisible } from '../spatial/visibility';
import type { LayerCore } from './core';

/** What this part adds for the other parts to use. */
export interface DialogsPart {
  /** A label whose hidden checkbox opened a list when OK was pressed on it, kept so that Back can close the list. */
  openToggle: { label: HTMLLabelElement; input: HTMLInputElement } | null;
  /** The wait in leaveDialog. */
  dialogTimer: number | undefined;
  /** Moves focus into a pop-up that has opened, if it is not there already. True when one is open. */
  enterDialog: () => boolean;
  /** After asking a pop-up to close: once it has gone, focus returns to what opened it. */
  leaveDialog: () => void;
}

export function createDialogs(core: LayerCore): Omit<DialogsPart, 'openToggle' | 'dialogTimer'> {
  core.openToggle = null;
  /** What had the highlight when the pop-up opened. */
  let beforeDialog: Element | null = null;
  core.dialogTimer = undefined;
  /** Pop-ups already gone into once. */
  const met = new WeakSet<Element>();
  /** What had the highlight the last time no pop-up was open. */
  let opener: Element | null = null;
  // Crumpet Browser's own screens put their way out first on purpose (the reader view starts on Close).
  const pass = core.hooks ? undefined : isCloser;
  const prefer = core.hooks ? undefined : isWatchAction;
  // A pop-up is often still being filled in when it is first seen, and
  // what is first in it then is not what is first a moment later. (Seen on
  // a film service's page about a title: the highlight went to a link in
  // its text before its Play button was there.) Looked at once more, if
  // the highlight is still where it was put.
  const goIn = (dialog: Element): void => {
    core.nav.focusFirstIn(dialog, pass, prefer);
    // Never on Crumpet Browser's own screens: a question there starts on the answer that changes nothing.
    if (core.hooks) return;
    const chosen = core.nav.focused;
    core.view.setTimeout(() => {
      if (core.nav.focused === chosen && openDialog(core.doc) === dialog) core.nav.focusFirstIn(dialog, pass, prefer);
    }, 900);
  };
  const enterDialog = (): boolean => {
    const dialog = openDialog(core.doc);
    if (!dialog) {
      opener = core.nav.focused;
      return false;
    }
    const f = core.nav.focused;
    // Not while the keyboard is typing into a frame of the dialog: taking
    // the highlight there takes the cursor out of the field. (Seen on a
    // film service's sign-in prompt: the keyboard closed as it opened.)
    if (!core.frameTyping && !core.frameInside && !core.frameAsked && (!f || !deepContains(dialog, f))) {
      beforeDialog = f;
      met.add(dialog);
      goIn(dialog);
    } else if (!met.has(dialog)) {
      // The page put the cursor in the pop-up itself, and on its close
      // button: what the pop-up is for comes first, the way out is Back.
      // (Andrew, 2026-11-29, of a film service's page about a title: "it
      // selects the x again rather than having the selection start on play
      // or resume".)
      met.add(dialog);
      if (f && pass?.(f) && !core.frameTyping && !core.frameInside && !core.frameAsked) {
        beforeDialog ??= opener;
        goIn(dialog);
      }
    }
    return true;
  };
  const leaveDialog = (): void => {
    core.view.clearTimeout(core.dialogTimer);
    // A pop-up can take a while to go (it slides or fades out): looked for a few times.
    const look = (left: number): void => {
      core.dialogTimer = core.view.setTimeout(() => {
        if (openDialog(core.doc)) {
          if (left > 0) look(left - 1);
          return;
        }
        const back = beforeDialog;
        beforeDialog = null;
        if (back?.isConnected && isVisible(back, core.view)) {
          core.nav.focus(back);
          return;
        }
        // What opened it may have been drawn again meanwhile. The page then
        // often puts its own cursor on what stands there now: that is taken.
        const active = deepActiveElement(core.doc);
        const held = core.nav.focused;
        // (What had the highlight in the pop-up may still be there, hidden with it.)
        if (active && (!held || !isVisible(held, core.view)) && core.nav.candidates(true).includes(active))
          core.nav.focus(active);
      }, 600);
    };
    look(4);
  };
  // What has the highlight can be hidden under it (a search field that
  // closes). Looked for twice a second, not in a player: its controls come
  // and go by themselves and have their own rules.
  const hiddenTimer = core.view.setInterval(() => {
    // Not on Crumpet Browser's own screens, which put the highlight where it belongs themselves:
    // there this moved it off a question that was about to be shown again.
    if (core.hooks || core.pointerOn || core.frameTyping || core.inPlayer() || core.doc.hidden) return;
    // The keyboard is up for a field that still has the cursor: nothing to do.
    if (core.oskOpen && deepActiveElement(core.doc) === core.nav.focused) return;
    if (core.nav.leaveHidden() && core.oskOpen) core.closeOsk();
  }, 500);
  core.view.addEventListener('pagehide', () => core.view.clearInterval(hiddenTimer), { once: true });
  return { enterDialog, leaveDialog };
}
