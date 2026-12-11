import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT } from '../src/shared/product';

// The name is written twice: in src/shared/product.ts for the program, and in
// package.json for the engine and the packager. A rename that changes one and
// not the other leaves the engine's token in the user agent, or desktop
// entries that belong to no installed program.
describe('what the program is called', () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as {
    name: string;
    desktopName: string;
    build: { appId: string; productName: string };
  };
  it('is the same in package.json as in the program', () => {
    expect(pkg.name).toBe(PRODUCT.packageName);
    expect(pkg.build.appId).toBe(PRODUCT.appId);
    expect(pkg.desktopName).toBe(`${PRODUCT.appId}.desktop`);
    expect(pkg.build.productName).toBe(PRODUCT.name);
  });
  it('has a name for the user agent that is one word, made of the name people see', () => {
    expect(PRODUCT.agent).toMatch(/^[A-Za-z0-9]+$/);
    expect(PRODUCT.agent).toBe(PRODUCT.name.replace(/\s+/g, ''));
  });
});

// GPL-3.0 and the libraries' own licences ask that their texts travel with
// every copy. The packager only puts beside the program what package.json
// tells it to.
describe('what a package carries beside the program', () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as {
    scripts: { build: string };
    build: { extraFiles: { from: string; to: string }[] };
  };
  it("is Crumpet Browser's own licence and the notices for the libraries in it, at the top", () => {
    expect(pkg.build.extraFiles).toContainEqual({ from: 'LICENSE', to: 'LICENSE' });
    expect(pkg.build.extraFiles).toContainEqual({
      from: 'dist/THIRD-PARTY-NOTICES.md',
      to: 'THIRD-PARTY-NOTICES.md',
    });
  });
  it('has the notices written by every build, so they are never those of an older one', () => {
    expect(pkg.scripts.build).toMatch(/scripts\/build\.mjs && node scripts\/notices\.mjs$/);
  });
});
