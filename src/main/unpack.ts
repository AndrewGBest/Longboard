// Where a file from an archive (an extension's zip) may be written. Pure, so
// the one check that keeps an archive inside its own folder is unit-tested.
import { resolve, sep } from 'node:path';

/**
 * The full path for the archive entry `name` inside `folder`, or null when
 * the name would land anywhere else: `..` steps, an absolute path, or a name
 * that resolves to the folder itself. Such an archive is refused whole.
 */
export function entryPath(folder: string, name: string): string | null {
  if (!name || name.includes('\0')) return null;
  const base = resolve(folder);
  const to = resolve(base, name);
  return to.startsWith(base + sep) ? to : null;
}
