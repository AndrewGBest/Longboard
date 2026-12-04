import { describe, expect, it } from 'vitest';
import {
  decide,
  pageAllowanceOf,
  readReport,
  readRules,
  refusedBy,
  RuleList,
  shippedLists,
  siteOf,
  urlFilterToRegExp,
  wordOfFilter,
  type RuleRequest,
} from '../src/shared/dnr';

const ask = (url: string, more: Partial<RuleRequest> = {}): RuleRequest => ({
  url,
  type: 'script',
  method: 'get',
  initiator: 'https://news.example/story',
  tabId: 7,
  ...more,
});
const list = (...rules: unknown[]): RuleList => new RuleList(readRules(rules));
const block = (condition: Record<string, unknown>, priority = 1): unknown => ({
  id: 1,
  priority,
  action: { type: 'block' },
  condition,
});
const allow = (condition: Record<string, unknown>, priority = 1): unknown => ({
  id: 2,
  priority,
  action: { type: 'allow' },
  condition,
});

describe('address patterns in the short form', () => {
  it('ties || to a host and the names under it', () => {
    const re = urlFilterToRegExp('||ads.example^', false);
    expect(re.test('https://ads.example/x.js')).toBe(true);
    expect(re.test('https://cdn.ads.example/x.js')).toBe(true);
    expect(re.test('https://ads.example:8080/x.js')).toBe(true);
    expect(re.test('https://ads.example.org/x.js')).toBe(false);
    expect(re.test('https://badads.example/x.js')).toBe(false);
  });
  it('reads |, * and ^, and takes the rest as written', () => {
    expect(urlFilterToRegExp('|https://a.example/', false).test('https://a.example/x')).toBe(true);
    expect(urlFilterToRegExp('|https://a.example/', false).test('http://x/?u=https://a.example/')).toBe(false);
    expect(urlFilterToRegExp('.gif|', false).test('https://a.example/p.gif')).toBe(true);
    expect(urlFilterToRegExp('.gif|', false).test('https://a.example/p.gif?x')).toBe(false);
    expect(urlFilterToRegExp('/ad*/banner', false).test('https://a.example/ads/1/banner')).toBe(true);
    expect(urlFilterToRegExp('track.js?id=', false).test('https://a.example/track.js?id=1')).toBe(true);
    expect(urlFilterToRegExp('track.js?id=', false).test('https://a.example/trackXjs?id=1')).toBe(false);
  });
  it('ignores case unless told not to', () => {
    expect(urlFilterToRegExp('/Ads/', false).test('https://a.example/ads/x')).toBe(true);
    expect(urlFilterToRegExp('/Ads/', true).test('https://a.example/ads/x')).toBe(false);
  });
});

describe('the word a pattern is filed under', () => {
  const word = (text: string): string | null => wordOfFilter({ text, regex: false, caseSensitive: false });
  it('is the longest run of letters and digits that must appear whole', () => {
    expect(word('/pixel.gif?')).toBe('pixel');
    expect(word('-advert-banner.')).toBe('advert');
    expect(word('/ad*/tracking/')).toBe('tracking');
  });
  it('is none when every run could be part of a longer word, or the pattern is an expression', () => {
    expect(word('/ad*')).toBeNull();
    expect(word('banner')).toBeNull();
    expect(word('*tracker*')).toBeNull();
    expect(wordOfFilter({ text: '^https://tracker', regex: true, caseSensitive: false })).toBeNull();
  });
  it('files rules so that they are still found', () => {
    const rules = [
      list(
        block({ urlFilter: '/pixel.gif?' }),
        block({ urlFilter: '-Advert-Banner.' }),
        block({ urlFilter: '/ad*/tracking/' }),
        block({ urlFilter: 'beacon' }),
      ),
    ];
    for (const url of [
      'https://a.example/img/pixel.gif?x=1',
      'https://a.example/top-advert-banner.png',
      'https://a.example/ads/v2/tracking/t.js',
      'https://a.example/webbeacons.js',
    ])
      expect(refusedBy(rules, ask(url), 0), url).toBe(true);
    for (const url of ['https://a.example/pixels.gif?x=1', 'https://a.example/advert.png', 'https://a.example/app.js'])
      expect(refusedBy(rules, ask(url), 0), url).toBe(false);
  });
});

describe('rules', () => {
  it('refuses what a block rule names, by domain, pattern or expression', () => {
    const rules = [
      list(block({ requestDomains: ['ads.example'] })),
      list(block({ urlFilter: '||tracker.example^' })),
      list(block({ urlFilter: '/pixel.gif' })),
      list(block({ regexFilter: '^https://[a-z]+\\.cdn\\.example/ad[0-9]+\\.js' })),
    ];
    for (const url of [
      'https://ads.example/a.js',
      'https://x.ads.example/a.js',
      'https://tracker.example/t.js',
      'https://news.example/pixel.gif',
      'https://eu.cdn.example/ad12.js',
    ])
      expect(refusedBy(rules, ask(url), 0), url).toBe(true);
    for (const url of ['https://news.example/app.js', 'https://notads.example/a.js', 'https://eu.cdn.example/app.js'])
      expect(refusedBy(rules, ask(url), 0), url).toBe(false);
  });

  it('never refuses the page the person asked for', () => {
    const rules = [list(block({ requestDomains: ['ads.example'], resourceTypes: ['main_frame', 'script'] }))];
    expect(refusedBy(rules, ask('https://ads.example/', { type: 'main_frame' }), 0)).toBe(false);
    expect(refusedBy(rules, ask('https://ads.example/a.js'), 0)).toBe(true);
  });

  it('keeps to the kinds, methods, tabs and askers a rule names', () => {
    const one = (c: Record<string, unknown>): RuleList[] => [list(block({ requestDomains: ['ads.example'], ...c }))];
    const url = 'https://ads.example/a';
    expect(refusedBy(one({ resourceTypes: ['image'] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ resourceTypes: ['image'] }), ask(url, { type: 'image' }), 0)).toBe(true);
    expect(refusedBy(one({ excludedResourceTypes: ['script'] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ requestMethods: ['post'] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ requestMethods: ['post'] }), ask(url, { method: 'post' }), 0)).toBe(true);
    expect(refusedBy(one({ tabIds: [3] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ excludedTabIds: [7] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ initiatorDomains: ['shop.example'] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ initiatorDomains: ['news.example'] }), ask(url), 0)).toBe(true);
    expect(refusedBy(one({ excludedInitiatorDomains: ['news.example'] }), ask(url), 0)).toBe(false);
    expect(refusedBy(one({ excludedRequestDomains: ['ok.ads.example'] }), ask('https://ok.ads.example/a'), 0)).toBe(
      false,
    );
  });

  it('tells a site’s own requests from another site’s', () => {
    const third = [list(block({ urlFilter: '/collect', domainType: 'thirdParty' }))];
    expect(refusedBy(third, ask('https://stats.other.example/collect'), 0)).toBe(true);
    expect(refusedBy(third, ask('https://cdn.news.example/collect'), 0)).toBe(false);
    expect(siteOf('a.b.example.co.uk')).toBe('example.co.uk');
    expect(siteOf('a.b.example.com')).toBe('example.com');
  });

  it('lets an allow rule win at the same priority, and the higher priority win otherwise', () => {
    const url = 'https://ads.example/a.js';
    expect(
      refusedBy([list(block({ requestDomains: ['ads.example'] }), allow({ urlFilter: '/a.js' }))], ask(url), 0),
    ).toBe(false);
    expect(
      refusedBy([list(block({ requestDomains: ['ads.example'] }, 2), allow({ urlFilter: '/a.js' }, 1))], ask(url), 0),
    ).toBe(true);
    // Across an extension's lists too: one shipped, one added while running.
    expect(
      refusedBy(
        [list(block({ requestDomains: ['ads.example'] })), list(allow({ urlFilter: '/a.js' }, 5))],
        ask(url),
        0,
      ),
    ).toBe(false);
  });

  it('lets "allow everything this page asks for" spare what lower or equal block rules name', () => {
    const rules = [
      list(block({ requestDomains: ['ads.example'] }, 3), {
        id: 9,
        priority: 3,
        action: { type: 'allowAllRequests' },
        condition: { requestDomains: ['trusted.example'], resourceTypes: ['main_frame'] },
      }),
    ];
    const page = ask('https://trusted.example/', { type: 'main_frame', initiator: null });
    expect(pageAllowanceOf(rules, page)).toBe(3);
    expect(pageAllowanceOf(rules, ask('https://news.example/', { type: 'main_frame' }))).toBe(0);
    expect(refusedBy(rules, ask('https://ads.example/a.js'), 3)).toBe(false);
    expect(refusedBy(rules, ask('https://ads.example/a.js'), 2)).toBe(true);
  });

  it('leaves out rules that rewrite headers, and anything it cannot read', () => {
    const read = readRules([
      { id: 1, action: { type: 'redirect', redirect: { url: 'https://x.example/' } }, condition: { urlFilter: 'a' } },
      { id: 2, action: { type: 'upgradeScheme' }, condition: {} },
      { id: 3, action: { type: 'modifyHeaders' }, condition: {} },
      { id: 4, action: { type: 'block' }, condition: { urlFilter: 'x'.repeat(3000) } },
      { id: 5, action: { type: 'redirect', redirect: {} }, condition: { urlFilter: 'a' } },
      'nonsense',
      null,
      block({ urlFilter: 'kept' }),
    ]);
    expect(read).toHaveLength(3);
    expect(readRules('nonsense')).toEqual([]);
    // An expression this engine cannot read applies to nothing, and does not throw.
    expect(refusedBy([list(block({ regexFilter: '(?P<bad' }))], ask('https://a.example/x'), 0)).toBe(false);
  });
});

describe('rules that send a request elsewhere', () => {
  const ID = 'abcdefghijklmnopabcdefghijklmnop';
  const redirect = (to: Record<string, unknown>, condition: Record<string, unknown>, priority = 1): unknown => ({
    id: 3,
    priority,
    action: { type: 'redirect', redirect: to },
    condition,
  });
  const go = (rules: RuleList[], url: string, more: Partial<RuleRequest> = {}, may = true): unknown =>
    decide(rules, ask(url, more), 0, ID, may);

  it('sends to an address, to a file of the extension, by an expression, or by changing parts', () => {
    expect(
      go([list(redirect({ url: 'https://b.example/x.js' }, { urlFilter: '/a.js' }))], 'https://a.example/a.js'),
    ).toEqual({
      redirect: 'https://b.example/x.js',
    });
    expect(
      go([list(redirect({ extensionPath: '/noop.js' }, { urlFilter: '/a.js' }))], 'https://a.example/a.js'),
    ).toEqual({
      redirect: `chrome-extension://${ID}/noop.js`,
    });
    expect(
      go(
        [
          list(
            redirect(
              { regexSubstitution: 'https://\\1.new.example/\\2' },
              { regexFilter: '^https://([a-z]+)\\.old\\.example/(.*)$' },
            ),
          ),
        ],
        'https://eu.old.example/p/q?x=1',
      ),
    ).toEqual({ redirect: 'https://eu.new.example/p/q?x=1' });
    expect(
      go(
        [
          list(
            redirect(
              {
                transform: {
                  queryTransform: { removeParams: ['utm_source'], addOrReplaceParams: [{ key: 'v', value: '2' }] },
                },
              },
              { urlFilter: 'utm_source=' },
            ),
          ),
        ],
        'https://a.example/p?utm_source=mail&id=7',
      ),
    ).toEqual({ redirect: 'https://a.example/p?id=7&v=2' });
  });

  it('never sends to a script, a file on this machine or outside the extension', () => {
    for (const to of [
      { url: 'javascript:alert(1)' },
      { url: 'file:///etc/passwd' },
      { extensionPath: '/../x' },
      { extensionPath: 'x' },
    ])
      expect(go([list(redirect(to, { urlFilter: '/a.js' }))], 'https://a.example/a.js'), JSON.stringify(to)).toBeNull();
    expect(
      go([list(redirect({ transform: { scheme: 'file' } }, { urlFilter: '/a.js' }))], 'https://a.example/a.js'),
    ).toBeNull();
  });

  it('is not acted on for an extension with no access to sites, and loses to a block of the same priority', () => {
    const rule = redirect({ url: 'https://b.example/' }, { urlFilter: '/a.js' });
    expect(go([list(rule)], 'https://a.example/a.js', {}, false)).toBeNull();
    expect(go([list(rule, block({ urlFilter: '/a.js' }))], 'https://a.example/a.js')).toEqual({ refuse: true });
    expect(go([list(rule, allow({ urlFilter: '/a.js' }))], 'https://a.example/a.js')).toBeNull();
  });

  it('asks over https when a rule says to, and only for a request over plain http', () => {
    const up = [list({ id: 4, action: { type: 'upgradeScheme' }, condition: { urlFilter: '||a.example^' } })];
    expect(go(up, 'http://a.example/a.js')).toEqual({ redirect: 'https://a.example/a.js' });
    expect(go(up, 'https://a.example/a.js')).toBeNull();
  });

  it('may send the page itself elsewhere, though it never refuses it', () => {
    const rules = [
      list(
        redirect(
          { transform: { queryTransform: { removeParams: ['fbclid'] } } },
          { urlFilter: 'fbclid=', resourceTypes: ['main_frame'] },
        ),
        block({ urlFilter: '||blocked.example^', resourceTypes: ['main_frame'] }),
      ),
    ];
    expect(go(rules, 'https://a.example/?fbclid=1', { type: 'main_frame' })).toEqual({
      redirect: 'https://a.example/',
    });
    expect(go(rules, 'https://blocked.example/', { type: 'main_frame' })).toBeNull();
  });
});

describe('what an extension ships and reports', () => {
  it('reads the lists named in a manifest', () => {
    expect(
      shippedLists({
        declarative_net_request: {
          rule_resources: [
            { id: 'main', enabled: true, path: 'rules/main.json' },
            { id: 'extra', enabled: false, path: 'rules/extra.json' },
            { id: 5, path: 'bad' },
          ],
        },
      }),
    ).toEqual([
      { id: 'main', path: 'rules/main.json', enabled: true },
      { id: 'extra', path: 'rules/extra.json', enabled: false },
    ]);
    expect(shippedLists({})).toEqual([]);
  });
  it('reads a worker’s report, and refuses one in another shape', () => {
    expect(readReport({ enabled: ['main'], dynamic: [1], session: 'x' })).toEqual({
      enabled: ['main'],
      dynamic: [1],
      session: [],
    });
    expect(readReport({ enabled: [3] })).toBeNull();
    expect(readReport(null)).toBeNull();
  });
});
