import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The accent is Crumpet's Sea salt, written as plain colour values in a few
// stylesheets. Words set on it must stay readable from a couch: WCAG's 4.5:1
// for text, worked out with WCAG's own formula from the values in the files.
const read = (path: string): string => readFileSync(join(__dirname, '..', path), 'utf8');
const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};
const contrast = (a: string, b: string): number => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Every "background: #xxxxxx; color: #yyyyyy" pair in a stylesheet, with white written out. */
const pairs = (css: string): [string, string][] =>
  [...css.matchAll(/background: (#[0-9a-f]{3,6}); color: (#[0-9a-f]{3,6})/gi)].map((m) => {
    const whole = (c: string): string => (c.length === 4 ? `#${[...c.slice(1)].map((d) => d + d).join('')}` : c);
    return [whole(m[1] as string), whole(m[2] as string)];
  });

describe('the accent', () => {
  it('is worked out as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
  it("is Sea salt in Crumpet Browser's own screens, with words on it that can be read", () => {
    const chrome = read('src/chrome/chrome.html');
    const accent = /--accent: (#[0-9a-f]{6});/.exec(chrome)?.[1] ?? '';
    const ink = /--accent-ink: (#[0-9a-f]{6});/.exec(chrome)?.[1] ?? '';
    expect(accent).toBe('#5fd0d8');
    expect(contrast(accent, ink)).toBeGreaterThanOrEqual(4.5);
  });
  it('has readable words wherever a stylesheet sets words on a colour of its own', () => {
    for (const file of ['src/chrome/chrome.html', 'src/shared/phone.ts', 'src/layer/ui/overlay.ts']) {
      const found = pairs(read(file));
      for (const [background, color] of found)
        expect(contrast(background, color), `${file}: ${color} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(pairs(read('src/shared/phone.ts')).length).toBeGreaterThan(0);
  });
  it('is the same on the website, in its dark look and its light one', () => {
    const site = read('site/style.css');
    const found = [...site.matchAll(/--accent: (#[0-9a-f]{6});\s+--accent-ink: (#[0-9a-f]{6});/g)];
    expect(found.map((m) => m[1])).toEqual(['#5fd0d8', '#066870']);
    for (const m of found) expect(contrast(m[1] as string, m[2] as string)).toBeGreaterThanOrEqual(4.5);
  });
  it('has left none of the colour it replaced behind', () => {
    for (const file of [
      'src/chrome/chrome.html',
      'src/shared/phone.ts',
      'src/layer/ui/overlay.ts',
      'src/main/navigation.ts',
      'site/style.css',
    ])
      expect(read(file)).not.toMatch(/#5fd6c4|#5ed6c5|#0f8f7e|#0f766e/i);
  });
});
