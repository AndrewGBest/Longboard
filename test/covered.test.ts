// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isCovered, uncovered } from '../src/layer/spatial/covered';
import { SpatialNavigator } from '../src/layer/spatial/navigator';

// jsdom has no layout: rectangles come from data-rect="left,top,width,height", and what is on top at a point
// is the element there with the highest data-z (its own or the nearest ancestor's), the later in the page
// winning a tie. data-through marks what lets the pointer through.
const original = document.elementFromPoint;
function installLayout(): void {
  Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
    const [left = 0, top = 0, width = 0, height = 0] = (this.getAttribute('data-rect') ?? '').split(',').map(Number);
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) };
  };
  Element.prototype.scrollIntoView = () => undefined;
  document.elementFromPoint = (x: number, y: number): Element | null => {
    let best: Element | null = null;
    let bestZ = -Infinity;
    for (const el of document.body.querySelectorAll('[data-rect]')) {
      if (el.closest('[data-through]')) continue;
      const r = el.getBoundingClientRect();
      if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
      const z = Number(el.closest('[data-z]')?.getAttribute('data-z') ?? 0);
      if (z >= bestZ) {
        best = el;
        bestZ = z;
      }
    }
    return best;
  };
}
beforeEach(installLayout);
afterEach(() => {
  document.elementFromPoint = original;
});
const $ = (id: string): Element => document.getElementById(id)!;
const ids = (els: Element[]): string[] => els.map((e) => e.id).sort();

const PAGE = `
  <header id="bar" style="position:sticky" data-z="5" data-rect="0,0,1024,80"><a href="#" id="menu" data-rect="20,20,100,40">Menu</a></header>
  <main id="main" data-rect="0,0,1024,3000">
    <a href="#" id="under-bar" data-rect="20,10,200,50">Scrolled under the bar</a>
    <a href="#" id="half-under" data-rect="300,50,200,60">Half under the bar</a>
    <a href="#" id="open" data-rect="20,200,200,60">In the open</a>
    <a href="#" id="under-banner" data-rect="20,660,200,50">Under the banner</a>
    <a href="#" id="under-popup" data-rect="420,320,150,50">Under the pop-up</a>
    <a href="#" id="far-down" data-rect="20,2000,200,60">Far down the page</a>
  </main>
  <aside id="side" style="position:fixed" data-z="3" data-rect="900,80,124,688">
    <a href="#" id="side-open" data-rect="910,100,100,40">Side</a><a href="#" id="side-under" data-rect="910,700,100,40">Side, under the banner</a></aside>
  <div id="banner" style="position:fixed" data-z="9" data-rect="0,640,1024,128"><p data-rect="20,650,600,30">We use cookies.</p><button id="agree" data-rect="800,670,120,50">Agree</button></div>
  <div id="popup" style="position:absolute" data-z="7" data-rect="362,234,300,300"><button id="shut" data-rect="600,244,50,50">Close</button></div>`;

describe('the covered rule', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE;
  });

  it('says what lies wholly under a pop-up is covered, whether the pop-up scrolls with the page or is pinned', () => {
    expect(isCovered($('under-popup'), window)).toBe(true);
    ($('popup') as HTMLElement).style.position = 'fixed';
    expect(isCovered($('under-popup'), window)).toBe(true);
  });

  it('does not count a bar pinned to an edge over what scrolls: the highlight scrolls it out', () => {
    expect(isCovered($('under-bar'), window)).toBe(false);
    expect(isCovered($('under-banner'), window)).toBe(false);
  });

  it('counts such a bar over what is pinned too, which no scrolling brings out', () => {
    expect(isCovered($('side-under'), window)).toBe(true);
    expect(isCovered($('side-open'), window)).toBe(false);
  });

  it('leaves alone what is in the open, only partly under, in front itself, or off the screen', () => {
    for (const id of ['open', 'half-under', 'menu', 'agree', 'shut', 'far-down'])
      expect(isCovered($(id), window), id).toBe(false);
  });

  it('keeps what the navigator offers to what can be reached', () => {
    const nav = new SpatialNavigator(document, {});
    const always = ['far-down', 'half-under', 'menu', 'open', 'side-open', 'under-banner', 'under-bar'];
    expect(ids(nav.candidates())).toEqual([...always, 'agree', 'shut'].sort());
    $('banner').remove();
    $('popup').remove();
    expect(ids(nav.candidates())).toEqual([...always, 'side-under', 'under-popup'].sort());
  });

  it('does not count a layer that lets the pointer through', () => {
    $('popup').setAttribute('data-through', '');
    expect(isCovered($('under-popup'), window)).toBe(false);
  });

  it('does not count a control that lets the pointer through itself', () => {
    ($('under-popup') as HTMLElement).style.pointerEvents = 'none';
    expect(isCovered($('under-popup'), window)).toBe(false);
  });
});

describe('the covered rule and one widget', () => {
  it('keeps a toggle under its own drawn switch, and a link under its card’s stretched link', () => {
    document.body.innerHTML = `
      <label id="toggle" data-rect="20,20,120,40"><input type="checkbox" id="box" data-rect="20,20,60,40"><span id="drawn" style="position:absolute" data-z="2" data-rect="20,20,60,40"></span></label>
      <div id="card" style="position:relative" data-rect="20,200,600,300">
        <a href="#" id="more" data-rect="40,440,100,40">More</a>
        <a href="#" id="whole" data-z="1" data-rect="20,200,600,300">The whole card</a>
      </div>`;
    expect(isCovered($('box'), window)).toBe(false);
    expect(isCovered($('more'), window)).toBe(false);
  });

  it('counts what is off the screen as covered while a backdrop lies over the whole screen', () => {
    // A notice beside (not inside) a dark layer over everything, as a cookie notice may be.
    const page = `
      <main data-rect="0,0,1024,3000">
        <a href="#" id="top" data-rect="20,20,200,60">Top</a>
        <a href="#" id="peeking" data-rect="300,700,200,100">Peeking out at the bottom, under the notice</a>
        <a href="#" id="below" data-rect="20,1200,200,60">Below the screen</a>
        <a href="#" id="beside" data-rect="1100,100,200,60">Beside the screen</a>
        <div style="overflow:hidden" data-rect="300,520,200,30"><a href="#" id="cut" data-rect="300,550,200,30">Cut off by its box</a></div>
      </main>
      <div id="consent">
        <div id="dark" style="position:fixed" data-z="9" data-rect="0,0,1010,760"></div>
        <div id="notice" style="position:fixed" data-z="9" data-rect="0,600,1010,160">
          <button id="settings" data-rect="600,620,150,40">Settings</button><button id="accept" data-rect="600,680,150,40">Accept</button>
          <a href="#" id="further" data-rect="20,800,100,40">Further down the notice</a>
        </div>
      </div>`;
    document.body.innerHTML = page;
    const named = (): Element[] => ['top', 'peeking', 'below', 'beside', 'cut', 'settings', 'accept', 'further'].map($);
    let all = named();
    expect(ids(uncovered(all, window))).toEqual(['accept', 'further', 'settings']);
    // Without the dark layer the notice is a bar at the bottom, and the page is the page.
    $('dark').remove();
    expect(ids(uncovered(all, window))).toEqual(ids(all));
    // A layer over only part of the screen leaves what is off the screen alone.
    document.body.innerHTML = page;
    $('dark').setAttribute('data-rect', '0,0,1010,500');
    all = named();
    expect(ids(uncovered(all, window))).toEqual(['accept', 'below', 'beside', 'cut', 'further', 'peeking', 'settings']);
  });

  it('gives the list back whole when a layer that holds nothing covers all of it', () => {
    document.body.innerHTML = `
      <main data-rect="0,0,1024,768"><a href="#" id="one" data-rect="20,20,200,60">One</a><a href="#" id="two" data-rect="20,120,200,60">Two</a></main>
      <div id="catcher" style="position:fixed" data-z="9" data-rect="0,0,1024,768"></div>`;
    expect(isCovered($('one'), window)).toBe(true);
    expect(ids(uncovered([$('one'), $('two')], window))).toEqual(['one', 'two']);
  });
});
