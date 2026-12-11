import { describe, expect, it } from 'vitest';
import { keepsTabs, MAX_KEPT_TABS, parseTabs, tabForApp, tabsToKeep } from '../src/shared/tabs';
import { parseConfig } from '../src/shared/config';
import { changeSetting, resetSettings } from '../src/shared/settings';

describe('the tabs kept for the next start', () => {
  it('writes down web pages only, in order, with their titles tidied', () => {
    const kept = tabsToKeep([
      { url: 'https://news.example/today', title: '  Today \n in  the news ' },
      { url: 'about:blank', title: '' },
      { url: 'data:text/html,notice', title: 'Starting' },
      { url: 'file:///etc/passwd', title: 'x' },
      { url: 'http://plain.example/', title: '' },
    ]);
    expect(kept).toEqual({
      tabs: [
        { url: 'https://news.example/today', title: 'Today in the news' },
        { url: 'http://plain.example/', title: '' },
      ],
    });
  });

  it('keeps no more than can be offered again behind the tab Crumpet Browser starts in', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ url: `https://site${i}.example/`, title: `${i}` }));
    expect(tabsToKeep(many).tabs).toHaveLength(MAX_KEPT_TABS);
    expect(parseTabs({ tabs: many })).toHaveLength(MAX_KEPT_TABS);
    expect(tabsToKeep(many).tabs[0]?.url).toBe('https://site0.example/');
  });

  it('reads back what it wrote', () => {
    const kept = tabsToKeep([{ url: 'https://a.example/', title: 'A' }]);
    expect(parseTabs(JSON.parse(JSON.stringify(kept)))).toEqual(kept.tabs);
  });

  it('drops anything in the file that is not a web page, and never throws', () => {
    for (const raw of [undefined, null, 7, 'x', [], {}, { tabs: 'x' }, { tabs: [null, 3, {}, { url: 5 }] }]) {
      expect(parseTabs(raw)).toEqual([]);
    }
    expect(
      parseTabs({
        tabs: [
          { url: 'javascript:alert(1)', title: 'no' },
          { url: 'file:///home', title: 'no' },
          { url: `https://long.example/${'a'.repeat(2100)}`, title: 'no' },
          { url: 'https://ok.example/', title: 9 },
        ],
      }),
    ).toEqual([{ url: 'https://ok.example/', title: '' }]);
  });

  it('is on as shipped, off when switched off, and off when everything is cleared at closing', () => {
    expect(keepsTabs({})).toBe(true);
    expect(keepsTabs({ keepTabs: true })).toBe(true);
    expect(keepsTabs({ keepTabs: false })).toBe(false);
    expect(keepsTabs({ clearOnExit: true })).toBe(false);
  });

  it('is a setting like the others', () => {
    expect(parseConfig({ keepTabs: false }).config.keepTabs).toBe(false);
    expect(parseConfig({ keepTabs: 'no' }).problems.join()).toContain('"keepTabs" must be true or false');
    expect(changeSetting({}, 'keepTabs', false)).toEqual({ keepTabs: false });
    expect(changeSetting({ keepTabs: false }, 'keepTabs', null)).toEqual({});
    expect(changeSetting({}, 'keepTabs', 'x')).toBeNull();
    expect(resetSettings({ keepTabs: false })).toEqual({});
  });
});

describe('the tab an app opens in', () => {
  const isApps = (url: string): boolean => url.startsWith('https://films.example/');
  it('is none when no tab shows the app, and nothing is dropped', () => {
    expect(tabForApp([{ place: '', url: 'https://news.example/', waiting: false }], isApps, '')).toEqual({
      use: null,
      drop: [],
    });
  });
  it('drops every tab of the app kept from the last run, and no other', () => {
    const tabs = [
      { place: '', url: '', waiting: false },
      { place: 'tab:1', url: 'https://films.example/browse', waiting: true },
      { place: 'tab:2', url: 'https://news.example/', waiting: true },
      { place: 'tab:3', url: 'https://films.example/watch/1', waiting: true },
    ];
    expect(tabForApp(tabs, isApps, '')).toEqual({ use: null, drop: ['tab:1', 'tab:3'] });
  });
  it('is a loaded tab that already shows the app, the one in front first, and loaded tabs are never dropped', () => {
    const tabs = [
      { place: '', url: 'https://films.example/a', waiting: false },
      { place: 'tab:4', url: 'https://films.example/b', waiting: false },
      { place: 'tab:5', url: 'https://films.example/c', waiting: true },
    ];
    expect(tabForApp(tabs, isApps, 'tab:4')).toEqual({ use: 'tab:4', drop: ['tab:5'] });
    expect(tabForApp(tabs, isApps, 'tab:9')).toEqual({ use: '', drop: ['tab:5'] });
  });
});
