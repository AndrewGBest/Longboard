// Writes dist/THIRD-PARTY-NOTICES.md: every library that goes into a package
// of Crumpet Browser, with its version, its licence and the licence text its
// own folder carries. Most of these licences ask for exactly that: that the
// text travels with the copies. The list is the production tree in
// package-lock.json (what `npm ci --omit=dev` would install), which is what
// the packager puts beside the program or the build bundles into it.
//
// It stops the build when a library says nothing at all about its licence
// (no licence file and no "license" in its package.json): that is a library
// nobody has looked at, and Hard rule 1 wants each one's licence recorded.
//
// Run by `npm run build`, after dist/ has been made.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
const own = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/** The licence a package.json states, in the three shapes that have been in use. */
function statedLicence(pkg) {
  const one = (l) => (typeof l === 'string' ? l : l && typeof l.type === 'string' ? l.type : '');
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map(one).filter(Boolean).join(' OR ');
  return one(pkg.license);
}

/** The files in a package's folder that hold its licence or notices, by the names in common use. */
function licenceFiles(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((f) => f.isFile() && /^(licen[sc]e|copying|notice|unlicense)([.-].*)?$/i.test(f.name))
    .map((f) => f.name)
    .sort();
}

const entries = new Map();
const problems = [];
for (const [path, meta] of Object.entries(lock.packages)) {
  // "" is Crumpet Browser itself; a package marked dev is used to build and test, and is not shipped.
  if (!path || meta.dev) continue;
  const folder = join(root, path);
  if (!existsSync(folder)) {
    // Made for another system or processor, and so not installed here nor packaged from here.
    if (meta.optional) continue;
    problems.push(`${path}: in package-lock.json but not installed; run npm ci first`);
    continue;
  }
  const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const licence = statedLicence(pkg);
  const texts = licenceFiles(folder).map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8').trim() }));
  if (!licence && !texts.length) {
    problems.push(`${pkg.name}@${pkg.version}: no licence file and no "license" in its package.json`);
    continue;
  }
  const source = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? pkg.homepage ?? '');
  // The same version installed in two places is one entry.
  entries.set(`${pkg.name}@${pkg.version}`, { name: pkg.name, version: pkg.version, licence, texts, source });
}

if (problems.length) {
  console.error('Third-party notices could not be written:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

const list = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
// A fence longer than any run of backticks in the text, so a licence that quotes code cannot end it early.
const fenced = (text) => {
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return `${fence}text\n${text}\n${fence}`;
};
const out = [
  '# Third-party notices',
  '',
  `${own.build.productName} ${own.version} is licensed under ${own.license}; its own licence is the file LICENSE beside this one.`,
  'It is built on Electron and Chromium, whose licences are the files LICENSE.electron.txt and',
  'LICENSES.chromium.html beside this one, and it includes the libraries listed below, each under',
  'its own licence. Nothing here is an endorsement of Crumpet Browser by any of their authors.',
  '',
  'Not included in any package, and so not listed: the filter lists and the lists of harmful',
  'sites, which each copy downloads from their publishers, and the Widevine component, which the',
  'engine downloads from Google.',
  '',
  `This file is written by scripts/notices.mjs from package-lock.json: ${list.length} libraries.`,
  '',
  '| Library | Version | Licence |',
  '|---|---|---|',
  ...list.map((e) => `| ${e.name} | ${e.version} | ${e.licence || 'see its text below'} |`),
  '',
  ...list.flatMap((e) => [
    `## ${e.name} ${e.version}`,
    '',
    `Licence: ${e.licence || 'as in the text below'}${e.source ? `. Source: ${e.source}` : ''}`,
    '',
    ...(e.texts.length
      ? e.texts.flatMap((t) => [`${t.name}:`, '', fenced(t.text), ''])
      : ['Its folder carries no licence file; the licence above is what its package.json states.', '']),
  ]),
].join('\n');

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'THIRD-PARTY-NOTICES.md'), out);
console.log(`\n  dist/THIRD-PARTY-NOTICES.md  ${list.length} libraries, ${(out.length / 1024).toFixed(1)}kb`);
