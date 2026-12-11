// Which command-line switches a copy of Crumpet Browser listens to. Pure, so the
// rule is unit-tested; main/index.ts reads the command line.

/** Switches that point Crumpet Browser at a made-up release feed, catalogue or list, for the tests. */
export const TEST_ONLY_SWITCHES: ReadonlySet<string> = new Set(['updates', 'catalogue', 'filters', 'harmful']);

/**
 * Whether the test-only switches count in this run. `--automation` alone is
 * not enough: it is one more word on a command line, and a launcher entry
 * that someone edited could add it beside `--updates=` and have a person's
 * own copy fetch its next version from anywhere (with the build proof not
 * looked for, as in a scripted run with its own feed). So a packaged copy,
 * which is what a person has, listens to them only when the end-to-end
 * harness says it is under test, in the variable that also tells the
 * harness which package to start (`LONGBOARD_APP`, test/e2e/harness.mjs). A
 * copy run from source is a developer's.
 *
 * [What this does not stop: someone who can set that variable for the
 * program. They can already replace the program.]
 */
export function testSwitchesCount(run: { automation: boolean; packaged: boolean; underTest: boolean }): boolean {
  return run.automation && (!run.packaged || run.underTest);
}
