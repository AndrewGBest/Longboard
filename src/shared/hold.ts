// Back in pointer mode: a press goes back, as it does everywhere else; held,
// it leaves pointer mode. A remote may have no other key that can (Andrew,
// 2026-12-02: "people in pointer mode cant use back, they also need a new
// way to get back out of pointer mode").

/** How long Back is held to leave pointer mode, in milliseconds. Longer than a keyboard's wait before it repeats (660 ms on X by default). */
export const HOLD_TO_LEAVE_MS = 800;

/** Repeats this close together mean the button is still down. */
const STILL_HELD_MS = 250;

/**
 * Tells a press of Back from a hold. A hold is known by the button's
 * repeats: once the shell has taken a key, the browser may never report it
 * let go (DECISIONS, 2026-11-18, "How held is known"). So a press with no
 * release heard is decided when `expire` is called, HOLD_TO_LEAVE_MS after
 * it: repeats still coming then are a hold, none a press. Each method says
 * what to do, at most once per press: go back, or leave pointer mode.
 */
export class BackHold {
  private since: number | null = null;
  private lastRepeat: number | null = null;
  private left = false;

  /** The button went down. */
  press(now: number): null {
    this.since = now;
    this.lastRepeat = null;
    this.left = false;
    return null;
  }

  /** The button is still down (a key's repeat, or a controller read again). */
  repeat(now: number): 'leave' | null {
    if (this.since === null) return this.press(now);
    this.lastRepeat = now;
    if (this.left || now - this.since < HOLD_TO_LEAVE_MS) return null;
    this.left = true;
    return 'leave';
  }

  /** The button was let go. */
  release(): 'back' | null {
    if (this.since === null) return null;
    const left = this.left;
    this.since = null;
    return left ? null : 'back';
  }

  /** HOLD_TO_LEAVE_MS after the press, when no release may ever be heard. */
  expire(now: number): 'back' | 'leave' | null {
    if (this.since === null || this.left) return null;
    if (this.lastRepeat !== null && now - this.lastRepeat < STILL_HELD_MS) {
      this.left = true;
      return 'leave';
    }
    this.since = null;
    return 'back';
  }

  /** Forgets a press in progress (pointer mode was left some other way, or the window lost the keys). */
  reset(): void {
    this.since = null;
    this.lastRepeat = null;
    this.left = false;
  }
}
