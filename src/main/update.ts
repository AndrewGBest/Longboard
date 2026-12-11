// Fetching and installing a new version (shared/update.ts). The package is
// taken only when the release feed states its SHA-256, the file that
// arrives has it, and its build proof holds. It then takes the place of the AppImage this copy was
// started from, in one step, and is used from the next start. The copy it
// replaces is kept beside it as `<name>.old`, so a new version that will not
// start can be undone by hand.
import { createHash } from 'node:crypto';
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  createReadStream,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { open } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { isNewer, packageFor, parseRelease, parseUpdateState, updateDue, type UpdateState } from '../shared/update';
import { readJson, writeJson } from './store';

export interface UpdaterDeps {
  /** The version running now. */
  current: string;
  /** The address of the release feed, and the hosts a package may come from. */
  feed: string;
  hosts: readonly string[];
  /** Where update.json is kept. */
  folder: string;
  /** The AppImage this copy was started from, when it was started from one. */
  target: string | null;
  arch: string;
  fetchJson: (url: string) => Promise<unknown>;
  /** Fetches a file to `to`, giving up past `maxBytes`, and returns its size and SHA-256 in hex. */
  download: (url: string, to: string, maxBytes: number) => Promise<{ size: number; sha256: string }>;
  /**
   * Checks that the release workflow built this file for this version
   * (shared/update.ts, the build proof). Throws, saying why, when it
   * cannot be shown; the file is then not used.
   */
  prove: (file: { name: string; sha256: string }, version: string) => Promise<void>;
  now: () => number;
  note: (line: string) => void;
}

/** Where a package is written while it arrives: beside the file it will replace, so that taking its place is one step. */
export function partOf(target: string): string {
  return join(dirname(target), `.${basename(target)}.new`);
}
/** Where the copy a new version replaced is kept. */
export function oldOf(target: string): string {
  return `${target}.old`;
}

/**
 * Writes what arrives to a new file at `to`, giving up past `maxBytes`, and
 * returns its size and SHA-256 as they went by. The file must not exist: one
 * that appears meanwhile (a file or link another user left) is not written
 * into. Every write is waited for, so a full disk or a failing one is an
 * error here and not a hang or a short file taken for a whole one; and the
 * file is on the disk, not only on its way there, before this returns.
 */
export async function saveStream(
  body: ReadableStream<Uint8Array>,
  to: string,
  maxBytes: number,
): Promise<{ size: number; sha256: string }> {
  const hash = createHash('sha256');
  const out = await open(to, 'wx', 0o600);
  const reader = body.getReader();
  let size = 0;
  try {
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      size += chunk.byteLength;
      if (size > maxBytes) throw new Error('the package is larger than the release says');
      hash.update(chunk);
      await out.writeFile(chunk);
    }
    await out.sync();
  } catch (err) {
    // The rest is not wanted. (Cancelling a stream that already failed fails too, and says nothing new.)
    await reader.cancel().catch(() => undefined);
    throw err;
  } finally {
    await out.close();
  }
  return { size, sha256: hash.digest('hex') };
}

/** The size and SHA-256 of a file as it is on the disk, read back from it. */
export function fileDigest(path: string): Promise<{ size: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let size = 0;
    createReadStream(path)
      .on('data', (chunk) => {
        size += chunk.length;
        hash.update(chunk);
      })
      .on('error', reject)
      .on('end', () => resolve({ size, sha256: hash.digest('hex') }));
  });
}

/**
 * Keeps the copy in use as `<name>.old` before a new one takes its name: as
 * a second name for the same file where the disk allows, which costs no
 * space and no time, and as a copy otherwise. False when neither could be
 * done; the new version is still put in place then, because a browser left
 * on an old engine is the worse outcome (Hard rule 14).
 */
export function keepOld(target: string): boolean {
  const old = oldOf(target);
  try {
    rmSync(old, { force: true });
    try {
      linkSync(target, old);
    } catch {
      copyFileSync(target, old);
    }
    return true;
  } catch {
    rmSync(old, { force: true });
    return false;
  }
}

/** Has the folder's own record of its names written to the disk, so a rename outlasts a power cut. Not every disk can; then nothing is done. */
function syncFolder(folder: string): void {
  try {
    const fd = openSync(folder, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // The rename stands all the same.
  }
}

/** Looks for new versions and installs them. One check runs at a time. */
export class Updater {
  private busy = false;
  constructor(private readonly deps: UpdaterDeps) {}

  private get file(): string {
    return join(this.deps.folder, 'update.json');
  }
  /** What the last check found, read from update.json each time. */
  get state(): UpdateState {
    return parseUpdateState(readJson(this.file));
  }

  /** True when this copy can replace itself: it is an AppImage in a folder that can be written to. */
  canInstall(): boolean {
    const { target } = this.deps;
    if (!target) return false;
    try {
      if (!statSync(target).isFile()) return false;
      accessSync(dirname(target), constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Looks for a newer release if it is time (or `force`), and installs it
   * when `install` and this copy can. Never throws; a failure of any kind
   * leaves the copy in use as it was.
   */
  async check(install: boolean, force = false): Promise<UpdateState> {
    const { deps } = this;
    const before = this.state;
    if (this.busy || (!force && !updateDue(before.checkedAt, deps.now()))) return before;
    this.busy = true;
    const next: UpdateState = { ...before, checkedAt: deps.now() };
    // Left by a download that was cut off, when Crumpet Browser was closed or the power went: never part of anything.
    if (deps.target) rmSync(partOf(deps.target), { force: true });
    try {
      const release = parseRelease(await deps.fetchJson(deps.feed), deps.hosts);
      if (!release || !isNewer(release.version, deps.current)) {
        delete next.available;
        return next;
      }
      if (before.installed === release.version) return next;
      next.available = release.version;
      const asset = packageFor(release, deps.arch);
      if (!install || !this.canInstall() || !asset) {
        deps.note(`update: version ${release.version} is out; not installed here`);
        return next;
      }
      if (!asset.sha256) {
        deps.note(
          `update: version ${release.version} is out, but the release does not state the package's checksum; not installed`,
        );
        return next;
      }
      const target = deps.target as string;
      const part = partOf(target);
      try {
        mkdirSync(deps.folder, { recursive: true });
        // Whatever is there by that name goes first: the download makes a new file of its own, and
        // fails rather than write into one that appears meanwhile (a file or link another user left).
        rmSync(part, { force: true });
        const got = await deps.download(asset.url, part, asset.size);
        // What counts is the file, not what went past on its way to it: it is read back from the disk.
        const kept = await fileDigest(part);
        for (const seen of [got, kept])
          if (seen.size !== asset.size || seen.sha256 !== asset.sha256)
            throw new Error('the package that arrived is not the one the release describes');
        await deps.prove({ name: asset.name, sha256: kept.sha256 }, release.version);
        chmodSync(part, 0o755);
        if (!keepOld(target)) deps.note('update: the copy in use could not be kept as .old; replacing it all the same');
        renameSync(part, target);
        syncFolder(dirname(target));
        next.installed = release.version;
        delete next.available;
        deps.note(`update: version ${release.version} is in place for the next start`);
      } catch (err) {
        rmSync(part, { force: true });
        deps.note(`update: version ${release.version} could not be installed (${String(err).slice(0, 160)})`);
      }
      return next;
    } catch (err) {
      deps.note(`update: could not look for a new version (${String(err).slice(0, 160)})`);
      return next;
    } finally {
      this.busy = false;
      try {
        mkdirSync(deps.folder, { recursive: true });
        writeJson(this.file, next);
      } catch {
        // said again at the next check
      }
    }
  }
}
