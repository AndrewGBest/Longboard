// Mechanical enforcement of the Hard rules in CLAUDE.md, run by `npm run
// check`. It looks at every file git knows about, by name and by matching
// source text. This catches the obvious slips; it does not replace reading
// the rules.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const problems = [];
const fail = (rule, file, why) => problems.push(`rule ${rule}: ${file}: ${why}`);

// Rule 1: no binaries or fonts that could be someone else's, no CDM.
const BANNED_EXT = new Set([
  '.so',
  '.dll',
  '.dylib',
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
  '.mp4',
  '.webm',
  '.mp3',
  '.wav',
  '.har',
  '.crx',
]);
// Rule 10: nothing captured from a session.
const BANNED_NAMES = /(^|\/)(cookies?(\.txt|\.json|\.sqlite)?|Login Data|Local State|spike-report\.json)$/i;

const TEXT_EXT = new Set(['.ts', '.mjs', '.js', '.json', '.css', '.html', '.yml', '.yaml']);
const SELF = 'scripts/check-rules.mjs';
// Rule 3: the one module that may word an identity or set one on a view. It
// holds the honest identity and the two measured exceptions.
const IDENTITY_MODULE = 'src/main/useragent.ts';

// Each check is [rule, pattern, what a match means]. A file fails a check
// when the pattern matches anywhere in its text, comments included.
const CODE_CHECKS = [
  // Rule 2
  [
    2,
    /libwidevine|widevinecdm|content_decryption_module|pywidevine|license_?server|getLicense|keyStatuses|MediaKeySession\b.*\.update/i,
    'touches the CDM or licence exchange',
  ],
  // Rule 3
  [
    3,
    /SMART-TV|Smart-TV|SmartTV|Tizen|Web0S|webOS|BRAVIA|AFT[A-Z]|Android TV|PlayStation|Xbox|Windows NT|Macintosh|CrOS/,
    'looks like a spoofed device or OS identity',
  ],
  // Rule 3: the TV engine may be named in the identity module and nowhere else.
  [3, /Cobalt\/|Starboard\//, 'names the TV engine outside the one module that may'],
  // Rule 3: what a view says it is, is decided in one module (IDENTITY_MODULE above).
  [3, /setUserAgent\(|userAgent:\s|User-Agent/, 'sets a user agent outside the one module that may'],
  // Rule 3: the other ways of saying what a browser is. None is used anywhere; the identity module sets only the user agent.
  [
    3,
    /setUserAgentOverride|userAgentMetadata|Sec-CH-UA|defineProperty\(\s*navigator|navigator\.__defineGetter__/i,
    "changes what the browser says it is by a way other than the identity module's user agent",
  ],
  // Rule 5: blocking refuses requests; it never skips advertising inside a stream.
  [5, /skipAd|sponsorblock/i, 'skips advertising inside a video'],
  // Rule 12
  [12, /sentry|google-analytics|gtag\(|posthog|mixpanel|crashReporter\.start/i, 'telemetry or crash upload'],
  // Rule 13
  [
    13,
    /contextIsolation:\s*false|sandbox:\s*false|nodeIntegration:\s*true|webSecurity:\s*false|exposeInMainWorld|allowRunningInsecureContent|certificate-error|setCertificateVerifyProc|ignore-certificate-errors|appendSwitch\(\s*['"]no-sandbox/,
    'weakens the shell sandbox',
  ],
];

for (const file of files) {
  const ext = extname(file).toLowerCase();
  if (BANNED_EXT.has(ext)) fail(1, file, `binary or font file type ${ext} is not allowed in the repo`);
  if (BANNED_NAMES.test(file)) fail(10, file, 'looks like session data');
  if (file === SELF || file.startsWith('docs/') || file.endsWith('.md') || file === 'package-lock.json') continue;
  if (!TEXT_EXT.has(ext)) continue;
  const inTests = file.startsWith('test/');
  const text = readFileSync(file, 'utf8');
  for (const [rule, pattern, why] of CODE_CHECKS) {
    // Tests may name forbidden things in order to assert they are rejected.
    if (inTests && rule !== 13) continue;
    // The one module that may say what a view is. It is still held to the
    // other rule-3 check: no other maker's device, system or browser is named in it.
    if (file === IDENTITY_MODULE && (pattern.source.startsWith('setUserAgent') || pattern.source.startsWith('Cobalt')))
      continue;
    // The words for a browser on a TV: once, in that module, as a named constant (rule 3's second measured use).
    const own =
      file === IDENTITY_MODULE && pattern.source.startsWith('SMART-TV')
        ? text.replace("TV_BROWSER_WORDS = 'Smart-TV'", '')
        : text;
    const m = pattern.exec(own);
    if (m) fail(rule, file, `${why} (matched "${m[0]}")`);
  }
}

// Rule 5: requests are refused in one module only, and that module
// does nothing but refuse. The ready-made Electron wrapper of the filtering
// library also injects scripts, styles and headers, so it is never used.
const FILTER_MODULE = 'src/main/adblock.ts';
for (const file of files) {
  if (file === SELF || file.startsWith('docs/') || file.endsWith('.md') || file.startsWith('test/')) continue;
  if (!TEXT_EXT.has(extname(file).toLowerCase())) continue;
  const text = readFileSync(file, 'utf8');
  if (/adblocker-electron|adblocker-webextension|adblocker-puppeteer|adblocker-playwright/.test(text))
    fail(5, file, 'uses a filtering wrapper that changes pages, not only the request matcher');
  if (file === 'package-lock.json') continue;
  if (file !== FILTER_MODULE && /onBeforeRequest|@ghostery\/adblocker/.test(text) && file !== 'package.json')
    fail(5, file, 'filters requests outside the ad-blocking module');
  if (file === FILTER_MODULE) {
    // Crumpet Browser's own blocking only refuses. Since Andrew's word of 2026-12-03 (the last sentences of
    // rule 5) the handler may also pass on one thing: the address an extension the person added
    // sends a request to by its own rules. That is one line, in exactly this form; anything else
    // here that sends a request elsewhere, or touches headers or pages, still fails.
    const passedOn = 'callback({ redirectURL: answer.redirect })';
    const m =
      /redirectURL|responseHeaders|requestHeaders|insertCSS|executeJavaScript|getCosmeticsFilters|load(Cosmetic|GenericCosmetics|CSP)Filters:\s*true|enableHtmlFiltering:\s*true|loadExtendedSelectors:\s*true/.exec(
        text.replace(passedOn, ''),
      );
    if (m) fail(5, file, `the request filter does more than refuse requests (matched "${m[0]}")`);
  }
}

// Rule 3: a profile says "tv" or "tv-browser" and nothing more. The format has no key that carries an identity.
{
  const format = readFileSync('src/shared/profile.ts', 'utf8');
  if (/userAgent|user_agent|['"]identity['"]/.test(format))
    fail(3, 'src/shared/profile.ts', 'the profile format must not carry a user agent or an identity of its own');
  if (!/view\['device'\] !== 'tv' && view\['device'\] !== 'tv-browser'\)\s*bad/.test(format))
    fail(3, 'src/shared/profile.ts', '"view.device" must be checked to be exactly "tv" or "tv-browser"');
}

// Rule 6: branding.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
for (const [key, val] of Object.entries({
  name: pkg.name,
  productName: pkg.build?.productName,
  appId: pkg.build?.appId,
  artifactName: pkg.build?.artifactName,
})) {
  if (
    typeof val === 'string' &&
    /prime|amazon|amzn|fire\s?tv|netflix|youtube|google|disney|hulu|chrome|firefox|safari/i.test(val)
  ) {
    fail(6, 'package.json', `${key} contains a trademark: "${val}"`);
  }
}

// Rules 7 and 8: built-in profiles are data, and their selectors need
// evidence. Each must name an outline file that is there, and must not carry
// scripts. (That the format refuses unknown keys, and that every selector
// matches the outline, is checked by the unit tests.)
for (const file of files.filter((f) => /^profiles\/[^/]+\/profile\.json$/.test(f))) {
  const p = JSON.parse(readFileSync(file, 'utf8'));
  if ('scripts' in p) fail(7, file, 'a version 1 profile cannot contain scripts');
  const outline = p.evidence?.outline;
  const folder = file.slice(0, file.lastIndexOf('/'));
  if (typeof outline !== 'string' || !files.includes(`${folder}/${outline}`))
    fail(8, file, 'names no outline file that is in the repository');
  else {
    const lines = readFileSync(`${folder}/${outline}`, 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('#'));
    // An outline line is one token: free text, which would have spaces, cannot be in one.
    if (lines.some((l) => l.trim().includes(' ')))
      fail(8, `${folder}/${outline}`, 'has a line with a space in it: outlines hold structure only');
    if (lines.length === 0) fail(8, `${folder}/${outline}`, 'is empty');
  }
}
// Rule 8: there is no second home for site selectors.
for (const file of files) {
  if (/(^|\/)adapters\//.test(file)) fail(8, file, 'site selectors live in profiles/, with their outline');
}

if (problems.length) {
  console.error(`Hard-rule check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Hard-rule check passed (${files.length} files).`);
