import { describe, expect, it } from 'vitest';
import {
  extensionFacts,
  extensionName,
  extensionOfPage,
  isExtensionId,
  storeExtensionId,
  permissionFor,
  mayUse,
  seesPages,
  ownPagesOnly,
  withoutPages,
  isNewer,
  updatesFromAnswer,
  widerAbilities,
} from '../src/shared/extensions';
import { blockReason } from '../src/main/navigation';

const id = 'abcdefghijklmnopabcdefghijklmnop';

describe('which extension a store page is about', () => {
  it('is read from the address of its page in the store', () => {
    expect(storeExtensionId(`https://chromewebstore.google.com/detail/some-name/${id}`)).toBe(id);
    expect(storeExtensionId(`https://chromewebstore.google.com/detail/${id}?hl=en`)).toBe(id);
    expect(storeExtensionId(`https://chrome.google.com/webstore/detail/some-name/${id}`)).toBe(id);
  });
  it('is nothing for any other page, look-alikes included', () => {
    for (const url of [
      `https://chromewebstore.google.com/category/extensions`,
      `https://evil.test/detail/x/${id}`,
      `http://chromewebstore.google.com/detail/x/${id}`,
      `https://chromewebstore.google.com.evil.test/detail/x/${id}`,
      `https://chromewebstore.google.com/detail/x/${id.toUpperCase()}`,
      'nonsense',
    ]) {
      expect(storeExtensionId(url)).toBeNull();
    }
  });
  it("knows an extension id and an extension's own page", () => {
    expect(isExtensionId(id)).toBe(true);
    for (const bad of ['abc', `${id}a`, id.replace('a', 'z'), 5, null]) expect(isExtensionId(bad)).toBe(false);
    expect(extensionOfPage(`chrome-extension://${id}/popup.html`)).toBe(id);
    expect(extensionOfPage(`https://${id}/popup.html`)).toBeNull();
  });
});

describe('what an extension is said to be able to do', () => {
  it('says so when it can read every page', () => {
    for (const m of [
      { host_permissions: ['<all_urls>'] },
      { content_scripts: [{ matches: ['*://*/*'] }] },
      { permissions: ['https://*/*'] },
    ]) {
      expect(extensionFacts(m).can[0]).toBe('Read and change every page you open');
    }
  });
  it('names the sites when it is limited to some', () => {
    expect(extensionFacts({ host_permissions: ['https://*.video.example/*', 'https://news.example/*'] }).can).toEqual([
      'Read and change pages on video.example, news.example',
    ]);
  });
  it('lists the other things, and says when there is nothing', () => {
    expect(extensionFacts({ permissions: ['declarativeNetRequest', 'cookies', 'tabs', 'storage'] }).can).toEqual([
      'See or block what pages ask the network for',
      'Read and change what sites have stored about you',
      'See which pages you open',
    ]);
    expect(extensionFacts({ permissions: ['storage', 'alarms'] }).can).toEqual(['Nothing on the pages you open']);
  });
  it('says when an extension is built on something this browser does not act on', () => {
    expect(extensionFacts({ permissions: ['storage'] }).cannot).toEqual([]);
    expect(extensionFacts({ permissions: ['declarativeNetRequest'] }).cannot[0]).toContain(
      'Rules that block a request or send it elsewhere are acted on',
    );
    expect(extensionFacts({ declarative_net_request: { rule_resources: [] } }).cannot).toHaveLength(1);
    expect(extensionFacts(null).cannot).toEqual([]);
  });
  it('finds its pages, and only inside its own folder', () => {
    expect(
      extensionFacts({ action: { default_popup: 'popup.html' }, options_ui: { page: '/options/index.html' } }),
    ).toMatchObject({ popup: 'popup.html', options: 'options/index.html' });
    expect(extensionFacts({ browser_action: { default_popup: 'p.html' }, options_page: 'o.html' })).toMatchObject({
      popup: 'p.html',
      options: 'o.html',
    });
    expect(
      extensionFacts({ action: { default_popup: 'https://evil.test/x' }, options_page: '../../etc/passwd' }),
    ).toMatchObject({ popup: null, options: null });
  });
  it('never throws on nonsense', () => {
    for (const bad of [null, 5, 'x', [], { permissions: 'all', content_scripts: [null, 5] }])
      expect(extensionFacts(bad).can.length).toBe(1);
    expect(extensionName({ name: '  Dark   mode ' })).toBe('Dark mode');
    expect(extensionName({ name: '__MSG_extName__', short_name: 'Dark' })).toBe('Dark');
    expect(extensionName({ name: '__MSG_extName__' })).toBe('');
  });
});

describe("an extension's own pages", () => {
  it('open when the extension is installed, and not otherwise', () => {
    expect(blockReason(`chrome-extension://${id}/options.html`, { automation: false, extensions: [id] })).toBeNull();
    expect(blockReason(`chrome-extension://${id}/options.html`, { automation: false, extensions: [] })).toBe('not-web');
    expect(blockReason(`chrome-extension://${id}/options.html`, { automation: false })).toBe('not-web');
  });
  it('are not held back by the parental lock or by "only https"', () => {
    expect(
      blockReason(`chrome-extension://${id}/options.html`, {
        automation: false,
        extensions: [id],
        httpsOnly: true,
        onlySites: [],
      }),
    ).toBeNull();
  });
});

describe("what an extension may use of the library's interfaces", () => {
  const none = { manifest_version: 3, name: 'x', version: '1' };
  const cookies = { ...none, permissions: ['cookies'] };
  const tabs = { ...none, permissions: ['tabs'] };
  const sites = { ...none, host_permissions: ['https://example.com/*'] };

  it('cookies only for an extension that asked for them, and frames only with webNavigation', () => {
    expect(permissionFor('cookies.getAll')).toBe('cookies');
    expect(permissionFor('webNavigation.getAllFrames')).toBe('webNavigation');
    expect(permissionFor('tabs.query')).toBeNull();
    expect(mayUse(none, 'cookies')).toBe(false);
    expect(mayUse(cookies, 'cookies')).toBe(true);
    expect(mayUse({ ...none, optional_permissions: ['cookies'] }, 'cookies')).toBe(true);
    expect(mayUse(null, 'cookies')).toBe(false);
  });

  it('which pages are open only for one that asked for tabs or for sites', () => {
    expect(seesPages(none)).toBe(false);
    expect(seesPages(cookies)).toBe(false);
    expect(seesPages(tabs)).toBe(true);
    expect(seesPages(sites)).toBe(true);
    expect(seesPages({ ...none, permissions: ['<all_urls>'] })).toBe(true);
  });

  it("cookies, tabs, windows and frames are for the extension's own pages only", () => {
    for (const n of ['cookies.getAll', 'tabs.query', 'tabs.update', 'windows.getAll', 'webNavigation.getFrame'])
      expect(ownPagesOnly(n), n).toBe(true);
    for (const n of ['runtime.sendMessage', 'contextMenus.create', 'notifications.create'])
      expect(ownPagesOnly(n), n).toBe(false);
  });

  it('takes addresses, titles and icons out of tabs, windows and change notices', () => {
    const tab = {
      id: 3,
      url: 'https://bank.example/',
      pendingUrl: 'x',
      title: 'My account',
      favIconUrl: 'i',
      active: true,
    };
    expect(withoutPages(tab)).toEqual({ id: 3, active: true });
    expect(withoutPages([tab])).toEqual([{ id: 3, active: true }]);
    // The one tab an extension's button was pressed for is left as it is.
    expect(withoutPages([tab, { ...tab, id: 4 }], 3)).toEqual([tab, { id: 4, active: true }]);
    expect(withoutPages({ id: 1, focused: true, tabs: [tab] })).toEqual({
      id: 1,
      focused: true,
      tabs: [{ id: 3, active: true }],
    });
    expect(withoutPages(7)).toBe(7);
    expect(withoutPages(undefined)).toBeUndefined();
  });
});

describe('updates', () => {
  it('compares versions number by number', () => {
    expect(isNewer('1.2.3', '1.2.4')).toBe(true);
    expect(isNewer('1.10', '1.9')).toBe(false);
    expect(isNewer('2', '2.0.0.1')).toBe(true);
    expect(isNewer('3.1', '3.1')).toBe(false);
  });

  it('reads the update service answer, keeping only well-formed ids and versions', () => {
    const id = 'a'.repeat(32);
    const answer = `)]}'\n${JSON.stringify({
      response: {
        app: [
          { appid: id, updatecheck: { status: 'ok', manifest: { version: '1.4.0' } } },
          { appid: 'b'.repeat(32), updatecheck: { status: 'noupdate' } },
          { appid: 'not-an-id', updatecheck: { status: 'ok', manifest: { version: '1.0' } } },
          { appid: 'c'.repeat(32), updatecheck: { status: 'ok', manifest: { version: '1; rm -rf' } } },
        ],
      },
    })}`;
    expect(updatesFromAnswer(answer)).toEqual([{ id, version: '1.4.0' }]);
    expect(updatesFromAnswer('<html>')).toEqual([]);
    expect(updatesFromAnswer(")]}'\n{}")).toEqual([]);
  });

  it('says what a newer version could do that the installed one cannot', () => {
    const old = { manifest_version: 3, name: 'x', version: '1', host_permissions: ['https://a.example/*'] };
    expect(widerAbilities(old, { ...old, version: '2' })).toEqual([]);
    expect(widerAbilities(old, { ...old, version: '2', permissions: ['cookies'] })).toEqual([
      'Read and change what sites have stored about you',
    ]);
    expect(widerAbilities(old, { ...old, version: '2', host_permissions: ['<all_urls>'] })).toEqual([
      'Read and change every page you open',
    ]);
    expect(widerAbilities({ name: 'x' }, { name: 'x' })).toEqual([]);
  });
});
