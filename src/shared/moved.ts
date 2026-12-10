// Longboard's repositories are moving to the Crumpet organisation on GitHub
// (github.com/OnCrumpet): Longboard to OnCrumpet/Crumpet-Browser, its profiles to
// OnCrumpet/Crumpet-Browser-Profiles. GitHub forwards an old address, but Longboard
// fetches without following a forward (index.ts, fetchBytes), so it asks the
// new address itself, first, and the old one when the new is not there yet:
// before the move and after it, a copy from this version on keeps finding its
// updates and its profiles.

/** Old beginning of an address, and the new one it stands for. */
export const MOVES: readonly (readonly [string, string])[] = [
  ['https://api.github.com/repos/AndrewGBest/Longboard/', 'https://api.github.com/repos/OnCrumpet/Crumpet-Browser/'],
  [
    'https://raw.githubusercontent.com/AndrewGBest/Longboard-Profiles/',
    'https://raw.githubusercontent.com/OnCrumpet/Crumpet-Browser-Profiles/',
  ],
];

/** Where `url` is after the move, or null when it is not one of the addresses that moved. */
export function newHome(url: string): string | null {
  for (const [old, now] of MOVES) if (url.startsWith(old)) return now + url.slice(old.length);
  return null;
}

/**
 * Fetches `url` with `fetch`, trying its new home first when it has one. Any
 * failure there (not there yet, or refused) falls back to the old address; a
 * failure there is the one reported.
 */
export async function fetchMoved<T>(url: string, fetch: (url: string) => Promise<T>): Promise<T> {
  const moved = newHome(url);
  if (moved) {
    try {
      return await fetch(moved);
    } catch {
      // Not moved yet: the old address below.
    }
  }
  return fetch(url);
}
