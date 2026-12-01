// A playing video: showing the player's controls and moving among them.
import type { Direction } from '../../shared/actions';
import { isSeekBar, playControl, tracksPlayback } from '../player';
import { isSidewaysSlider } from '../spatial/controls';
import { deepActiveElement } from '../spatial/deep';
import type { LayerCore } from './core';

/** What this part adds for the other parts to use. */
export interface PlayerControlsPart {
  /** Until this time (milliseconds), a mouse movement is the shell's own nudge and not a person reaching for a mouse. */
  ignorePointerUntil: number;
  /** The watch for the player's controls to appear, after they were asked for. */
  controlsTimer: number | undefined;
  /** When a key was last pressed on the player's controls, in milliseconds. */
  lastControlKeyAt: number;
  /** The timer that keeps the controls up while the highlight is on one. */
  keepAlive: number;
  /** An arrow while a video is being watched: brings the controls up and moves among them. */
  moveInPlayer: (dir: Direction) => void;
}

export function createPlayerControls(
  core: LayerCore,
): Omit<PlayerControlsPart, 'ignorePointerUntil' | 'controlsTimer' | 'lastControlKeyAt'> {
  // Up or down in the player: show the site's controls (they appear when the
  // pointer moves) and put focus on the nearest one in that direction.
  core.ignorePointerUntil = 0;
  core.controlsTimer = undefined;
  const revealControls = (): void => {
    core.ignorePointerUntil = Date.now() + 500;
    core.send({ kind: 'revealControls' });
  };
  // The site hides its controls soon after the pointer stops (under two
  // seconds on the live site; a movement every second holds them). While the
  // user is on one, keep them up, so focus does not vanish mid-thought; give
  // up after a while without a key so the picture is not covered forever.
  const CONTROLS_LINGER_MS = 20_000;
  core.lastControlKeyAt = 0;
  const keepAlive = core.view.setInterval(() => {
    if (core.doc.hidden) return;
    if (Date.now() - core.lastControlKeyAt < CONTROLS_LINGER_MS && core.onPlayerControl()) revealControls();
  }, 1000);
  /** How many presses a progress bar has taken without the video moving. */
  const deafMisses = new WeakMap<Element, number>();
  const moveInPlayer = (dir: Direction): void => {
    core.lastControlKeyAt = Date.now();
    revealControls();
    if (core.onPlayerControl()) {
      // On the progress bar, left and right are sent to the site as its seek
      // keys: nothing lies beside a bar that spans the screen. (On Steamboat's
      // site the focused bar answers them with its own small steps.)
      const f = core.nav.focused;
      const video = core.mainVideo();
      if (
        f &&
        (dir === 'left' || dir === 'right') &&
        (isSeekBar(f, core.view) || (video && tracksPlayback(f, video)))
      ) {
        const key = dir === 'left' ? 'seekBack' : 'seekForward';
        if (core.deafBars.has(f)) {
          core.seekAtPlayer(key);
          return;
        }
        core.pressPlayerKey(key, true);
        // A bar that takes the key and moves nothing (on a film service the
        // knob slides along and the film stays where it was) is not asked
        // again: the key is pressed for the player, now and from then on.
        // Only where the bar is known to stand for the video's place can a
        // video that did not move be told from a bar that is something else.
        if (video && tracksPlayback(f, video)) {
          let heard = false;
          const hear = (): void => {
            heard = true;
          };
          video.addEventListener('seeking', hear, { once: true });
          core.view.setTimeout(() => {
            video.removeEventListener('seeking', hear);
            if (heard || core.nav.focused !== f) return;
            // Twice before it is taken for one that only slides: a player can be slow to answer once.
            const misses = (deafMisses.get(f) ?? 0) + 1;
            deafMisses.set(f, misses);
            if (misses >= 2) core.deafBars.add(f);
            core.seekAtPlayer(key);
          }, 500);
        }
        return;
      }
      // Any other slider that lies sideways (a volume track) takes them as the keys they are.
      if (f && (dir === 'left' || dir === 'right') && isSidewaysSlider(f) && deepActiveElement(core.doc) === f) {
        core.pressKey(dir === 'left' ? 'seekBack' : 'seekForward');
        return;
      }
      if (core.nav.move(dir)) return;
      // At the top or bottom of a player that is part of a longer page, up
      // and down go on into the page: for this one move everything is in reach.
      if ((dir === 'up' || dir === 'down') && core.playerInPage()) {
        // What comes next may be more than a screen away. A page being read
        // is scrolled toward something that far, a step at a time; out of a
        // player the highlight goes straight to it.
        const from = core.nav.focused;
        core.leavingPlayer = true;
        let out: boolean;
        try {
          out = core.nav.move(dir, true);
        } finally {
          core.leavingPlayer = false;
        }
        if (out && core.nav.focused !== from) return;
      }
      core.overlay.feedback(dir);
      return;
    }
    // The controls are created and faded in after the pointer moves; wait for them.
    let tries = 0;
    core.view.clearInterval(core.controlsTimer);
    core.controlsTimer = core.view.setInterval(() => {
      // Up brings the controls up with the highlight on the play button;
      // the nearest thing above the middle is the player's Close. Down goes
      // to what is below the middle, the progress bar first where there is one.
      const all = core.inPlayer() ? core.nav.candidates() : [];
      const play = dir === 'up' ? playControl(all, core.view) : null;
      const done =
        !core.inPlayer() ||
        (all.length > 0 &&
          (play
            ? core.nav.focus(play)
            : core.nav.moveFrom({ x: core.view.innerWidth / 2, y: core.view.innerHeight / 2 }, dir)));
      if (done || ++tries >= 15) core.view.clearInterval(core.controlsTimer);
    }, 100);
  };
  return { keepAlive, moveInPlayer };
}
