import { describe, expect, it } from 'vitest';
import { entryPath } from '../src/main/unpack';

describe("an archive's files stay in its own folder", () => {
  const home = '/data/Extensions/abc/.new-1';
  it('puts ordinary names inside it', () => {
    expect(entryPath(home, 'manifest.json')).toBe(`${home}/manifest.json`);
    expect(entryPath(home, 'js/a/b.js')).toBe(`${home}/js/a/b.js`);
    expect(entryPath(home, './icons/x.png')).toBe(`${home}/icons/x.png`);
    expect(entryPath(home, 'a/../b.js')).toBe(`${home}/b.js`);
  });
  it('refuses a name that leaves it, however written', () => {
    for (const name of ['../x.js', '../../.bashrc', '/etc/passwd', 'a/../../x', '..', '.', '', 'a\0b'])
      expect(entryPath(home, name), name).toBeNull();
  });
  it('refuses a neighbouring folder whose name starts the same', () => {
    expect(entryPath(home, '../.new-1-evil/x.js')).toBeNull();
  });
});
