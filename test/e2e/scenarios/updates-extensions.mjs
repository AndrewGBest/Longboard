// New versions of Crumpet Browser, and extensions.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, root, sleep, until } from '../harness.mjs';
import { scenario, site, newPackage, siteMenu } from './setup.mjs';

/** Runs this file's scenarios, one after another. */
export default async function run() {
  const oldPackage = (data) => ({
    APPIMAGE:
      (mkdirSync(join(data, 'pkg'), { recursive: true }),
      writeFileSync(join(data, 'pkg', 'Crumpet Browser.AppImage'), 'the old package'),
      join(data, 'pkg', 'Crumpet Browser.AppImage')),
  });
  await scenario(
    'a new version is fetched, checked and put in place',
    { args: [`--updates=${site.origin}/releases/latest`], env: oldPackage },
    async (app) => {
      const chrome = await app.chrome();
      const file = join(app.userData, 'pkg', 'Crumpet Browser.AppImage');
      const reach = async (id) => {
        for (let i = 0; i < 30 && (await chrome.focused()) !== id; i++) await chrome.press('ArrowDown');
        return chrome.focused();
      };
      const state = await until(
        () =>
          existsSync(join(app.userData, 'update.json'))
            ? JSON.parse(readFileSync(join(app.userData, 'update.json'), 'utf8'))
            : {},
        (s) => s.installed,
        60,
      );
      check('a newer release is noticed and installed at start', state.installed, '99.0.0');
      check(
        'the package this copy was started from is now the new one, and can be run',
        [
          readFileSync(file).equals(newPackage),
          (statSync(file).mode & 0o111) !== 0,
          // The one before is kept beside it, to go back to by hand if the new one will not start.
          readdirSync(join(app.userData, 'pkg')).sort(),
        ],
        [true, true, ['Crumpet Browser.AppImage', 'Crumpet Browser.AppImage.old']],
      );
      await until(
        () => chrome.focused(),
        (id) => id === 'go',
      );
      await chrome.press('ContextMenu', 500);
      await reach('menu-settings');
      await chrome.press('Enter', 400);
      await reach('settings-updates');
      await chrome.press('Enter', 400);
      const said = await chrome.evaluate(
        '(document.getElementById("panel")?.ariaLabel ?? document.getElementById("panel")?.textContent)',
      );
      check(
        'Settings says so, and says what is asked of whom',
        [
          said.includes('Version 99.0.0 is in place: close and open Crumpet Browser to use it.'),
          said.includes('asks GitHub whether there is a newer release'),
          await chrome.evaluate(
            '(document.getElementById("set-updates")?.ariaLabel ?? document.getElementById("set-updates")?.textContent)',
          ),
        ],
        [true, true, 'New versions are: installed by themselves'],
      );
      await reach('set-updates');
      await chrome.press('Enter', 400);
      await chrome.press('Enter', 400);
      check(
        'and can turn looking off',
        [
          await chrome.evaluate(
            '(document.getElementById("set-updates")?.ariaLabel ?? document.getElementById("set-updates")?.textContent)',
          ),
          JSON.parse(readFileSync(join(app.userData, 'config.json'), 'utf8')).updates,
        ],
        ['New versions are: not looked for', 'off'],
      );
    },
  );
  await scenario(
    'a new version that is not what the release says is left alone',
    { args: [`--updates=${site.origin}/releases/tampered`], env: oldPackage },
    async (app) => {
      await app.chrome();
      const state = await until(
        () =>
          existsSync(join(app.userData, 'update.json'))
            ? JSON.parse(readFileSync(join(app.userData, 'update.json'), 'utf8'))
            : {},
        (s) => s.checkedAt,
        60,
      );
      await sleep(500);
      check(
        'a package whose checksum is not the one stated is not installed',
        [
          state.installed ?? null,
          state.available,
          readFileSync(join(app.userData, 'pkg', 'Crumpet Browser.AppImage'), 'utf8'),
          readdirSync(join(app.userData, 'pkg')),
        ],
        [null, '99.0.0', 'the old package', ['Crumpet Browser.AppImage']],
      );
      check('and the log says why', /could not be installed .*not the one the release describes/.test(app.log), true);
    },
  );

  // A store extension is known by a key in its manifest, and its name in the store is made from that key.
  // A key is made up here for the made-up extension.
  const fixtureKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({
    type: 'spki',
    format: 'der',
  });
  const fixtureExtensionId = [...createHash('sha256').update(fixtureKey).digest('hex').slice(0, 32)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join('');
  // A second made-up extension, which asked for access to sites: its rules may send a request elsewhere.
  const redirectKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({
    type: 'spki',
    format: 'der',
  });
  const redirectId = [...createHash('sha256').update(redirectKey).digest('hex').slice(0, 32)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join('');
  await scenario(
    'an extension whose rules send requests elsewhere',
    {
      url: `${site.origin}/home.html`,
      seed: (data) => {
        const to = join(data, 'Extensions', redirectId, '1.0.0_0');
        mkdirSync(to, { recursive: true });
        for (const f of ['rules.json', 'stand-in.txt'])
          copyFileSync(join(root, 'test/fixtures/extension-redirect', f), join(to, f));
        writeFileSync(
          join(to, 'manifest.json'),
          JSON.stringify({
            ...JSON.parse(readFileSync(join(root, 'test/fixtures/extension-redirect/manifest.json'), 'utf8')),
            key: redirectKey.toString('base64'),
          }),
        );
      },
    },
    async (app) => {
      const page = await app.page(site.origin);
      await sleep(1500);
      check(
        'a request its rule sends to another path gets what is at that path',
        await until(
          () =>
            page.evaluate(
              `fetch('/sent-to-another-path').then((r) => r.status + ' ' + new URL(r.url).pathname, () => 'refused')`,
            ),
          (v) => v === '200 /home.html',
          30,
        ),
        '200 /home.html',
      );
      check(
        'a request its rule sends to a file of its own gets that file',
        await page.evaluate(`fetch('/sent-to-a-stand-in').then((r) => r.text(), () => 'refused')`),
        'a stand-in from the made-up extension\n',
      );
      check(
        'and a request no rule names is left alone',
        await page.evaluate(
          `fetch('/home.html').then((r) => r.status + ' ' + new URL(r.url).pathname, () => 'refused')`,
        ),
        '200 /home.html',
      );
    },
  );

  await scenario(
    'an extension',
    {
      url: `${site.origin}/home.html`,
      seed: (data) => {
        const to = join(data, 'Extensions', fixtureExtensionId, '1.0.0_0');
        mkdirSync(to, { recursive: true });
        for (const f of ['mark.js', 'options.html', 'panel.html', 'panel.js', 'rules.json', 'rules-off.json'])
          copyFileSync(join(root, 'test/fixtures/extension', f), join(to, f));
        writeFileSync(
          join(to, 'manifest.json'),
          JSON.stringify({
            ...JSON.parse(readFileSync(join(root, 'test/fixtures/extension/manifest.json'), 'utf8')),
            key: fixtureKey.toString('base64'),
          }),
        );
      },
    },
    async (app) => {
      const page = await app.page(site.origin);
      const chrome = await app.chrome();
      const reach = async (id) => {
        for (let i = 0; i < 30 && (await chrome.focused()) !== id; i++) await chrome.press('ArrowDown');
        return chrome.focused();
      };
      await sleep(1200);
      check(
        'an installed extension runs on the pages that are opened',
        await until(
          () => page.evaluate('document.documentElement.getAttribute("data-fixture-extension")'),
          (v) => v === 'ran',
          30,
        ),
        'ran',
      );
      // Its rules: the engine keeps them and does nothing with them, so Crumpet Browser refuses what they say to block.
      const fetched = (path) =>
        page.evaluate(`fetch(${JSON.stringify(path)}).then((r) => 'answered ' + r.status, () => 'refused')`);
      check(
        'a shipped rule that blocks is acted on; one that redirects is not, for an extension with no access to sites',
        [
          await until(
            () => fetched('/refused-by-shipped-rule'),
            (v) => v === 'refused',
            30,
          ),
          await fetched('/home.html'),
          await fetched('/would-be-redirected'),
          await fetched('/refused-only-when-switched-on'),
        ],
        ['refused', 'answered 200', 'answered 404', 'answered 404'],
      );
      // Its toolbar button is a row of the menu; its panel opens beside the page, which stays the tab in front.
      await page.press('ContextMenu', 500);
      await reach('menu-extension-0');
      check(
        'the menu lists the extension’s toolbar button',
        await chrome.evaluate('document.getElementById("menu-extension-0")?.textContent ?? null'),
        'Crumpet Browser fixture extensionExtension',
      );
      await chrome.press('Enter', 600);
      const panelView = () => app.view((u) => u.startsWith('chrome-extension://') && u.endsWith('/panel.html'), 40);
      let panel = await panelView();
      check(
        'choosing it opens the extension’s panel, and the page is still shown beside it',
        [!!panel, await page.evaluate('document.visibilityState')],
        [true, 'visible'],
      );
      check(
        'the panel is told the page’s tab is the one in front, not itself',
        await until(
          () => panel.evaluate('document.getElementById("tab").textContent'),
          (v) => /^front tab \d+$/.test(v),
          30,
        ).then((v) => String(v).replace(/ \d+$/, '')),
        'front tab',
      );
      await panel.press('ArrowDown', 400);
      check('the arrows move on the panel', await panel.focused(), 'mark');
      await panel.press('Enter', 600);
      check(
        'and what the panel does, it does to the page',
        await until(
          () => page.evaluate('document.documentElement.getAttribute("data-fixture-panel")'),
          (v) => v === 'marked',
          30,
        ),
        'marked',
      );
      // The panel's view goes as the key is dealt with, so the press may never be answered.
      await Promise.race([panel.press('Escape', 600).catch(() => undefined), sleep(1500)]);
      await page.press('ArrowDown', 400);
      check(
        'Back shuts the panel, and the keys are the page’s again',
        [await app.view((u) => u.endsWith('/panel.html'), 3).catch(() => null), (await page.focused()) !== null],
        [null, true],
      );
      await page.press('ContextMenu', 500);
      await reach('menu-extension-0');
      await chrome.press('Enter', 600);
      panel = await panelView();
      await panel.press('ArrowDown', 300);
      await panel.press('ArrowDown', 300);
      check('the panel opens again', await panel.focused(), 'shut');
      await Promise.race([panel.press('Enter', 800).catch(() => undefined), sleep(1500)]);
      await page.press('ArrowDown', 400);
      check(
        'a panel that shuts itself leaves the page in front',
        [
          await app.view((u) => u.endsWith('/panel.html'), 3).catch(() => null),
          await page.evaluate('document.visibilityState'),
        ],
        [null, 'visible'],
      );
      check(
        "a page that is not an extension's page in the store is not offered one",
        (await page.press('ContextMenu', 500),
        await siteMenu(chrome),
        await chrome.evaluate('document.getElementById("menu-add-extension")')),
        null,
      );
      await chrome.press('Escape', 300);
      await reach('menu-settings');
      await chrome.press('Enter', 400);
      check(
        'Settings counts the extensions',
        await chrome.evaluate(
          '(document.getElementById("settings-extensions")?.ariaLabel ?? document.getElementById("settings-extensions")?.textContent)',
        ),
        'Extensions (1)',
      );
      await reach('settings-extensions');
      await chrome.press('Enter', 400);
      const listed = await chrome.evaluate(
        '[...document.querySelectorAll("#panel button")].map((b) => b.ariaLabel ?? b.textContent)',
      );
      check('and lists each with a way to open it and to remove it', listed.slice(0, 3), [
        'Open the Chrome Web Store',
        'Open "Crumpet Browser fixture extension"',
        'Remove "Crumpet Browser fixture extension"',
      ]);
      await reach('ext-open-0');
      await chrome.press('Enter', 1200);
      const own = await app.view((u) => u.startsWith('chrome-extension://') && u.endsWith('/options.html'), 40);
      check(
        '"Open" shows the extension\'s own page in the tab',
        own && (await own.evaluate('document.title')),
        'Fixture extension settings',
      );
      if (!own) return;
      await sleep(600);
      // Extensions written for `browser` rather than `chrome` must find the same interfaces under both names.
      check(
        'its page finds under "browser" what it finds under "chrome"',
        await own.evaluate(
          'typeof browser === "object" && typeof chrome.windows === "object" ? browser.windows === chrome.windows && browser.tabs === chrome.tabs : "one of the two is missing"',
        ),
        true,
      );
      // A rule added while running, and a shipped list switched on: the extension's own page reports them (its
      // worker would too, but in a scripted run without the engine's sandbox a worker has no way to).
      await own.evaluate(
        `chrome.declarativeNetRequest.updateDynamicRules({ addRules: [{ id: 7, priority: 1, action: { type: 'block' }, condition: { urlFilter: '/refused-by-added-rule', resourceTypes: ['xmlhttprequest'] } }] }).then(() => chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: ['off'] }))`,
      );
      const fromOwn = (path) =>
        own.evaluate(
          `fetch(${JSON.stringify(site.origin)} + ${JSON.stringify(path)}, { mode: 'no-cors' }).then(() => 'answered', () => 'refused')`,
        );
      check(
        'a rule the extension adds while running is acted on, and so is a shipped list it switches on',
        [
          await until(
            () => fromOwn('/refused-by-added-rule'),
            (v) => v === 'refused',
            30,
          ),
          await until(
            () => fromOwn('/refused-only-when-switched-on'),
            (v) => v === 'refused',
            30,
          ),
          await fromOwn('/home.html'),
        ],
        ['refused', 'refused', 'answered'],
      );
      // What it adds to the right-click menu of a page is a row of the menu's page about the site; a notice it
      // puts up is said in Crumpet Browser's own notice.
      await own.evaluate(
        `(chrome.contextMenus.onClicked.addListener((info) => { document.title = 'entry chosen: ' + info.menuItemId; }), chrome.contextMenus.create({ id: 'made-up', title: 'Made-up entry', contexts: ['page'] }), chrome.contextMenus.create({ id: 'for-links', title: 'Only for links', contexts: ['link'] }), 1)`,
      );
      await sleep(500);
      await own.press('ContextMenu', 500);
      await siteMenu(chrome);
      check(
        'the extension’s entry for a page is in the menu; its entry for links is not',
        await chrome.evaluate(
          '[...document.querySelectorAll("[id^=menu-extension-entry-]")].map((b) => b.textContent)',
        ),
        ['Made-up entryCrumpet Browser fixture extension'],
      );
      await reach('menu-extension-entry-0');
      await chrome.press('Enter', 600);
      check(
        'choosing it tells the extension',
        await until(
          () => own.evaluate('document.title'),
          (v) => v.startsWith('entry chosen'),
          20,
        ),
        'entry chosen: made-up',
      );
      await own.evaluate(
        `chrome.notifications.create('made-up', { type: 'basic', iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', title: 'Made-up notice', message: 'Something happened' })`,
      );
      check(
        'a notice the extension puts up is shown as Crumpet Browser’s own',
        await until(
          () => own.toastText(),
          (v) => !!v,
          20,
        ),
        'Crumpet Browser fixture extension: Made-up notice: Something happened',
      );
      // The fixture extension asks for nothing to do with pages or cookies: it gets no cookies, and is not told which pages are open.
      check(
        'an extension that did not ask for cookies cannot read them',
        // The library turns a refusal into an empty answer.
        await own.evaluate('chrome.cookies.getAll({}).then((c) => (Array.isArray(c) ? "read" : "refused"))'),
        'refused',
      );
      check(
        'nor is it told the addresses or titles of the pages open',
        await own.evaluate(
          'chrome.tabs.query({}).then((t) => [t.length > 0, t.some((x) => "url" in x || "title" in x)], () => "refused")',
        ),
        [true, false],
      );
      check(
        'nor can it send a tab to an address the person could not open',
        [
          await own.evaluate(
            'chrome.tabs.update({ url: "data:text/html,hello" }).then((t) => (t ? "opened" : "refused"))',
          ),
          // The tab still shows the extension's own page.
          await own.evaluate('location.protocol').catch(() => 'gone'),
        ],
        ['refused', 'chrome-extension:'],
      );
      await own.press('ArrowRight', 300);
      await own.press('ArrowRight', 300);
      check(
        'and the arrows move on it as on any page',
        await own.evaluate('document.querySelector("[data-longboard-focus]")?.id ?? null'),
        'two',
      );
      await own.press('ContextMenu', 500);
      await reach('menu-settings');
      await chrome.press('Enter', 400);
      await reach('settings-extensions');
      await chrome.press('Enter', 400);
      await reach('ext-remove-0');
      await chrome.press('Enter', 300);
      check(
        'removing asks for a second press',
        await chrome.evaluate(
          '(document.getElementById("ext-remove-0")?.ariaLabel ?? document.getElementById("ext-remove-0")?.textContent)',
        ),
        'Press again to remove "Crumpet Browser fixture extension"',
      );
      await chrome.press('Enter', 900);
      check(
        'and then it is gone, from Settings and from disk',
        [
          await until(
            () => chrome.evaluate('document.querySelector("#panel")?.textContent.includes("None are installed.")'),
            (v) => v === true,
            30,
          ),
          existsSync(join(app.userData, 'Extensions', fixtureExtensionId)),
        ],
        [true, false],
      );
    },
  );
}
