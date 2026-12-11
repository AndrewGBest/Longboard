// What is left of the name this browser had before, Longboard, and the two
// decisions about it: whether its settings folder may be taken over at this
// start, and whether an entry it left in the TV's app list is dead. Pure, so
// both are unit-tested; main/index.ts and main/browser/apps.ts do the
// reading, renaming and deleting.
// [Neither has been tried against a real Longboard install.]

/** The names Longboard's settings folder had, and the name the desktop knew it by. */
export const FORMER = {
  folders: ['Longboard', 'longboard'],
  appId: 'io.github.andrewgbest.Longboard',
} as const;

/**
 * Whether Longboard's folder may be renamed now. The engine keeps a link
 * named `SingletonLock` in the folder of a running copy, pointing at
 * "<host>-<pid>"; a folder moved from under a running browser would leave
 * that browser writing into Crumpet Browser's files. So: no link, or one left
 * by a program that is no longer running on this machine, and the folder is
 * taken; a running one, or anything that cannot be told (another machine's
 * name, as with a home folder on a network; a link that reads otherwise),
 * and it is left alone.
 *
 * `lock` is what the link points at: null when there is none, and "" when
 * there is one that could not be read.
 */
export function mayTakeOver(lock: string | null, host: string, alive: (pid: number) => boolean): boolean {
  if (lock === null) return true;
  // The host name may itself hold hyphens; the number after the last one is the program's.
  const said = /^(.+)-(\d{1,10})$/.exec(lock);
  if (!said || said[1] !== host) return false;
  return !alive(Number(said[2]));
}

/** The file name Longboard gave an app's entry in the desktop's app list. */
export function formerLauncherFileName(id: string): string {
  return `${FORMER.appId}.app-${id}.desktop`;
}

/**
 * Whether an entry Longboard wrote for an app is dead, given the entry's
 * text (null when there is no such file). Longboard's folder is Crumpet
 * Browser's now, so the Longboard such an entry starts no longer knows the
 * app: the entry sits beside Crumpet Browser's own and opens nothing. The one
 * kind that still works is a Flatpak Longboard's, which keeps its files to
 * itself and was not taken over; that is left for as long as it is there.
 */
export function staleFormerLauncher(text: string | null): boolean {
  if (text === null) return false;
  const exec = /^Exec=(.*)$/m.exec(text)?.[1] ?? '';
  return !/^flatpak\s+run\s/.test(exec.trim());
}
