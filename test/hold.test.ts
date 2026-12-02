import { describe, expect, it } from 'vitest';
import { BackHold, HOLD_TO_LEAVE_MS } from '../src/shared/hold';

describe('Back in pointer mode', () => {
  it('a press let go in time goes back, once', () => {
    const h = new BackHold();
    h.press(0);
    expect(h.release()).toBe('back');
    expect(h.release()).toBeNull();
    expect(h.expire(HOLD_TO_LEAVE_MS)).toBeNull();
  });

  it('a press whose release is never heard goes back when the time is up', () => {
    const h = new BackHold();
    h.press(0);
    expect(h.expire(HOLD_TO_LEAVE_MS)).toBe('back');
    expect(h.release()).toBeNull();
  });

  it('a key held long enough leaves pointer mode, once, by its repeats', () => {
    const h = new BackHold();
    h.press(0);
    for (let t = 660; t < HOLD_TO_LEAVE_MS; t += 33) expect(h.repeat(t)).toBeNull();
    expect(h.repeat(HOLD_TO_LEAVE_MS + 1)).toBe('leave');
    expect(h.repeat(HOLD_TO_LEAVE_MS + 34)).toBeNull();
    expect(h.expire(HOLD_TO_LEAVE_MS + 40)).toBeNull();
    expect(h.release()).toBeNull();
  });

  it('or by the time running out while its repeats are still coming', () => {
    const h = new BackHold();
    h.press(0);
    h.repeat(700);
    h.repeat(733);
    expect(h.expire(HOLD_TO_LEAVE_MS)).toBe('leave');
  });

  it('repeats that stopped well before the time is up were a press', () => {
    const h = new BackHold();
    h.press(0);
    h.repeat(100);
    expect(h.expire(HOLD_TO_LEAVE_MS)).toBe('back');
  });

  it('a controller, read every frame, leaves after the hold and goes back on a short press', () => {
    const h = new BackHold();
    h.repeat(0);
    expect(h.repeat(16)).toBeNull();
    expect(h.release()).toBe('back');
    h.repeat(1000);
    let said: string | null = null;
    for (let t = 1000; t <= 1000 + HOLD_TO_LEAVE_MS; t += 16) said = h.repeat(t) ?? said;
    expect(said).toBe('leave');
  });

  it('a reset forgets the press', () => {
    const h = new BackHold();
    h.press(0);
    h.reset();
    expect(h.release()).toBeNull();
    expect(h.expire(HOLD_TO_LEAVE_MS)).toBeNull();
  });
});
