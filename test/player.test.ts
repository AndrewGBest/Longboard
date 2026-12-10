// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  coversPicture,
  findMainVideo,
  pageVideo,
  passedOver,
  isPlayerActive,
  playControl,
  playerScope,
  isSeekBar,
  tracksPlayback,
  playerIsOwnPage,
  isFullScreenButton,
  shownPlayerRoot,
  restingPoint,
  samePlaceAsPicture,
  scrollsAround,
} from '../src/layer/player';
import { isVisible } from '../src/layer/spatial/visibility';
import { SpatialNavigator } from '../src/layer/spatial/navigator';
import {
  cdpKey,
  strayKeyCode,
  InjectedKeys,
  isNativePlayerKey,
  playerKeyFor,
  playerKeyInfo,
} from '../src/shared/player-keys';
import { PLAYER_KEY_NAMES } from '../src/shared/profile';

// jsdom has no layout, so each test gives its videos a size by hand.
function video(id: string, w: number, h: number, opts: { muted?: boolean; playing?: boolean } = {}): string {
  return `<video id="${id}" data-w="${w}" data-h="${h}" ${opts.muted ? 'muted' : ''} data-playing="${opts.playing ?? true}"></video>`;
}

function mount(markup: string): void {
  document.body.innerHTML = markup;
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true });
  for (const v of document.querySelectorAll('video')) {
    const w = Number(v.dataset['w']);
    const h = Number(v.dataset['h']);
    v.getBoundingClientRect = () => ({
      width: w,
      height: h,
      left: 0,
      top: 0,
      right: w,
      bottom: h,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    v.muted = v.hasAttribute('muted');
    const playing = v.dataset['playing'] === 'true';
    Object.defineProperty(v, 'paused', { value: !playing, configurable: true });
    Object.defineProperty(v, 'readyState', { value: 4, configurable: true });
  }
}

describe('findMainVideo', () => {
  beforeEach(() => (document.body.innerHTML = ''));

  it('finds a large unmuted video with no adapter', () => {
    mount(video('main', 1280, 720));
    expect(findMainVideo(document)?.id).toBe('main');
    expect(isPlayerActive(document)).toBe(true);
  });

  it('ignores small videos', () => {
    mount(video('thumb', 320, 180));
    expect(findMainVideo(document)).toBeNull();
  });

  it('does not take a muted full-width background trailer for the player', () => {
    mount(video('trailer', 1280, 660, { muted: true }));
    expect(findMainVideo(document)).toBeNull();
    expect(isPlayerActive(document)).toBe(false);
  });

  // Shape seen on the live site: a title page with an unmuted-able trailer and an empty player container.
  it('with a player root, only videos inside it count', () => {
    mount(
      `<div class="hero">${video('trailer', 1280, 660)}</div><div id="player">${video('real', 0, 0, { playing: false })}</div>`,
    );
    expect(findMainVideo(document, ['#player'])).toBeNull();
    mount(`<div class="hero">${video('trailer', 1280, 660)}</div><div id="player">${video('real', 1280, 720)}</div>`);
    expect(findMainVideo(document, ['#player'])?.id).toBe('real');
  });

  it('falls back to the generic rule when the adapter selector matches nothing or is invalid', () => {
    mount(video('main', 1280, 720));
    expect(findMainVideo(document, ['#gone', ':::bad'])?.id).toBe('main');
  });
});

describe('player keys', () => {
  it('maps only the known keys', () => {
    expect(playerKeyInfo('playPause')).toEqual({ code: 'Space', domKey: ' ' });
    expect(playerKeyInfo('seekBack')?.code).toBe('Left');
    expect(playerKeyInfo('seekForward')?.code).toBe('Right');
    expect(playerKeyInfo('close')).toEqual({ code: 'Escape', domKey: 'Escape' });
    expect(playerKeyInfo('backspace')?.code).toBe('Backspace');
    expect(playerKeyInfo('enter')).toEqual({ code: 'Enter', domKey: 'Enter', char: '\r' });
    for (const bad of ['Tab', 'F5', 'a', 'toString', '__proto__', '', 5, null, undefined, {}]) {
      expect(playerKeyInfo(bad)).toBeNull();
    }
  });

  it('knows every key a profile may name for a player, and nothing a profile may not', () => {
    for (const name of PLAYER_KEY_NAMES) expect(playerKeyInfo(name), name).not.toBeNull();
    expect(playerKeyInfo('k')).toEqual({ code: 'k', domKey: 'k' });
  });

  it("takes a site's own keys into account when deciding what is already the right key", () => {
    const keys = { playPause: 'k', back: 'j', forward: 'l' } as const;
    expect(isNativePlayerKey('k', { type: 'playPause' }, keys)).toBe(true);
    expect(isNativePlayerKey(' ', { type: 'playPause' }, keys)).toBe(false);
    expect(isNativePlayerKey('l', { type: 'seek', seconds: 10 }, keys)).toBe(true);
    expect(isNativePlayerKey('ArrowRight', { type: 'seek', seconds: 10 }, keys)).toBe(false);
  });

  it('maps actions to player keys', () => {
    expect(playerKeyFor({ type: 'playPause' })).toBe('playPause');
    expect(playerKeyFor({ type: 'seek', seconds: -10 })).toBe('seekBack');
    expect(playerKeyFor({ type: 'seek', seconds: 10 })).toBe('seekForward');
    expect(playerKeyFor({ type: 'select' })).toBeNull();
  });

  // Found on the live site: handling Space and then pressing Space delivered it twice, so pause undid itself.
  it('recognises a physical key that is already the right one', () => {
    expect(isNativePlayerKey(' ', { type: 'playPause' })).toBe(true);
    expect(isNativePlayerKey('ArrowRight', { type: 'seek', seconds: 10 })).toBe(true);
    expect(isNativePlayerKey('ArrowRight', { type: 'seek', seconds: -10 })).toBe(false);
    expect(isNativePlayerKey('Enter', { type: 'playPause' })).toBe(false);
    expect(isNativePlayerKey('MediaPlayPause', { type: 'playPause' })).toBe(false);
  });

  it('lets an expected key through exactly once', () => {
    const k = new InjectedKeys(1000);
    k.expect(' ', 0);
    expect(k.consume('ArrowLeft', 10)).toBe(false);
    expect(k.consume(' ', 10)).toBe(true);
    expect(k.consume(' ', 20)).toBe(false);
  });

  it('forgets an expected key that never arrived', () => {
    const k = new InjectedKeys(1000);
    k.expect('ArrowRight', 0);
    expect(k.consume('ArrowRight', 1001)).toBe(false);
  });
});

describe('player scope', () => {
  const size = (el: Element, w: number, h: number, left = 0, top = 0): void => {
    el.getBoundingClientRect = () => ({
      width: w,
      height: h,
      left,
      top,
      right: left + w,
      bottom: top + h,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  };

  it('is the adapter root when the video is inside it', () => {
    mount(`<div id="player"><div>${video('real', 1280, 720)}</div></div>`);
    const v = document.getElementById('real') as HTMLVideoElement;
    expect(playerScope(v, ['#player']).id).toBe('player');
  });

  it('without an adapter, climbs to the highest ancestor that fits the viewport', () => {
    mount(`<main id="page"><div id="shell"><div id="inner">${video('real', 1280, 720)}</div></div></main>`);
    size(document.getElementById('inner')!, 1280, 720);
    size(document.getElementById('shell')!, 1280, 720);
    size(document.getElementById('page')!, 1280, 3000);
    const v = document.getElementById('real') as HTMLVideoElement;
    expect(playerScope(v).id).toBe('shell');
  });

  it('climbs no higher than twice the picture, nor into the box the page scrolls in', () => {
    // A page the window's size, scrolling in a box of its own, its player a third of the window.
    const page = (): HTMLVideoElement => {
      mount(
        `<div id="root"><div id="scroller" style="overflow-y:auto"><div id="wrap"><div id="player">${video('real', 640, 360)}</div><button id="follow">Follow</button></div></div></div>`,
      );
      size(document.getElementById('player')!, 640, 360);
      size(document.getElementById('wrap')!, 1200, 660);
      size(document.getElementById('scroller')!, 1200, 660);
      size(document.getElementById('root')!, 1280, 720);
      return document.getElementById('real') as HTMLVideoElement;
    };
    // The wrapper is 3.4 times the picture: too big to be the player.
    expect(playerScope(page()).id).toBe('player');
    // Close to the picture's size, but the box the page scrolls in: not the player either.
    const v = page();
    const box = document.getElementById('scroller')!;
    size(document.getElementById('wrap')!, 700, 400);
    size(box, 700, 400);
    Object.defineProperty(box, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(box, 'scrollHeight', { value: 1400, configurable: true });
    expect(playerScope(v).id).toBe('wrap');
    // A full-window player is as before.
    mount(`<main id="page"><div id="shell"><div id="inner">${video('big', 1280, 720)}</div></div></main>`);
    size(document.getElementById('inner')!, 1280, 720);
    size(document.getElementById('shell')!, 1280, 720);
    size(document.getElementById('page')!, 1280, 720);
    expect(playerScope(document.getElementById('big') as HTMLVideoElement).id).toBe('page');
  });

  it('keeps navigation inside the scope and can start from a point', () => {
    mount(
      `<a href="#x" id="behind">x</a><div id="player"><button id="left">a</button><button id="mid">b</button></div>`,
    );
    size(document.getElementById('behind')!, 100, 40, 600, 300);
    size(document.getElementById('left')!, 40, 40, 100, 650);
    size(document.getElementById('mid')!, 40, 40, 620, 650);
    Element.prototype.scrollIntoView = () => undefined; // jsdom has none
    const nav = new SpatialNavigator(document, { scope: () => document.getElementById('player') });
    expect(nav.candidates().map((e) => e.id)).toEqual(['left', 'mid']);
    expect(nav.moveFrom({ x: 640, y: 360 }, 'down')).toBe(true);
    expect(nav.focused?.id).toBe('mid');
    nav.move('left');
    expect(nav.focused?.id).toBe('left');
  });
});

describe('playerIsOwnPage', () => {
  it('is true when the player has an address of its own', () => {
    expect(playerIsOwnPage('https://example.com/browse/title-1', 'https://example.com/play/abc')).toBe(true);
  });
  it('is false for a player laid over the page it was started from', () => {
    expect(playerIsOwnPage('https://example.com/detail/1?x=1', 'https://example.com/detail/1?autoplay=1#t')).toBe(
      false,
    );
  });
  it('is false when nothing was browsed first, or an address cannot be read', () => {
    expect(playerIsOwnPage(null, 'https://example.com/play/abc')).toBe(false);
    expect(playerIsOwnPage('nonsense', 'https://example.com/play/abc')).toBe(false);
  });
});

describe('tracksPlayback', () => {
  const video = (at: number, length: number): HTMLVideoElement => {
    const v = document.createElement('video');
    Object.defineProperty(v, 'currentTime', { value: at });
    Object.defineProperty(v, 'duration', { value: length });
    return v;
  };
  const knob = (html: string): Element => {
    document.body.innerHTML = html;
    return document.body.firstElementChild!;
  };

  it('knows a progress knob by its standing where the video stands, whatever its units', () => {
    const v = video(274, 1610);
    expect(
      tracksPlayback(knob('<button role="slider" aria-valuemax="1609766" aria-valuenow="274428"></button>'), v),
    ).toBe(true);
    expect(
      tracksPlayback(knob('<div role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="17"></div>'), v),
    ).toBe(true);
    expect(tracksPlayback(knob('<input type="range" max="1610" value="274">'), v)).toBe(true);
  });

  it('does not take a volume control for one, nor anything that is not a slider', () => {
    const v = video(274, 1610);
    expect(tracksPlayback(knob('<div role="slider" aria-valuemax="100" aria-valuenow="80"></div>'), v)).toBe(false);
    expect(tracksPlayback(knob('<button aria-valuemax="1610" aria-valuenow="274"></button>'), v)).toBe(false);
    expect(tracksPlayback(knob('<div role="slider"></div>'), v)).toBe(false);
  });

  it('says no while the video has no length', () => {
    expect(tracksPlayback(knob('<div role="slider" aria-valuemax="100" aria-valuenow="0"></div>'), video(0, NaN))).toBe(
      false,
    );
  });
});

describe('isSeekBar', () => {
  const sized = (markup: string, width: number): Element => {
    document.body.innerHTML = markup;
    const el = document.body.firstElementChild!;
    el.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: width,
      bottom: 20,
      width,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    return el;
  };
  it('is a slider that spans most of the screen', () => {
    Object.defineProperty(window, 'innerWidth', { value: 960, configurable: true });
    expect(isSeekBar(sized('<div role="slider"></div>', 900), window)).toBe(true);
    expect(isSeekBar(sized('<input type="range">', 700), window)).toBe(true);
  });
  it('is not a volume slider or a wide button', () => {
    Object.defineProperty(window, 'innerWidth', { value: 960, configurable: true });
    expect(isSeekBar(sized('<div role="slider"></div>', 80), window)).toBe(false);
    expect(isSeekBar(sized('<button></button>', 900), window)).toBe(false);
  });
  it('is a thin strip across most of the screen that does not say what it is, and nothing shorter or plainly something else', () => {
    Object.defineProperty(window, 'innerWidth', { value: 960, configurable: true });
    expect(isSeekBar(sized('<div class="progress"></div>', 924), window)).toBe(true);
    expect(isSeekBar(sized('<div class="progress"></div>', 500), window)).toBe(false);
    expect(isSeekBar(sized('<a href="#"></a>', 924), window)).toBe(false);
    expect(isSeekBar(sized('<input type="text">', 924), window)).toBe(false);
    expect(isSeekBar(sized('<div role="button"></div>', 924), window)).toBe(false);
  });
});

describe('landing in a player', () => {
  const at = (html: string, rect: [number, number, number, number]): Element => {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    const el = holder.firstElementChild as Element;
    const [left, top, width, height] = rect;
    el.getBoundingClientRect = () => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
    return el;
  };
  const w = window.innerWidth;
  const h = window.innerHeight;

  it('does not count a button laid over the whole picture as a control', () => {
    expect(coversPicture(at('<button></button>', [0, 0, w, h]), window)).toBe(true);
    expect(coversPicture(at('<button></button>', [0, h - 80, w, 60]), window)).toBe(false);
    expect(coversPicture(at('<video controls></video>', [0, 0, w, h]), window)).toBe(false);
  });

  it('takes the button named Play or Pause in the lower part of the screen', () => {
    const close = at('<button aria-label="Close"></button>', [20, 20, 40, 40]);
    const back = at('<button aria-label="Back 10 seconds"></button>', [20, h - 60, 40, 40]);
    const next = at('<button aria-label="Play next episode"></button>', [80, h - 60, 40, 40]);
    const pause = at('<button aria-label="Pause"></button>', [w / 2, h - 60, 40, 40]);
    expect(playControl([close, back, next, pause], window)).toBe(pause);
  });

  it('with no name to go by takes the first button of the lowest row, never a slider', () => {
    const close = at('<button></button>', [20, 20, 40, 40]);
    const bar = at('<div role="slider"></div>', [0, h - 50, w, 4]);
    const first = at('<button></button>', [30, h - 40, 40, 40]);
    const second = at('<button></button>', [90, h - 40, 40, 40]);
    const above = at('<button></button>', [10, h - 120, 40, 40]);
    expect(playControl([close, bar, second, first, above], window)).toBe(first);
  });

  it('for a player in a longer page, goes by the lower part of its picture, not of the screen', () => {
    const picture = { top: 60, bottom: 380 };
    const pause = at('<button aria-label="Pause (space)"></button>', [60, 340, 32, 32]);
    const addOn = at('<button></button>', [580, 200, 20, 20]);
    expect(playControl([addOn, pause], window)).toBe(null);
    expect(playControl([addOn, pause], window, picture)).toBe(pause);
  });

  it('is nothing when the lower part of the screen has no buttons', () => {
    expect(playControl([at('<button></button>', [20, 20, 40, 40])], window)).toBe(null);
  });
});

describe('a player key for the channel that reaches frames', () => {
  it('names the key, its code and its number, with the character where the browser acts on one', () => {
    expect(cdpKey(playerKeyInfo('playPause'))).toEqual({
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      nativeVirtualKeyCode: 32,
      text: ' ',
    });
    expect(cdpKey(playerKeyInfo('seekBack'))).toEqual({
      key: 'ArrowLeft',
      code: 'ArrowLeft',
      windowsVirtualKeyCode: 37,
      nativeVirtualKeyCode: 37,
    });
    expect(cdpKey(playerKeyInfo('close'))).toEqual({
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27,
    });
    expect(cdpKey({ domKey: 'k' })).toEqual({
      key: 'k',
      code: 'KeyK',
      windowsVirtualKeyCode: 75,
      nativeVirtualKeyCode: 75,
      text: 'k',
    });
  });
  it('is nothing for no key or one it does not know', () => {
    expect(cdpKey(null)).toBe(null);
    expect(cdpKey({ domKey: 'F13' })).toBe(null);
  });
});

describe('a key passed on from the page to the screen in front', () => {
  it('is named the way the app sends keys, and only the keys a screen uses', () => {
    expect(
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace', ' '].map(strayKeyCode),
    ).toEqual(['Up', 'Down', 'Left', 'Right', 'Enter', 'Escape', 'Backspace', 'Space']);
    expect(strayKeyCode('a')).toBe('a');
    expect([strayKeyCode('Shift'), strayKeyCode('F5'), strayKeyCode('ContextMenu'), strayKeyCode('')]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('a big player in a longer page', () => {
  it('knows when a move went from one side of the picture to the other without stopping', () => {
    const picture = { top: 237, bottom: 759 };
    expect(passedOver({ top: 899, bottom: 950 }, { top: 110, bottom: 130 }, picture, 'up')).toBe(true);
    expect(passedOver({ top: 110, bottom: 130 }, { top: 899, bottom: 950 }, picture, 'down')).toBe(true);
    // Landing on something inside the picture is stopping in it.
    expect(passedOver({ top: 899, bottom: 950 }, { top: 690, bottom: 730 }, picture, 'up')).toBe(false);
    // Moving about on one side of it is not passing it.
    expect(passedOver({ top: 1061, bottom: 1200 }, { top: 899, bottom: 950 }, picture, 'up')).toBe(false);
    expect(passedOver({ top: 899, bottom: 950 }, { top: 110, bottom: 130 }, picture, 'down')).toBe(false);
  });

  it("finds the page's big video by its whole box, scrolled away or not, and no small or muted one", () => {
    const size = (v: Element, top: number, w: number, h: number): void => {
      v.getBoundingClientRect = () => ({
        left: 0,
        top,
        width: w,
        height: h,
        right: w,
        bottom: top + h,
        x: 0,
        y: top,
        toJSON: () => ({}),
      });
    };
    document.body.innerHTML = '<video id="small"></video><video id="big"></video><video id="quiet" muted></video>';
    const [small, big, quiet] = [...document.querySelectorAll('video')] as HTMLVideoElement[];
    quiet!.muted = true;
    size(small!, 0, 200, 100);
    size(big!, -2000, window.innerWidth * 0.95, window.innerHeight * 0.95);
    size(quiet!, 0, window.innerWidth, window.innerHeight);
    expect(pageVideo(document)?.id).toBe('big');
    size(big!, 0, 300, 200);
    expect(pageVideo(document)).toBe(null);
  });
});

describe('a player in a page that scrolls in a box', () => {
  const box = (el: Element, left: number, top: number, width: number, height: number): void => {
    el.getBoundingClientRect = () => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  };

  it('is in a longer page when a box round it scrolls up and down over much more than it shows', () => {
    document.body.innerHTML = '<div id="main" style="overflow-y:auto"><div><video id="v"></video></div></div>';
    const main = document.getElementById('main')!;
    const v = document.getElementById('v')!;
    Object.defineProperty(main, 'clientHeight', { value: 480, configurable: true });
    Object.defineProperty(main, 'scrollHeight', { value: 700, configurable: true });
    expect(scrollsAround(v, window)).toBe(true);
    Object.defineProperty(main, 'scrollHeight', { value: 560, configurable: true });
    expect(scrollsAround(v, window)).toBe(false);
    main.style.overflowY = 'hidden';
    Object.defineProperty(main, 'scrollHeight', { value: 2000, configurable: true });
    expect(scrollsAround(v, window)).toBe(false);
  });

  it('takes what lies over the picture at its size for the picture, and nothing smaller or bigger', () => {
    document.body.innerHTML = '<video id="v"></video><iframe id="f"></iframe><div id="d"></div>';
    const v = document.getElementById('v')!;
    const f = document.getElementById('f')!;
    box(v, 50, 50, 572, 322);
    box(f, 50, 50, 572, 322);
    expect(samePlaceAsPicture(f, v)).toBe(true);
    box(f, 50, 300, 572, 72);
    expect(samePlaceAsPicture(f, v)).toBe(false);
    box(f, 0, 0, 962, 541);
    expect(samePlaceAsPicture(f, v)).toBe(false);
    expect(samePlaceAsPicture(v, v)).toBe(false);
  });
});

describe('controls marked hidden from assistive technology', () => {
  it('are hidden unless asked without that mark, but never when inert or transparent', () => {
    document.body.innerHTML =
      '<section id="s" aria-hidden="true"><button id="b">Pause</button></section><div inert><button id="i">x</button></div><div style="opacity:0"><button id="o">y</button></div>';
    for (const el of document.querySelectorAll('button'))
      el.getBoundingClientRect = () => ({
        left: 10,
        top: 10,
        width: 32,
        height: 32,
        right: 42,
        bottom: 42,
        x: 10,
        y: 10,
        toJSON: () => ({}),
      });
    const b = document.getElementById('b')!;
    expect(isVisible(b, window)).toBe(false);
    expect(isVisible(b, window, undefined, false)).toBe(true);
    expect(isVisible(document.getElementById('i')!, window, undefined, false)).toBe(false);
    expect(isVisible(document.getElementById('o')!, window, undefined, false)).toBe(false);
  });

  it('are reached where the navigator is told they show', () => {
    document.body.innerHTML =
      '<section id="s" aria-hidden="true"><button id="b">Pause</button></section><button id="other">Other</button>';
    for (const [id, left] of [
      ['b', 10],
      ['other', 200],
    ] as const)
      document.getElementById(id)!.getBoundingClientRect = () => ({
        left,
        top: 10,
        width: 32,
        height: 32,
        right: left + 32,
        bottom: 42,
        x: left,
        y: 10,
        toJSON: () => ({}),
      });
    const plain = new SpatialNavigator(document, {});
    expect(plain.candidates().map((e) => e.id)).toEqual(['other']);
    const told = new SpatialNavigator(document, { shownThoughHidden: (el) => el.id === 'b' });
    expect(told.candidates().map((e) => e.id)).toEqual(['b', 'other']);
    expect(told.shows(document.getElementById('b')!, window)).toBe(true);
  });
});

describe("a player's full-screen button", () => {
  const named = (html: string): boolean => {
    document.body.innerHTML = html;
    return isFullScreenButton(document.body.firstElementChild!);
  };
  it('is known by what it is called', () => {
    expect(named('<button aria-label="Toggle fullscreen"></button>')).toBe(true);
    expect(named('<button title="Full screen"></button>')).toBe(true);
    expect(named('<button>Enter full screen</button>')).toBe(true);
  });
  it('is not one that leaves full screen, nor anything else', () => {
    expect(named('<button aria-label="Exit full screen"></button>')).toBe(false);
    expect(named('<button aria-label="Picture in picture"></button>')).toBe(false);
    expect(named('<button aria-label="Settings"></button>')).toBe(false);
  });
});

describe("the site's player, shown before its video has started", () => {
  // jsdom has no layout: each box is given its size by hand.
  const sized = (markup: string): void => {
    document.body.innerHTML = markup;
    Object.defineProperty(window, 'innerWidth', { value: 960, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 540, configurable: true });
    for (const el of document.querySelectorAll<HTMLElement>('[data-box]')) {
      const [w, h] = el.dataset['box']!.split(',').map(Number) as [number, number];
      el.getBoundingClientRect = () => ({
        width: w,
        height: h,
        left: 0,
        top: 0,
        right: w,
        bottom: h,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
    }
  };
  it('is the player while it covers most of the window, whatever its video is doing', () => {
    sized('<div id="p" data-box="960,540"><video></video></div>');
    expect(shownPlayerRoot(document, ['#p'])?.id).toBe('p');
  });
  it('is not while it is put away or small, nor where no profile names one', () => {
    sized('<div id="p" data-box="0,0"></div><div id="q" data-box="300,200"></div>');
    expect(shownPlayerRoot(document, ['#p', '#q'])).toBeNull();
    sized('<div id="p" data-box="960,540"></div>');
    expect(shownPlayerRoot(document, [])).toBeNull();
    sized('<div id="p" style="opacity:0" data-box="960,540"></div>');
    expect(shownPlayerRoot(document, ['#p'])).toBeNull();
  });
});

describe('where the pointer rests in a player', () => {
  it('is on the picture, left of the middle, when nothing covers it there', () => {
    expect(restingPoint(1000, 500, () => false)).toEqual({ x: 100, y: 225 });
  });
  it('goes round a panel: a panel over the left half sends it to the right', () => {
    expect(restingPoint(1000, 500, (x) => x < 500)).toEqual({ x: 900, y: 225 });
  });
  it('is never the middle of the screen, where panels open', () => {
    const seen: Array<[number, number]> = [];
    restingPoint(1000, 500, (x, y) => (seen.push([x, y]), true));
    expect(seen.some(([x, y]) => x === 500 && y === 250)).toBe(false);
  });
  it('is null when every point is covered', () => {
    expect(restingPoint(1000, 500, () => true)).toBeNull();
  });
});
