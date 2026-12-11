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
