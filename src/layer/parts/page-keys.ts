// Whose the keys are at any moment (the mode), and the keys handed on to
// the page: the site's own shortcuts and its player's. The player is only
// ever sent ordinary key presses (Hard rule 2).
import { InjectedKeys, playerKeyInfo, type PlayerKey, type TextKey } from '../../shared/player-keys';
import type { PlayerKeyName } from '../../shared/profile';
import type { Mode } from '../input/keys';
import { deepActiveElement } from '../spatial/deep';
import type { LayerCore } from './core';
import { isTextEntry } from './core';

/** What this part adds for the other parts to use. */
export interface PageKeysPart {
  /** What the keys mean now: moving the highlight, a player's keys, or typing in a field. */
  mode: () => Mode;
  /** Keys the shell has been asked to press, so that onKey knows them when they arrive and leaves them to the site. */
  injected: InjectedKeys;
  /** Asks the shell to press an ordinary key on the page. */
  pressKey: (key: PlayerKey | TextKey | PlayerKeyName) => void;
  /** The ordinary key this site's player uses for an action: the usual one, unless the profile names another. */
  siteKey: (key: PlayerKey) => PlayerKey | PlayerKeyName;
  /**
   * Presses the site's key for a player action. Does nothing unless a video
   * is being watched. A skip key goes to the player itself even when the
   * highlight is on one of its controls, unless `toFocused` says the control
   * under the highlight is meant (its progress bar).
   */
  pressPlayerKey: (key: PlayerKey, toFocused?: boolean) => void;
  /** Presses the site's skip key with the page's cursor on the player, not on the control under the highlight. */
  seekAtPlayer: (key: 'seekBack' | 'seekForward') => void;
  /** Progress bars seen to move nothing when sent the skip keys themselves. */
  deafBars: WeakSet<Element>;
  /** Gives keyboard focus to a video that has the browser's own controls, so that it hears its keys. */
  watchNativeVideo: () => void;
}

export function createPageKeys(core: LayerCore): PageKeysPart {
  const mode = (): Mode => {
    if (core.oskOpen) {
      // The keyboard only makes sense while its field still has focus, and is one it may type in.
      const into = deepActiveElement(core.doc);
      if (core.frameTyping || (isTextEntry(into) && !(into && core.keyboardBarred(into)))) return 'browse';
      core.closeOsk();
    }
    // A text field under the highlight is only that until someone types in
    // it: the arrows still move on, and OK brings the keyboard up.
    const active = deepActiveElement(core.doc);
    if (isTextEntry(active)) return core.typedInto === active ? 'text' : 'browse';
    if (!core.inPlayer()) return 'browse';
    if (core.onPlayerControl()) return 'browse';
    // A player in a longer page, with the highlight on its picture.
    return core.playerInPage() ? 'picture' : 'player';
  };

  // Player control is a real key press made by the shell, so the site's own
  // player decides what it does (it may refuse a seek during an advertisement).
  const injected = new InjectedKeys();
  const pressKey = (key: PlayerKey | TextKey | PlayerKeyName): void => {
    const info = playerKeyInfo(key);
    if (!info) return;
    injected.expect(info.domKey, Date.now());
    core.send({ kind: 'playerKey', key });
  };
  const siteKey = (key: PlayerKey): PlayerKey | PlayerKeyName =>
    key === 'playPause'
      ? core.rules.playerKeys.playPause
      : key === 'seekBack'
        ? core.rules.playerKeys.back
        : key === 'seekForward'
          ? core.rules.playerKeys.forward
          : key;
  const pressPlayerKey = (key: PlayerKey, toFocused = false): void => {
    if (!core.inPlayer()) return;
    if (!toFocused && (key === 'seekBack' || key === 'seekForward') && core.onPlayerControl()) {
      seekAtPlayer(key);
      return;
    }
    watchNativeVideo();
    pressKey(siteKey(key));
  };
  // A key press goes to whatever has the page's cursor. With the highlight
  // on a control that is the control, and a player's skip keys then do
  // something else or nothing: on a film service they move the progress
  // knob without moving the film, and on any other button they are ignored
  // (measured 2026-11-29). So for a skip the cursor is put on the player
  // for a moment (what holds the video and takes the cursor, or failing
  // that nowhere), and back on the control afterwards.
  let restore: { el: HTMLElement; timer: number } | null = null;
  const seekAtPlayer = (key: 'seekBack' | 'seekForward'): void => {
    if (!core.inPlayer()) return;
    const v = core.mainVideo();
    const at = deepActiveElement(core.doc);
    let holder: HTMLElement | null = null;
    for (let n = v?.parentElement ?? null; n && n !== core.doc.body; n = n.parentElement)
      if (n instanceof HTMLElement && n.hasAttribute('tabindex')) {
        holder = n;
        break;
      }
    if (v?.controls) holder = v;
    if (at instanceof HTMLElement && at !== core.doc.body && at !== holder && at !== v) {
      const back = restore?.el ?? at;
      if (holder) holder.focus({ preventScroll: true });
      else at.blur();
      if (restore) core.view.clearTimeout(restore.timer);
      restore = { el: back, timer: 0 };
    }
    if (restore) {
      core.view.clearTimeout(restore.timer);
      const held = restore;
      held.timer = core.view.setTimeout(() => {
        if (restore === held) restore = null;
        const now = deepActiveElement(core.doc);
        // Wherever the player has put the cursor meanwhile, so long as it is
        // not on another control: on the player, round the video, or round
        // the control itself (a film service moves it to its row of controls).
        const idle =
          !now || now === core.doc.body || now === holder || (v ? now.contains(v) : false) || now.contains(held.el);
        if (core.nav.focused === held.el && held.el.isConnected && idle) held.el.focus({ preventScroll: true });
      }, 700);
    }
    pressKey(siteKey(key));
  };
  const deafBars = new WeakSet<Element>();
  // A video with the browser's own controls answers keys only while it has
  // keyboard focus. Giving it focus is all that is done; the keys are still
  // ordinary key presses and the browser's player decides what they do.
  const watchNativeVideo = (): void => {
    const v = core.mainVideo();
    if (v?.controls && deepActiveElement(core.doc) !== v && !isTextEntry(deepActiveElement(core.doc)))
      v.focus({ preventScroll: true });
  };
  return { mode, injected, pressKey, siteKey, pressPlayerKey, seekAtPlayer, deafBars, watchNativeVideo };
}
