// The extension survey: adds each extension on a list from the Chrome Web
// Store through Crumpet Browser's own screens, as a person would, then looks at
// what works. Always with --automation, each in a data folder of its own
// that is deleted after. Nothing is signed in to and nothing is bought.
//
//   xvfb-run -a node test/scorecard/extensions.mjs [id ...]
//
// For each: whether it was fetched and added, what the question said it
// cannot do here, whether its worker is running, which `chrome.*` parts its
// code names that it is not given, whether its button shows in the menu,
// and whether its panel opens beside the page with something in it.
// A line of JSON per extension goes to standard output; pictures of the
// panels go to the folder named by OUT (default: the system's temp folder).
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, root, sleep } from '../e2e/harness.mjs';

const list = JSON.parse(readFileSync(join(root, 'test/scorecard/extension-list.json'), 'utf8'));
const wanted = process.argv.slice(2);
const out = process.env.OUT ?? mkdtempSync(join(tmpdir(), 'longboard-ext-survey-'));

/** Every `chrome.name` or `browser.name` an extension's own code mentions. */
function namespacesUsed(dir) {
  const found = new Set();
  let bytes = 0;
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (/\.(js|mjs)$/.test(name) && s.size < 8_000_000 && (bytes += s.size) < 60_000_000)
        for (const m of readFileSync(p, 'utf8').matchAll(/\b(?:chrome|browser)\.([a-z][A-Za-z]{2,30})\b/g))
          found.add(m[1]);
    }
  };
  walk(dir);
  return found;
}
/** The names Chrome really has for extensions: anything else found by the search above is not an interface. */
const REAL = new Set(
  'action alarms bookmarks browserAction browsingData commands contentSettings contextMenus cookies debugger declarativeContent declarativeNetRequest desktopCapture devtools dns downloads extension fontSettings history i18n identity idle management nativeMessaging notifications offscreen omnibox pageAction pageCapture permissions power privacy proxy runtime scripting search sessions sidePanel storage system tabCapture tabGroups tabs topSites tts userScripts webNavigation webRequest windows'.split(
    ' ',
  ),
);

async function targetsOf(app) {
  const port = readFileSync(join(app.userData, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
}
async function evalIn(target, expression) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = bad)));
  const answer = new Promise((ok) => {
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id === 1) ok(d.result?.result?.value);
    };
  });
  ws.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true, awaitPromise: true },
    }),
  );
  const value = await Promise.race([answer, sleep(5000)]);
  ws.close();
  return value;
}

async function survey({ id, expect }) {
  const data = mkdtempSync(join(tmpdir(), 'longboard-ext-'));
  const r = {
    id,
    expect,
    name: null,
    version: null,
    added: false,
    cannot: [],
    worker: null,
    missing: [],
    button: false,
    panel: null,
    errors: [],
  };
  let app = await launch({
    url: `https://chromewebstore.google.com/detail/${id}`,
    keep: data,
    sandbox: true,
    width: 1280,
    height: 720,
  });
  try {
    const page = await app.view((u) => u.includes('chromewebstore.google.com'), 100);
    const chrome = await app.chrome();
    if (!page) throw new Error('the store page did not open');
    await sleep(4000);
    await page.press('ContextMenu', 600);
    const reach = async (want) => {
      for (let i = 0; i < 40 && (await chrome.focused()) !== want; i++) await chrome.press('ArrowDown', 80);
      return (await chrome.focused()) === want;
    };
    if (!(await reach('menu-site'))) throw new Error('the menu did not open');
    await chrome.press('Enter', 400);
    if (!(await reach('menu-add-extension'))) throw new Error('"Add this extension" was not offered');
    await chrome.press('Enter', 400);
    for (let i = 0; i < 120 && !(await chrome.evaluate('!!document.getElementById("prompt-allow")')); i++)
      await sleep(500);
    const words = await chrome.evaluate('[...document.querySelectorAll("p")].map((p) => p.textContent)');
    if (!(await chrome.evaluate('!!document.getElementById("prompt-allow")')))
      throw new Error('it could not be fetched');
    const title = /^(.*) \(version ([^)]+)\)$/.exec(words.find((w) => / \(version /.test(w)) ?? '');
    r.name = title?.[1] ?? null;
    r.version = title?.[2] ?? null;
    r.cannot = await chrome.evaluate('[...document.querySelectorAll("p.warn")].map((p) => p.textContent.slice(0, 60))');
    await sleep(900);
    await reach('prompt-allow');
    await chrome.press('Enter', 3000);
    r.added = readdirSync(join(data, 'Extensions')).includes(id);
  } catch (err) {
    r.errors.push(String(err.message ?? err).slice(0, 160));
  }
  r.errors.push(
    ...app.log
      .split('\n')
      .filter((l) => /\[longboard\] extension/.test(l))
      .map((l) => l.slice(0, 200)),
  );
  await app.close();
  if (r.added) {
    // A second start, as on any later day: the extension is loaded from disk and a plain page is opened.
    app = await launch({ url: 'https://example.com/', keep: data, sandbox: true, width: 1280, height: 720 });
    try {
      const page = await app.view((u) => u.startsWith('https://example.com'), 100);
      const chrome = await app.chrome();
      await sleep(6000);
      const dir = join(data, 'Extensions', id);
      const version = readdirSync(dir).find((n) => !n.startsWith('.'));
      const manifest = JSON.parse(readFileSync(join(dir, version, 'manifest.json'), 'utf8'));
      const used = [...namespacesUsed(join(dir, version))].filter((n) => REAL.has(n));
      const own = (await targetsOf(app)).filter((t) => t.url.startsWith(`chrome-extension://${id}/`));
      const worker = own.find((t) => t.type === 'service_worker' || t.type === 'background_page');
      const has = manifest.background ? !!worker : null;
      r.worker = has === null ? 'none needed' : has ? 'running' : 'NOT running';
      const given = new Set();
      const keys = 'Object.keys(globalThis.chrome ?? {})';
      if (worker) for (const k of (await evalIn(worker, keys)) ?? []) given.add(k);
      await page.press('ContextMenu', 600);
      const rows = await chrome.evaluate(
        '[...document.querySelectorAll("[id^=menu-extension-]")].map((b) => [b.id, b.textContent])',
      );
      r.button = rows.length > 0;
      if (rows.length) {
        for (let i = 0; i < 40 && (await chrome.focused()) !== rows[0][0]; i++) await chrome.press('ArrowDown', 80);
        await chrome.press('Enter', 5000);
        const panelTarget = (await targetsOf(app)).find(
          (t) => t.type === 'page' && t.url.startsWith(`chrome-extension://${id}/`),
        );
        if (!panelTarget)
          r.panel =
            (await chrome.evaluate('document.visibilityState')) === 'visible'
              ? 'no panel (still on the menu)'
              : 'no panel: the extension was told of the press';
        else {
          const panel = await app.view((u) => u === panelTarget.url, 5);
          for (const k of (await panel.evaluate(keys)) ?? []) given.add(k);
          const text =
            (await panel.evaluate(
              'document.body ? document.body.innerText.trim().replace(/\\s+/g, " ").slice(0, 80) : ""',
            )) ?? '';
          const things = await panel.evaluate('document.querySelectorAll("button, a, input, [role=button]").length');
          const front = await panel.evaluate(
            'chrome.tabs?.query ? chrome.tabs.query({ active: true, currentWindow: true }).then((t) => (t[0] ? (t[0].url ?? "a tab, address withheld") : "none"), (e) => "refused: " + e) : "no tabs interface"',
          );
          r.panel = { controls: things, text, frontTab: front };
          writeFileSync(
            join(out, `${id}.png`),
            Buffer.from((await panel.cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
          );
        }
      }
      r.missing = used.filter((n) => !given.has(n)).sort();
      r.errors.push(
        ...app.log
          .split('\n')
          .filter((l) => /\[longboard\] extension|Uncaught|service worker.*(fail|error)/i.test(l))
          .map((l) => l.slice(0, 200))
          .slice(0, 6),
      );
    } catch (err) {
      r.errors.push(String(err.message ?? err).slice(0, 160));
    }
    await app.close();
  }
  // KEEP=1 leaves the data folder, to look into an extension that went wrong.
  if (process.env.KEEP) console.error(`kept: ${data}`);
  else rmSync(data, { recursive: true, force: true });
  return r;
}

console.error(`pictures of the panels: ${out}`);
for (const item of list.filter((e) => !wanted.length || wanted.includes(id(e)))) {
  console.log(JSON.stringify(await survey(item)));
  // The store is asked slowly, one extension at a time.
  await sleep(5000);
}
function id(e) {
  return e.id;
}
process.exit(0);
