import { existsSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  isNewer,
  packageFor,
  parseRelease,
  parseUpdateState,
  updateDue,
  UPDATE_EVERY_MS,
  updateMode,
  updateWords,
  versionNumbers,
  attestationsAddress,
  buildRecordsFor,
  BUILD_RECORD,
  releaseSigner,
} from '../src/shared/update';
import { fileDigest, keepOld, oldOf, partOf, saveStream, Updater } from '../src/main/update';
import { parseConfig } from '../src/shared/config';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const feed = (version: string, body: string, extra: Record<string, unknown> = {}) => ({
  tag_name: `v${version}`,
  assets: [
    {
      name: 'Crumpet-Browser-x86_64.AppImage',
      browser_download_url:
        'https://github.com/OnCrumpet/Crumpet-Browser/releases/download/v9/Crumpet-Browser-x86_64.AppImage',
      size: body.length,
      digest: `sha256:${sha(body)}`,
    },
    {
      name: 'Crumpet-Browser-x64.tar.gz',
      browser_download_url:
        'https://github.com/OnCrumpet/Crumpet-Browser/releases/download/v9/Crumpet-Browser-x64.tar.gz',
      size: 10,
    },
  ],
  ...extra,
});

describe('versions', () => {
  it('are three numbers, and a later one is newer', () => {
    expect(versionNumbers('v1.20.3')).toEqual([1, 20, 3]);
    expect(isNewer('1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('v2.0.0', '1.99.99')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('0.9.0', '1.0.0')).toBe(false);
  });
  it('anything else is never newer', () => {
    for (const bad of ['1.0', '1.0.0-beta.1', 'latest', '', null, 5, '1.0.0; rm -rf']) {
      expect(versionNumbers(bad)).toBeNull();
      expect(isNewer(bad, '0.0.1')).toBe(false);
    }
  });
});

describe('the release feed', () => {
  it('is read for its version and its files, with the checksum each states', () => {
    const release = parseRelease(feed('1.2.0', 'new'), ['github.com'])!;
    expect(release.version).toBe('1.2.0');
    expect(packageFor(release, 'x64')).toEqual({
      name: 'Crumpet-Browser-x86_64.AppImage',
      url: expect.stringContaining('https://github.com/'),
      size: 3,
      sha256: sha('new'),
    });
    expect(release.assets[1]!.sha256).toBeNull();
    expect(packageFor(release, 'arm64')).toBeNull();
  });
  it('drafts, pre-releases and nonsense are not releases', () => {
    expect(parseRelease(feed('1.2.0', 'x', { draft: true }), ['github.com'])).toBeNull();
    expect(parseRelease(feed('1.2.0', 'x', { prerelease: true }), ['github.com'])).toBeNull();
    for (const bad of [null, 5, 'x', {}, { tag_name: 'nightly' }]) expect(parseRelease(bad, ['github.com'])).toBeNull();
  });
  it('a file is taken only from where releases live, over https', () => {
    const at = (url: string) =>
      parseRelease(
        {
          tag_name: 'v2.0.0',
          assets: [{ name: 'Crumpet-Browser-x86_64.AppImage', browser_download_url: url, size: 5 }],
        },
        ['github.com'],
      )!.assets.length;
    expect(at('https://github.com/a/b/releases/download/v2/x')).toBe(1);
    for (const url of [
      'http://github.com/a',
      'https://github.com.evil.test/a',
      'https://evil.test/a',
      'file:///tmp/a',
      'nonsense',
    ])
      expect(at(url)).toBe(0);
  });
  it('is asked once a day', () => {
    expect(updateDue(undefined, 5)).toBe(true);
    expect(updateDue(1000, 1000 + UPDATE_EVERY_MS - 1)).toBe(false);
    expect(updateDue(1000, 1000 + UPDATE_EVERY_MS)).toBe(true);
  });
});

describe('the setting', () => {
  it('is to install unless told otherwise', () => {
    expect(updateMode(undefined)).toBe('install');
    expect(updateMode('tell')).toBe('tell');
    expect(updateMode('off')).toBe('off');
    expect(parseConfig({ updates: 'off' }).config.updates).toBe('off');
    expect(parseConfig({ updates: 'sometimes' }).problems.length).toBe(1);
  });
  it('is said in plain words', () => {
    expect(updateWords('1.0.0', { installed: '1.1.0' }, 'install')).toMatch(/1\.1\.0 is in place/);
    expect(updateWords('1.1.0', { installed: '1.1.0', checkedAt: 0 }, 'install')).toMatch(/^Up to date/);
    expect(updateWords('1.0.0', { available: '1.1.0' }, 'tell')).toMatch(/1\.1\.0 is out/);
    expect(updateWords('1.0.0', {}, 'off')).toBe('New versions are not looked for.');
    expect(parseUpdateState({ installed: 'x', available: '2.0.0', checkedAt: 'now' })).toEqual({ available: '2.0.0' });
  });
});

describe('installing a new version', () => {
  const make = (
    release: unknown,
    arrives: string,
    opts: { target?: boolean; current?: string; proof?: Error; onDisk?: string } = {},
  ) => {
    const folder = mkdtempSync(join(tmpdir(), 'longboard-update-'));
    const target = join(folder, 'Crumpet Browser.AppImage');
    writeFileSync(target, 'old');
    const notes: string[] = [];
    const proved: string[] = [];
    let asked = 0;
    const updater = new Updater({
      current: opts.current ?? '1.0.0',
      feed: 'https://feed.example/latest',
      hosts: ['github.com'],
      folder: join(folder, 'data'),
      target: opts.target === false ? null : target,
      arch: 'x64',
      fetchJson: async () => {
        asked += 1;
        if (release instanceof Error) throw release;
        return release;
      },
      download: async (_url, to) => {
        writeFileSync(to, opts.onDisk ?? arrives);
        return { size: arrives.length, sha256: sha(arrives) };
      },
      prove: async (file, version) => {
        proved.push(`${file.name} ${file.sha256.slice(0, 8)} ${version}`);
        if (opts.proof) throw opts.proof;
      },
      now: () => 1_000_000,
      note: (l) => notes.push(l),
    });
    return { updater, folder, target, notes, proved, asked: () => asked };
  };
  it('puts a newer package that matches its checksum in place, and keeps the one it replaced as .old', async () => {
    const t = make(feed('1.1.0', 'the new one'), 'the new one');
    expect(await t.updater.check(true)).toEqual({ checkedAt: 1_000_000, installed: '1.1.0' });
    expect(readFileSync(t.target, 'utf8')).toBe('the new one');
    expect(statSync(t.target).mode & 0o111).toBe(0o111);
    expect(readdirSync(t.folder).sort()).toEqual(['Crumpet Browser.AppImage', 'Crumpet Browser.AppImage.old', 'data']);
    expect(readFileSync(oldOf(t.target), 'utf8')).toBe('old');
    // Not asked again until tomorrow, and not fetched twice.
    await t.updater.check(true);
    expect(t.asked()).toBe(1);
    expect((await t.updater.check(true, true)).installed).toBe('1.1.0');
  });
  it('goes by the file as it is on the disk, not by what was counted on its way there', async () => {
    // The stream had the right bytes; what reached the disk is short.
    const t = make(feed('1.1.0', 'the new one'), 'the new one', { onDisk: 'the new' });
    expect(await t.updater.check(true)).toEqual({ checkedAt: 1_000_000, available: '1.1.0' });
    expect(readFileSync(t.target, 'utf8')).toBe('old');
    expect(readdirSync(t.folder).sort()).toEqual(['Crumpet Browser.AppImage', 'data']);
    expect(t.proved).toHaveLength(0);
    expect(t.notes.join()).toMatch(/is not the one the release describes/);
  });
  it('clears away a download that was cut off, whenever it looks', async () => {
    const t = make(feed('1.0.0', 'n'), 'n');
    writeFileSync(partOf(t.target), 'half of som');
    await t.updater.check(true);
    expect(readdirSync(t.folder).sort()).toEqual(['Crumpet Browser.AppImage', 'data']);
  });
  it('replaces an older .old, and one kept twice is still the copy before the last', async () => {
    const t = make(feed('1.1.0', 'the new one'), 'the new one');
    writeFileSync(oldOf(t.target), 'older still');
    await t.updater.check(true);
    expect(readFileSync(oldOf(t.target), 'utf8')).toBe('old');
  });
  it('asks for the build proof of the file that arrived, and leaves the copy in use alone when it fails', async () => {
    const good = make(feed('1.1.0', 'the new one'), 'the new one');
    await good.updater.check(true);
    expect(good.proved).toHaveLength(1);
    expect(good.proved[0]).toMatch(/ 1\.1\.0$/);
    const t = make(feed('1.1.0', 'the new one'), 'the new one', { proof: new Error('GitHub has no build record') });
    expect(await t.updater.check(true)).toEqual({ checkedAt: 1_000_000, available: '1.1.0' });
    expect(readFileSync(t.target, 'utf8')).toBe('old');
    expect(readdirSync(t.folder).sort()).toEqual(['Crumpet Browser.AppImage', 'data']);
    expect(t.notes.join()).toMatch(/could not be installed \(Error: GitHub has no build record/);
  });
  it('leaves the copy in use alone when what arrives is not what the release describes', async () => {
    const t = make(feed('1.1.0', 'the new one'), 'something else');
    expect(await t.updater.check(true)).toEqual({ checkedAt: 1_000_000, available: '1.1.0' });
    expect(readFileSync(t.target, 'utf8')).toBe('old');
    expect(readdirSync(t.folder).sort()).toEqual(['Crumpet Browser.AppImage', 'data']);
    expect(t.notes.join()).toMatch(/could not be installed/);
  });
  it('does not install without a stated checksum, when only telling, or when it is not an AppImage', async () => {
    const noSum = feed('1.1.0', 'n');
    delete (noSum.assets[0] as Record<string, unknown>)['digest'];
    for (const t of [make(noSum, 'n'), make(feed('1.1.0', 'n'), 'n', { target: false })]) {
      expect((await t.updater.check(true)).available).toBe('1.1.0');
      expect(readFileSync(t.target, 'utf8')).toBe('old');
    }
    const telling = make(feed('1.1.0', 'n'), 'n');
    expect(await telling.updater.check(false)).toEqual({ checkedAt: 1_000_000, available: '1.1.0' });
    expect(readFileSync(telling.target, 'utf8')).toBe('old');
  });
  it('does nothing for the same or an older release, and survives a feed that cannot be read', async () => {
    for (const t of [
      make(feed('1.0.0', 'n'), 'n'),
      make(feed('0.9.0', 'n'), 'n'),
      make(new Error('offline'), 'n'),
      make({ message: 'Not Found' }, 'n'),
    ]) {
      expect(await t.updater.check(true)).toEqual({ checkedAt: 1_000_000 });
      expect(readFileSync(t.target, 'utf8')).toBe('old');
    }
  });
});

describe('writing a package to the disk', () => {
  const stream = (parts: (string | Error)[]): ReadableStream<Uint8Array> =>
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const part = parts.shift();
        if (part === undefined) controller.close();
        else if (part instanceof Error) controller.error(part);
        else controller.enqueue(new TextEncoder().encode(part));
      },
    });
  const folder = (): string => mkdtempSync(join(tmpdir(), 'longboard-save-'));
  it("writes what arrives and says its size and checksum, which are the file's", async () => {
    const to = join(folder(), 'package');
    expect(await saveStream(stream(['one ', 'two ', 'three']), to, 100)).toEqual({
      size: 13,
      sha256: sha('one two three'),
    });
    expect(readFileSync(to, 'utf8')).toBe('one two three');
    expect(await fileDigest(to)).toEqual({ size: 13, sha256: sha('one two three') });
    expect(statSync(to).mode & 0o777).toBe(0o600);
  });
  it('gives up, with an error and not a wait, past the size stated or when the connection fails', async () => {
    await expect(saveStream(stream(['one ', 'two ', 'three']), join(folder(), 'a'), 6)).rejects.toThrow(/larger/);
    await expect(saveStream(stream(['one ', new Error('cut off')]), join(folder(), 'b'), 100)).rejects.toThrow(
      /cut off/,
    );
  });
  it('never writes into a file or a link that is already there', async () => {
    const dir = folder();
    writeFileSync(join(dir, 'theirs'), 'theirs');
    symlinkSync(join(dir, 'theirs'), join(dir, 'link'));
    for (const name of ['theirs', 'link'])
      await expect(saveStream(stream(['mine']), join(dir, name), 100)).rejects.toThrow(/EEXIST/);
    expect(readFileSync(join(dir, 'theirs'), 'utf8')).toBe('theirs');
  });
  it('says so when the file cannot be read back', async () => {
    await expect(fileDigest(join(folder(), 'not there'))).rejects.toThrow(/ENOENT/);
  });
  it('keeps the copy in use under a second name, and says when it cannot', () => {
    const dir = folder();
    writeFileSync(join(dir, 'app'), 'in use');
    expect(keepOld(join(dir, 'app'))).toBe(true);
    expect(readFileSync(join(dir, 'app.old'), 'utf8')).toBe('in use');
    expect(keepOld(join(dir, 'missing'))).toBe(false);
    expect(existsSync(join(dir, 'missing.old'))).toBe(false);
  });
});

describe('the build proof', () => {
  const statement = (over: Record<string, unknown> = {}) => ({
    _type: 'https://in-toto.io/Statement/v1',
    predicateType: BUILD_RECORD,
    subject: [
      { name: 'Crumpet-Browser-x86_64.AppImage', digest: { sha256: 'ab'.repeat(32) } },
      { name: 'Crumpet-Browser-x64.tar.gz', digest: { sha256: 'cd'.repeat(32) } },
    ],
    ...over,
  });
  const bundle = (st: unknown, payloadType = 'application/vnd.in-toto+json') => ({
    bundle: { dsseEnvelope: { payloadType, payload: Buffer.from(JSON.stringify(st)).toString('base64') } },
  });

  it('keeps only build records naming this file with this checksum', () => {
    const answer = {
      attestations: [
        bundle(statement()),
        bundle(statement({ predicateType: 'https://in-toto.io/attestation/release/v0.2' })),
        bundle(statement(), 'text/plain'),
        { bundle: { dsseEnvelope: { payloadType: 'application/vnd.in-toto+json', payload: 'not base64 json' } } },
        null,
      ],
    };
    expect(buildRecordsFor(answer, 'Crumpet-Browser-x86_64.AppImage', 'ab'.repeat(32))).toHaveLength(1);
    expect(buildRecordsFor(answer, 'Crumpet-Browser-x86_64.AppImage', 'cd'.repeat(32))).toEqual([]);
    expect(buildRecordsFor(answer, 'Crumpet-Browser-arm64.AppImage', 'ab'.repeat(32))).toEqual([]);
    expect(buildRecordsFor({ message: 'Not Found' }, 'x', 'y')).toEqual([]);
    expect(buildRecordsFor(null, 'x', 'y')).toEqual([]);
  });

  it("accepts as signer only the release workflow at that version's tag", () => {
    const signer = new RegExp(releaseSigner('0.3.34'));
    expect(
      signer.test('https://github.com/OnCrumpet/Crumpet-Browser/.github/workflows/release.yml@refs/tags/v0.3.34'),
    ).toBe(true);
    for (const other of [
      'https://github.com/OnCrumpet/Crumpet-Browser/.github/workflows/release.yml@refs/tags/v0.3.33',
      'https://github.com/OnCrumpet/Crumpet-Browser/.github/workflows/build.yml@refs/tags/v0.3.34',
      'https://github.com/OnCrumpet/Crumpet-Browser/.github/workflows/release.yml@refs/heads/main',
      'https://github.com/Someone/Crumpet-Browser/.github/workflows/release.yml@refs/tags/v0.3.34',
      'https://github.com/OnCrumpet/Crumpet-Store/.github/workflows/release.yml@refs/tags/v0.3.34',
      'https://github.com/OnCrumpet/Crumpet-Browser-Profiles/.github/workflows/release.yml@refs/tags/v0.3.34',
      // Where it was before it moved: nothing is built there any more.
      'https://github.com/AndrewGBest/Longboard/.github/workflows/release.yml@refs/tags/v0.3.34',
      'https://github.com/OnCrumpet/Crumpet-Browser/.github/workflows/release.yml@refs/tags/v0.3.345',
      'https://githubXcom/OnCrumpet/Crumpet-Browser/.github/workflows/release.yml@refs/tags/v0.3.34',
    ])
      expect(signer.test(other), other).toBe(false);
    expect(() => releaseSigner('0.3.34; rm')).toThrow();
    expect(attestationsAddress('ab'.repeat(32))).toBe(
      `https://api.github.com/repos/OnCrumpet/Crumpet-Browser/attestations/sha256:${'ab'.repeat(32)}`,
    );
  });
});
