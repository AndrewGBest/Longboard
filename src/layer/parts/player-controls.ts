// A playing video: showing the player's controls and moving among them.
import type { Direction } from '../../shared/actions';
import { isSeekBar, pageVideo, panelAt, playControl, restingPoint, tracksPlayback } from '../player';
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
  /** The player control OK was last pressed on: a panel that opens from it is its own, and stays open while the highlight is on it. */
  pressedControl: Element | null;
  /** An arrow while a video is being watched: brings the controls up and moves among them. */
  moveInPlayer: (dir: Direction) => void;
}

export function createPlayerControls(
  core: LayerCore,
): Omit<PlayerControlsPart, 'ignorePointerUntil' | 'controlsTimer' | 'lastControlKeyAt' | 'pressedControl'> {
  // Up or down in the player: show the site's controls (they appear when the
  // pointer moves) and put focus on the nearest one in that direction.
  core.ignorePointerUntil = 0;
  core.controlsTimer = undefined;
  core.pressedControl = null;
  // The pointer is moved in the middle of the screen, where nothing usually
  // is. A panel the player opens there (its list of audio and subtitle
  // languages) stays open while the pointer is over it, as it would for a
  // mouse resting on it. So the pointer goes there only while the highlight
  // is in that panel or on the control that opened it; anywhere else it
  // rests on the picture, clear of the panel, which can then close. (A
  // film service's panel stayed open with the highlight gone to the other
  // controls, Andrew, 2026-12-08: the pointer was put back on it each
  // second.) In the panel, the pointer follows the highlight.
  const revealControls = (): void => {
    core.ignorePointerUntil = Date.now() + 500;
    const w = core.view.innerWidth;
    const h = core.view.innerHeight;
    const panel = panelAt(core.doc, core.view, w / 2, h / 2);
    const f = core.nav.focused;
    if (!panel || (f && f === core.pressedControl)) {
      core.send({ kind: 'revealControls' });
      return;
    }
    if (f && panel.contains(f)) {
      const r = f.getBoundingClientRect();
      core.send({ kind: 'revealControls', at: { x: r.left + Math.min(r.width / 3, 40), y: (r.top + r.bottom) / 2 } });
      return;
    }
    const rest = restingPoint(w, h, (x, y) => panelAt(core.doc, core.view, x, y) !== null);
    core.send({ kind: 'revealControls', ...(rest ? { at: rest } : {}) });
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
      // A player in a longer page is measured by its picture, not the window.
      const all = core.inPlayer() ? core.nav.candidates() : [];
      const inPage = core.playerInPage() ? pageVideo(core.doc)?.getBoundingClientRect() : undefined;
      const picture = inPage ?? { left: 0, top: 0, right: core.view.innerWidth, bottom: core.view.innerHeight };
      const play = dir === 'up' ? playControl(all, core.view, picture) : null;
      // The play button may fade in after what is always shown (a streaming
      // site's row of add-on icons beside its picture): Up waits for it a
      // little before going to whatever is nearest.
      const waitForPlay = dir === 'up' && !play && tries < 6;
      const done =
        !core.inPlayer() ||
        (all.length > 0 &&
          !waitForPlay &&
          (play
            ? core.nav.focus(play)
            : core.nav.moveFrom(
                { x: (picture.left + picture.right) / 2, y: (picture.top + picture.bottom) / 2 },
                dir,
              )));
      if (done || ++tries >= 15) core.view.clearInterval(core.controlsTimer);
    }, 100);
  };
  return { keepAlive, moveInPlayer };
}
