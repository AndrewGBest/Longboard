import { describe, expect, it } from 'vitest';
import {
  afterAnswer,
  askedMark,
  DECLINED,
  GOG,
  HAND_BACK_WAIT_MS,
  handBackExpired,
  handBackFrom,
  markAllowedIn,
  secondRequest,
  signInAnswer,
  signInCode,
  standInAt,
  STEAM,
  steamAccount,
  steamAnswer,
  steamStorePage,
  steamWho,
} from '../src/main/handback';

describe('what another program may ask Crumpet Browser to hand back', () => {
  it('is asked for by a known name and a whole path to a .json file', () => {
    expect(
      handBackFrom(['longboard', '--hand-back=steam-library', '--hand-back-to=/home/me/.cache/x/steam.json']),
    ).toEqual({ what: 'steam-library', to: '/home/me/.cache/x/steam.json', at: STEAM });
  });

  it('is refused for a name not on the list, a relative path or another kind of file', () => {
    expect(handBackFrom(['--hand-back=cookies', '--hand-back-to=/tmp/a.json'])).toBeNull();
    expect(handBackFrom(['--hand-back=toString', '--hand-back-to=/tmp/a.json'])).toBeNull();
    expect(handBackFrom(['--hand-back=steam-library', '--hand-back-to=a.json'])).toBeNull();
    expect(handBackFrom(['--hand-back=steam-library', '--hand-back-to=/home/me/.bashrc'])).toBeNull();
    expect(handBackFrom(['--hand-back=steam-library'])).toBeNull();
    expect(handBackFrom(['--hand-back-to=/tmp/a.json'])).toBeNull();
    expect(handBackFrom([])).toBeNull();
  });
});

describe('getting out of the way once the person has answered', () => {
  it('closes a Crumpet Browser that was started only to ask, and steps back one that was already running', () => {
    expect(afterAnswer({ alone: true })).toBe('close');
    expect(afterAnswer({ alone: false })).toBe('stepBack');
    expect(afterAnswer({})).toBe('stepBack');
  });

  it('is not something a command line can ask for: only how Crumpet Browser was started decides it', () => {
    const ask = handBackFrom([
      '--hand-back=steam-library',
      '--hand-back-to=/tmp/a.json',
      '--alone',
      '--hand-back-alone',
    ]);
    expect(ask?.alone).toBeUndefined();
  });
});

describe('saying that a request was taken up', () => {
  it('is an empty mark beside where the answer will go', () => {
    expect(askedMark('/home/me/.cache/x/gog.json')).toBe('/home/me/.cache/x/gog.json.asked');
  });
});

describe('a request that waits', () => {
  const first = { what: 'steam-library', to: '/home/me/.cache/a/steam.json', askedAt: 1_000_000 } as const;
  it('is over after ten minutes, and not before', () => {
    expect(HAND_BACK_WAIT_MS).toBe(600_000);
    expect(handBackExpired(1_000_000, 1_000_000)).toBe(false);
    expect(handBackExpired(1_000_000, 1_000_000 + HAND_BACK_WAIT_MS - 1)).toBe(false);
    expect(handBackExpired(1_000_000, 1_000_000 + HAND_BACK_WAIT_MS)).toBe(true);
    expect(handBackExpired(1_000_000, 1_000_000 + 3 * 24 * 3600 * 1000)).toBe(true);
  });
  it('is over when nobody can say when it was asked, or the clock went backwards', () => {
    expect(handBackExpired(undefined, 5)).toBe(true);
    expect(handBackExpired(1_000_000, 999_999)).toBe(true);
  });
  it('keeps its turn: a different request arriving meanwhile is the one refused', () => {
    expect(secondRequest(first, { what: 'gog-sign-in', to: '/home/me/.cache/a/gog.json' }, 1_000_500)).toBe('refuse');
    expect(secondRequest(first, { what: 'steam-library', to: '/home/other/steam.json' }, 1_000_500)).toBe('refuse');
    expect(secondRequest(first, { what: 'gog-sign-in', to: first.to }, 1_000_500)).toBe('refuse');
  });
  it('is the same request when asked again for the same thing into the same file', () => {
    expect(secondRequest(first, { what: first.what, to: first.to }, 1_000_500)).toBe('same');
  });
  it('gives way once nothing is waiting, or what was has waited too long', () => {
    const late = 1_000_000 + HAND_BACK_WAIT_MS;
    expect(secondRequest(null, first, 5)).toBe('take');
    expect(secondRequest(first, { what: 'gog-sign-in', to: '/home/me/.cache/a/gog.json' }, late)).toBe('take');
    expect(secondRequest(first, { what: first.what, to: first.to }, late)).toBe('take');
    expect(secondRequest({ what: first.what, to: first.to }, first, 5)).toBe('take');
  });
});

describe('the mark that says a request was taken up', () => {
  it('is made only in a folder nobody but its owner can write to', () => {
    expect(markAllowedIn(0o40700)).toBe(true);
    expect(markAllowedIn(0o40755)).toBe(true);
    expect(markAllowedIn(0o41777)).toBe(false);
    expect(markAllowedIn(0o40775)).toBe(false);
    expect(markAllowedIn(0o40757)).toBe(false);
  });
});

describe('a sign-in asked for by another program', () => {
  it('is asked for by its own name, and uses the addresses GOG gives launchers to sign in with', () => {
    const ask = handBackFrom(['--hand-back=gog-sign-in', '--hand-back-to=/home/me/.cache/x/gog.json']);
    expect(ask).toEqual({ what: 'gog-sign-in', to: '/home/me/.cache/x/gog.json', at: GOG });
    expect(new URL(GOG.signIn).hostname).toBe('auth.gog.com');
    expect(GOG.done).toBe('https://embed.gog.com/on_login_success');
  });

  it("takes the one-time code only from the site's own done address", () => {
    expect(signInCode('https://embed.gog.com/on_login_success?origin=client&code=Abc_123-xyz', GOG)).toBe(
      'Abc_123-xyz',
    );
    // No code yet; a host that only begins like it; the address only mentioned; another path; odd letters.
    expect(signInCode('https://embed.gog.com/on_login_success?origin=client', GOG)).toBeNull();
    expect(signInCode('https://embed.gog.com.example.org/on_login_success?code=Abc_123-xyz', GOG)).toBeNull();
    expect(signInCode('https://example.org/?https://embed.gog.com/on_login_success?code=Abc_123-xyz', GOG)).toBeNull();
    expect(signInCode('https://embed.gog.com/on_login_success/more?code=Abc_123-xyz', GOG)).toBeNull();
    expect(signInCode('https://embed.gog.com/on_login_success?code=short', GOG)).toBeNull();
    expect(signInCode('https://embed.gog.com/on_login_success?code=Abc_123-xyz%22%7D', GOG)).toBeNull();
    expect(signInCode('not an address', GOG)).toBeNull();
    // Steam's addresses have no such place: nothing there is ever taken for a code.
    expect(signInCode('https://store.steampowered.com/?code=Abc_123-xyz', STEAM)).toBeNull();
  });

  it('writes the code and nothing else, and only a code that is one', () => {
    expect(signInAnswer('Abc_123-xyz')).toBe('{"code":"Abc_123-xyz"}');
    expect(signInAnswer('Abc"},{"x":"1')).toBeNull();
    expect(signInAnswer('')).toBeNull();
  });
});

describe('pointing a scripted run at a stand-in for the site', () => {
  const args = [
    '--hand-back=steam-library',
    '--hand-back-to=/tmp/a.json',
    '--hand-back-site=http://127.0.0.1:4000/pretend',
  ];

  it("is only for a scripted run: otherwise the addresses are Steam's own", () => {
    expect(handBackFrom(args)?.at).toEqual(STEAM);
    expect(handBackFrom(args, true)?.at).toEqual({
      signIn: 'http://127.0.0.1:4000/pretend/login/',
      home: 'http://127.0.0.1:4000/pretend/',
      owned: 'http://127.0.0.1:4000/pretend/dynamicstore/userdata/',
      done: 'http://127.0.0.1:4000/pretend/on_login_success',
    });
  });

  it("is only ever this machine's own address", () => {
    for (const base of [
      'https://example.org',
      'http://127.0.0.1.example.org:80',
      'http://localhost:4000',
      'http://127.0.0.1:4000@example.org',
      'http://127.0.0.1:4000/a?b',
      'http://10.0.0.2:4000',
      undefined,
    ]) {
      expect(standInAt(base)).toBeNull();
    }
    const at = standInAt('http://127.0.0.1:4000/pretend');
    expect(at && steamStorePage('http://127.0.0.1:4000/pretend/', at)).toBe(true);
    expect(at && steamStorePage('http://127.0.0.1:4000/pretend/login/', at)).toBe(false);
    expect(at && steamStorePage('http://127.0.0.1:4001/pretend/', at)).toBe(false);
    expect(at && steamStorePage('https://store.steampowered.com/', at)).toBe(false);
  });
});

describe('reading who is signed in to Steam', () => {
  const page = (info: string): string =>
    `<html><body><div id="application_config" data-config="{}" data-userinfo="${info.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" data-other="x"></div></body></html>`;

  it('finds the account number of a signed-in page', () => {
    expect(steamAccount(page('{"logged_in":true,"steamid":"76561198000000001","country_code":"CA"}'))).toBe(
      '76561198000000001',
    );
  });

  it('finds nobody on a signed-out page, a page without the element, or one that says odd things', () => {
    expect(steamAccount(page('{"logged_in":false,"country_code":"CA"}'))).toBeNull();
    expect(steamAccount('<html><body>Sign in</body></html>')).toBeNull();
    expect(steamAccount(page('{"logged_in":true,"steamid":"me"}'))).toBeNull();
    expect(steamAccount(page('{"logged_in":"true","steamid":"76561198000000001"}'))).toBeNull();
    expect(steamAccount(page('not json'))).toBeNull();
  });

  it('looks only once past the sign-in page of the store itself', () => {
    expect(steamStorePage('https://store.steampowered.com/')).toBe(true);
    expect(steamStorePage('https://store.steampowered.com/app/620/')).toBe(true);
    expect(steamStorePage('https://store.steampowered.com/login/?redir=')).toBe(false);
    expect(steamStorePage('http://store.steampowered.com/')).toBe(false);
    expect(steamStorePage('https://store.steampowered.com.example.org/')).toBe(false);
    expect(steamStorePage('https://steamcommunity.com/')).toBe(false);
    expect(steamStorePage('nonsense')).toBe(false);
  });
});

describe('the answer written to the file', () => {
  it('is the account number and the ids owned, and nothing else Steam said', () => {
    const said = { rgOwnedApps: [440, 570, 'x', -1, 1.5, 99999999999], rgWishlist: [1], rgOwnedPackages: [7] };
    expect(steamAnswer('76561198000000001', said)).toBe('{"steamid":"76561198000000001","owned":[440,570]}');
    expect(steamAnswer('76561198000000001', { rgOwnedApps: [] })).toBe('{"steamid":"76561198000000001","owned":[]}');
  });

  it('is nothing when Steam did not answer with a list', () => {
    expect(steamAnswer('76561198000000001', {})).toBeNull();
    expect(steamAnswer('76561198000000001', null)).toBeNull();
    expect(steamAnswer('76561198000000001', '<html>')).toBeNull();
    expect(steamAnswer('me', { rgOwnedApps: [] })).toBeNull();
  });

  it('says so when the person said no', () => {
    expect(DECLINED).toBe('{"declined":true}');
  });
});

describe('telling "nobody is signed in" from "this page can no longer be read"', () => {
  const page = (info: string): string =>
    `<div id="application_config" data-config="{}" data-userinfo="${info.replace(/"/g, '&quot;')}"></div>`;
  it('says who is signed in, or that nobody is', () => {
    expect(steamWho(page('{"logged_in":true,"steamid":"76561198000000001"}'))).toEqual({
      steamid: '76561198000000001',
    });
    expect(steamWho(page('{"logged_in":false,"country_code":"CA"}'))).toBe('nobody');
  });
  it('says so when the page does not say either in the way known here', () => {
    expect(steamWho('<html><body><div id="app"></div></body></html>')).toBe('unreadable');
    expect(steamWho('<div id="application_config" data-config="{}"></div>')).toBe('unreadable');
    expect(steamWho(page('not json'))).toBe('unreadable');
    expect(steamWho(page('{"logged_in":true}'))).toBe('unreadable');
    expect(steamWho(page('{"logged_in":true,"steamid":"me"}'))).toBe('unreadable');
    expect(steamWho(page('{"signedIn":true}'))).toBe('unreadable');
  });
});
