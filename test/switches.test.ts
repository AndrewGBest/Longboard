import { describe, expect, it } from 'vitest';
import { TEST_ONLY_SWITCHES, testSwitchesCount } from '../src/shared/switches';

describe('the switches that point Crumpet Browser at a made-up feed or list', () => {
  it('are the four the tests use', () => {
    expect([...TEST_ONLY_SWITCHES].sort()).toEqual(['catalogue', 'filters', 'harmful', 'updates']);
  });
  it('count in a scripted run from source, and in a package the harness says is under test', () => {
    expect(testSwitchesCount({ automation: true, packaged: false, underTest: false })).toBe(true);
    expect(testSwitchesCount({ automation: true, packaged: true, underTest: true })).toBe(true);
  });
  it("do not count in a person's own copy, whatever its launcher entry was edited to say", () => {
    expect(testSwitchesCount({ automation: true, packaged: true, underTest: false })).toBe(false);
  });
  it('never count outside a scripted run', () => {
    for (const packaged of [true, false])
      for (const underTest of [true, false])
        expect(testSwitchesCount({ automation: false, packaged, underTest })).toBe(false);
  });
});
