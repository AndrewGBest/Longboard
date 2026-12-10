// Kinds of page: players, long articles, results, forms.
import { check, fail, sleep, until } from '../harness.mjs';
import { scenario, site } from './setup.mjs';

/** Runs this file's scenarios, one after another. */
export default async function run() {
  // A made-up player. Player control must reach the page as real key presses,
  // exactly once each, and the page's own controls must be usable.
  // The user config has one remapped key and one mistake that must be reported and ignored.
  await scenario(
    'a full-screen video',
    { url: `${site.origin}/player.html`, config: { keys: { F4: 'playPause', F6: 'explode' } } },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 400) => page.press(key, wait);
      await sleep(1500);
      check(
        'the fixture player is playing',
        await evaluate('!document.getElementById("v").paused && document.getElementById("v").currentTime > 0'),
        true,
      );

      await press(' ');
      check(
        'a physical Space reaches the player once and pauses',
        await evaluate('[__p.space, document.getElementById("v").paused]'),
        [1, true],
      );
      await press('Enter');
      check(
        'Enter becomes one Space key press and resumes',
        await evaluate('[__p.space, document.getElementById("v").paused]'),
        [2, false],
      );
      await press('F4');
      await press('F4');
      check(
        'a key remapped in config.json works, and a bad entry is reported',
        [await evaluate('__p.space'), /config\.json: key "F6": unknown action/.test(app.log)],
        [4, true],
      );
      await press('ArrowRight');
      await press('ArrowLeft');
      check('seek keys reach the player once each', await evaluate('[__p.left, __p.right]'), [1, 1]);
      check(
        'the layer did not move the picture itself',
        await evaluate('document.querySelector("[data-longboard-focus]") === null'),
        true,
      );

      await press('ArrowDown', 900);
      check(
        'down reveals the player controls and focuses one',
        [await focused(), (await evaluate('__p.moves')) > 0, await evaluate('document.hasFocus()')],
        ['pp', true, true],
      );
      await sleep(3000);
      check('the controls stay up while one has focus', await focused(), 'pp');
      await press('ArrowRight');
      check(
        'arrows move between controls instead of seeking',
        [await focused(), await evaluate('__p.right')],
        ['more', 1],
      );
      await press('Enter', 900);
      await press('ArrowUp');
      check('a styled option in the opened menu takes focus', ['optA', 'optB'].includes(await focused()), true);
      await press('Enter');
      check('and can be chosen', ['A', 'B'].includes(await evaluate('__p.option')), true);
      check(
        'the page behind the player was never focused',
        await evaluate('document.activeElement?.id !== "behind"'),
        true,
      );

      await press('Escape');
      check('first Back returns to the picture', [await focused(), await evaluate('__p.closed')], [null, 0]);
      await press('Escape', 600);
      check('second Back closes the open menu', await evaluate('[__p.escape, __p.closed]'), [1, 0]);
      await press('Escape', 600);
      check(
        'third Back closes the player and stays on the page',
        await evaluate('[__p.closed, location.pathname.endsWith("player.html")]'),
        [1, true],
      );
    },
  );

  // A made-up player whose progress bar is a track three pixels high with
  // buttons at either end. The bar must be reachable and movable with a remote.
  for (const [name, query] of [
    ['rows that only their own arrows move', ''],
    ['rows that hide what overflows and throw back any scroll', '?hidden'],
    ['rows whose Right arrow hangs just under them', '?hidden&below'],
  ])
    await scenario(name, { url: `${site.origin}/cliprow.html${query}` }, async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 400) => page.press(key, wait);
      const shown = () =>
        evaluate(
          '(() => { const r = document.querySelector("[data-longboard-focus]")?.getBoundingClientRect(); return !!r && r.left >= 0 && r.right <= innerWidth && scrollX === 0; })()',
        );
      await sleep(1200);
      await press('ArrowDown');
      for (let i = 0; i < 3; i++) await press('ArrowRight');
      check('right goes along the cards that show', await focused(), 'one-4');
      await press('ArrowRight', 2000);
      check(
        'right at the last card that shows turns the row by its own arrow, and the highlight takes the first new card',
        [await focused(), await shown()],
        ['one-5', true],
      );
      for (let i = 0; i < 3; i++) await press('ArrowRight');
      await press('ArrowRight', 2000);
      check('and again at the next end', [await focused(), await shown()], ['one-9', true]);
      await press('ArrowRight');
      await press('ArrowRight', 2000);
      check(
        'at the very end nothing more happens, and the page has not slid sideways',
        [await focused(), await shown()],
        ['one-10', true],
      );
      await press('ArrowLeft');
      await press('ArrowLeft', 2000);
      check('left at the first card that shows turns the row back', [await focused(), await shown()], ['one-8', true]);
      // Pressed again while the row is still sliding: the row is left to finish, and the press is not kept.
      await press('ArrowRight', 120);
      await press('ArrowRight', 120);
      await press('ArrowRight', 120);
      await press('ArrowRight', 2000);
      check('presses made while the row is sliding move nothing', [await focused(), await shown()], ['one-9', true]);
      await press('ArrowLeft', 2000);
      await press('ArrowDown');
      check(
        'down goes to the row below, which has not moved',
        [/^two-[1-4]$/.test(await focused()), await shown()],
        [true, true],
      );
    });

  await scenario('a pop-up that does not say it is modal', { url: `${site.origin}/softmodal.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, focused } = page;
    const press = (key, wait = 500) => page.press(key, wait);
    await sleep(1200);
    await press('ArrowDown');
    await press('ArrowRight');
    check('put away, its holder over the whole page keeps nothing from being reached', await focused(), 'card2');
    await press('Enter', 1500);
    check('OK on a card opens it, and the highlight goes in, at what it is for', await focused(), 'watch');
    await press('ArrowRight');
    await press('ArrowRight');
    await press('ArrowRight');
    await press('ArrowDown');
    await press('ArrowUp');
    check('the highlight stays in it', await focused(), 'close');
    await press('Escape', 2500);
    check(
      'Back closes it by its own Close button, and the highlight is back on the card',
      [
        await evaluate('__s.closed'),
        await evaluate('document.getElementById("manager").classList.contains("away")'),
        await focused(),
      ],
      [1, true, 'card2'],
    );
    await press('Enter', 1500);
    await press('Enter', 1500);
    check('OK on what it is for does it', [await evaluate('__s.watched'), await focused()], [1, 'card2']);
  });

  await scenario('things that do not close when asked', { url: `${site.origin}/stubborn.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, focused } = page;
    const press = (key, wait = 500) => page.press(key, wait);
    await sleep(1200);
    await press('ArrowDown');
    check('down goes to the first card', await focused(), 'card1');
    await press('Enter', 1500);
    check(
      'a pop-up that puts the cursor on its own close button is gone into at what it is for',
      await focused(),
      'play',
    );
    await press('Escape', 2500);
    check(
      'Back closes a pop-up that Escape leaves open, by its own close button, and the highlight is on the card drawn again',
      [
        await evaluate('getComputedStyle(document.getElementById("box")).display'),
        await focused(),
        await evaluate('__s.played'),
      ],
      ['none', 'card1', 0],
    );
    await press('ArrowUp');
    await press('ArrowRight');
    check('up and along the bar to the button with a menu', await focused(), 'more');
    await press('Enter', 1200);
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowRight');
    check('the highlight stays in the open menu, past its last entry and sideways', await focused(), 'm2');
    await press('Escape', 1500);
    check(
      'Back shuts a menu that Escape leaves open, and the highlight is on its button',
      [await evaluate('document.getElementById("more").getAttribute("aria-expanded")'), await focused()],
      ['false', 'more'],
    );
    await press('ArrowRight');
    await press('Enter', 1200);
    check('OK on the find button puts the highlight in the field it shows', await focused(), 'field');
    // The field is made invisible, not removed, when it loses the cursor.
    await evaluate('document.getElementById("field").blur(); 0');
    check(
      'when the page hides what has the highlight, the highlight goes back to what had it before',
      await until(focused, (id) => id === 'find', 30),
      'find',
    );
  });

  await scenario('a player whose progress knob only slides', { url: `${site.origin}/knob.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, focused } = page;
    const press = (key, wait = 500) => page.press(key, wait);
    await until(
      () => evaluate('__s.ready'),
      (v) => v === true,
      150,
    );
    await sleep(800);
    const mediaKey = async (key) => {
      await page.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key });
      await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
      await sleep(900);
    };
    await mediaKey('MediaFastForward');
    check(
      "with nothing highlighted, the remote's fast forward is the player's own skip",
      await evaluate('__s.skips'),
      1,
    );
    await press('ArrowDown', 900);
    check('down lands on the knob, small as it is', await focused(), 'knob');
    await press('ArrowRight', 1200);
    check(
      'right on a knob that only slides is pressed for the player, once the knob is seen to move nothing',
      [await focused(), await evaluate('__s.slides'), await evaluate('__s.skips')],
      ['knob', 1, 2],
    );
    await press('ArrowRight', 900);
    await press('ArrowLeft', 900);
    check(
      'a second such press marks the knob, and after that left and right go straight to the player',
      [await focused(), await evaluate('__s.slides'), await evaluate('__s.skips')],
      ['knob', 2, 2],
    );
    await press('ArrowDown');
    check('down goes to the buttons', ['play', 'sound'].includes(await focused()), true);
    const on = await focused();
    await mediaKey('MediaFastForward');
    await mediaKey('MediaTrackPrevious');
    await mediaKey('MediaRewind');
    check(
      "with the highlight on a button, the remote's fast forward and rewind still skip, and the highlight stays",
      [await focused(), await evaluate('__s.skips')],
      [on, 1],
    );
  });

  await scenario('a thin progress bar in a player', { url: `${site.origin}/scrub.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, focused } = page;
    const press = (key, wait = 500) => page.press(key, wait);
    await sleep(1500);
    await press('ArrowRight');
    check(
      "with nothing highlighted, right is the player's own key",
      [await focused(), await evaluate('__s.windowKeys')],
      [null, 1],
    );
    await press('ArrowDown', 900);
    check('down lands on the progress bar, thin as it is', await focused(), 'bar');
    await press('ArrowRight');
    await press('ArrowRight');
    await press('ArrowLeft');
    check(
      'left and right move the bar, once each, and the highlight stays on it',
      [await focused(), await evaluate('__s.at'), await evaluate('__s.windowKeys')],
      ['bar', 55, 1],
    );
    await press('ArrowDown');
    check("down again goes to a button in the bar's row", ['play', 'sound'].includes(await focused()), true);
    const first = await focused();
    await press(first === 'play' ? 'ArrowRight' : 'ArrowLeft');
    check('and from there the arrows come back to the bar', await focused(), 'bar');
    await press('Escape', 700);
    check('Back returns to the bare picture', await focused(), null);
    await press('ArrowUp', 900);
    check(
      'up brings the highlight to the play button, not the close button or the whole picture',
      await focused(),
      'play',
    );
    await press('ArrowUp');
    await press('ArrowUp');
    check('the button laid over the whole picture is never landed on', await focused(), 'x');
  });

  // A made-up player with a languages panel that opens over the middle of the
  // picture and stays open while the pointer is over it; Escape does not shut
  // it. (A film service's panel was photographed on a TV, 2026-12-08, that
  // could not be closed; the pointer's own highlight sat on its middle entry.)
  await scenario(
    'a panel over the picture that stays open under the pointer',
    { url: `${site.origin}/player.html?panel` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused, press } = page;
      await sleep(1500);
      await press('ArrowDown', 700);
      for (let i = 0; i < 6 && (await focused()) !== 'langs'; i++) await press('ArrowRight', 400);
      check('the highlight reaches the languages button', await focused(), 'langs');
      await press('Enter', 900);
      check('OK opens its panel', await evaluate('__p.panelOpen'), true);
      for (let i = 0; i < 4 && !String(await focused()).startsWith('lang-'); i++) await press('ArrowUp', 500);
      check('the highlight goes into the panel', String(await focused()).startsWith('lang-'), true);
      await sleep(2500);
      check('the panel stays open while the highlight is in it', await evaluate('__p.panelOpen'), true);
      for (let i = 0; i < 10 && String(await focused()).startsWith('lang-'); i++) await press('ArrowDown', 300);
      check(
        'the highlight can leave the panel for the other controls',
        ['pp', 'more', 'langs'].includes(await focused()),
        true,
      );
      await sleep(2500);
      check(
        'and the panel closes then, though the highlight stays on the controls and keeps them up',
        [await evaluate('__p.panelOpen'), (await focused()) !== null],
        [false, true],
      );
      for (let i = 0; i < 6 && (await focused()) !== 'langs'; i++) await press('ArrowRight', 300);
      await press('Enter', 900);
      for (let i = 0; i < 4 && !String(await focused()).startsWith('lang-'); i++) await press('ArrowUp', 500);
      check(
        'opened again, the highlight goes back into it',
        [await evaluate('__p.panelOpen'), String(await focused()).startsWith('lang-')],
        [true, true],
      );
      // Back pressed just as one of the movements that keep the controls up begins: its later steps must not put the pointer back.
      await evaluate(
        'new Promise((done) => { const at = __p.moves; const t = setInterval(() => { if (__p.moves > at) { clearInterval(t); done(); } }, 5); })',
      );
      await press('Escape', 1200);
      check(
        'Back closes the panel: the pointer is moved off it, and the player is still there',
        [await evaluate('__p.panelOpen'), await evaluate('__p.closed'), await focused()],
        [false, 0, null],
      );
      await sleep(1500);
      check('and the panel stays closed', await evaluate('__p.panelOpen'), false);
      await press('ArrowDown', 700);
      check('the arrows bring the controls back', (await focused()) !== null, true);
      check('without opening the panel again', await evaluate('__p.panelOpen'), false);
    },
  );

  // A made-up player that ignores its keys until it has been clicked, as a
  // sports network's live player was seen to (2026-11-23).
  await scenario(
    'a player that answers its keys only once clicked',
    { url: `${site.origin}/player.html?needsClick` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      await sleep(1500);
      await page.press('Enter', 1500);
      check(
        'OK pauses: the key did nothing, so the picture was clicked once',
        await evaluate('[document.getElementById("v").paused, __p.space, __p.clicks]'),
        [true, 0, 1],
      );
      await page.press('Enter', 1500);
      check(
        "OK again plays, by the player's own key now that it answers it, with no second click",
        await evaluate('[document.getElementById("v").paused, __p.space, __p.clicks]'),
        [false, 1, 1],
      );
      check(
        'no pointer was left on screen and nothing is highlighted',
        [await page.pointerAt(), await focused()],
        [null, null],
      );
    },
  );

  // Seen on a film service: its search box spreads over the menu when opened
  // and closes only on Escape with the cursor in it.
  await scenario('backing out of a search box without searching', { url: `${site.origin}/home.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate } = page;
    await sleep(800);
    await page.press('/', 700);
    check(
      'the search key puts the cursor in the search box, with the keyboard',
      [await evaluate('document.activeElement?.id'), await page.keyboardShown()],
      ['search', true],
    );
    await page.press('Escape', 900);
    check(
      'Back puts the keyboard away and, nothing having been typed, tells the site Escape once, in the box',
      [await page.keyboardShown(), await evaluate('__searchEscapes'), await evaluate('location.pathname')],
      [false, 1, '/home.html'],
    );
    await page.press('Enter', 700);
    await page.press('Enter', 700);
    check('with something typed', await evaluate('document.getElementById("search").value.length > 0'), true);
    await page.press('Escape', 900);
    check(
      'Back only puts the keyboard away: what was typed is a search someone may still want',
      [
        await page.keyboardShown(),
        await evaluate('__searchEscapes'),
        await evaluate('document.getElementById("search").value.length > 0'),
      ],
      [false, 1, true],
    );
  });

  // One site opened in place of another: the site being left is not what the
  // person watches while the new one is on its way.
  await scenario(
    'the whole window is covered while another site arrives',
    { url: `${site.origin}/home.html` },
    async (app) => {
      const page = await app.page(site.origin);
      const chrome = await app.chrome();
      const cover = () => chrome.evaluate('document.getElementById("cover-site")?.textContent ?? null');
      await sleep(1200);
      check('nothing covers a site that has come', await cover(), null);
      // Another site (this machine under its other name), asked for the way an app's entry asks.
      await app.again([`--url=http://localhost:${new URL(site.origin).port}/late-page`]);
      // Looked for as soon as it can be: starting a second copy can take
      // seconds on a slow machine (4.6 on a CI runner, 2026-11-30), and a
      // fixed wait then ran past the page's arrival.
      const covered = await until(cover, (name) => name === 'localhost', 60, 100);
      check(
        'while the other site is on its way the window is covered, with its name',
        [covered, await page.evaluate('document.getElementById("came") !== null')],
        ['localhost', false],
      );
      await until(
        () => page.evaluate('document.getElementById("came") !== null').catch(() => false),
        (there) => there === true,
        150,
        100,
      );
      await sleep(900);
      check(
        'once it has come the cover is gone and the site has the keys',
        [await cover(), await page.evaluate('document.getElementById("came") !== null')],
        [null, true],
      );
      await page.evaluate('location.href = "/home.html"; 0');
      await sleep(900);
      check('a page of the same site is not covered', await cover(), null);
    },
  );

  // A made-up page shaped like a sports network's live page: tabs, a player
  // nearly as big as the window, and under it the row of channels people come
  // for. The player is one stop on the way down the page, not a trap.
  await scenario(
    'a big player in the middle of a long page',
    { url: `${site.origin}/pageplayer.html` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 900) => page.press(key, wait);
      const pictureShown = () =>
        evaluate(
          '(() => { const r = document.getElementById("v").getBoundingClientRect(); return r.top >= -2 && r.bottom <= innerHeight + 2; })()',
        );
      await sleep(1500);
      await press('ArrowDown');
      check(
        "the first press lands on the page's tabs: with the picture half off the screen this is a page",
        ['tab-live', 'tab-schedule'].includes(await focused()),
        true,
      );
      // The ring is round the picture: drawn round most of it, in page pixels.
      const ringOnPicture = async () => {
        const ring = await page.ringBox();
        const r = await evaluate(
          '(() => { const r = document.getElementById("v").getBoundingClientRect(); return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height }; })()',
        );
        return (
          !!ring &&
          ring.width >= r.width * 0.9 &&
          ring.height >= r.height * 0.9 &&
          ring.left <= r.left + 8 &&
          ring.top <= r.top + 8
        );
      };
      await press('ArrowDown');
      check(
        'down stops at the picture: nothing of the page is highlighted, the ring is round the picture, and the whole picture is on screen',
        [await focused(), await ringOnPicture(), await pictureShown()],
        [null, true, true],
      );
      await press('ArrowRight');
      check("there left and right are the player's", await evaluate('__pp.right'), 1);
      await press('Enter', 1500);
      check(
        'OK fills the screen with the player (it has no button of its own for that showing), and the ring goes',
        [await evaluate('document.fullscreenElement?.id ?? null'), await page.ringBox()],
        ['player', null],
      );
      await press('Enter', 1200);
      check(
        'in full screen OK plays and pauses',
        [await evaluate('document.getElementById("v").paused'), await evaluate('__pp.space')],
        [true, 1],
      );
      await press('Enter', 1200);
      await press('Escape', 1500);
      check(
        'Back leaves full screen for the page, back on the picture, still playing',
        [
          await evaluate('document.fullscreenElement'),
          await focused(),
          await ringOnPicture(),
          await pictureShown(),
          await evaluate('document.getElementById("v").paused'),
        ],
        [null, null, true, true, false],
      );
      await press('ArrowDown', 1300);
      check("down brings the player's controls up and lands on one", ['pp', 'full'].includes(await focused()), true);
      await press('ArrowDown', 1300);
      check('down again leaves the player for the page below it', await focused(), 'more');
      await press('ArrowDown');
      await press('ArrowRight');
      check('and reaches the row of channels, where left and right choose', await focused(), 'ch2');
      await press('Enter', 1800);
      check(
        'OK on a channel chooses it; the page goes back to the picture and the highlight with it',
        [await evaluate('__pp.channel'), await focused(), await pictureShown()],
        [2, null, true],
      );
      await press('ArrowUp', 1300);
      check('up from the picture brings its controls up, on the play button', await focused(), 'pp');
      await press('ArrowUp', 1300);
      check('and up again goes on to the tabs above', ['tab-live', 'tab-schedule'].includes(await focused()), true);
    },
  );

  // A made-up page shaped like a streaming site's channel page: the page
  // scrolls in a box, the player is a third of the window beside a chat, an
  // empty frame lies over the picture, and the player's controls, which fade
  // in under the pointer, are marked hidden from assistive technology.
  await scenario(
    'a player beside a chat, in a page that scrolls inside a box',
    { url: `${site.origin}/boxplayer.html` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 900) => page.press(key, wait);
      const ringOnPicture = async () => {
        const ring = await page.ringBox();
        const r = await evaluate(
          '(() => { const r = document.getElementById("v").getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()',
        );
        return (
          !!ring &&
          ring.width >= r.width * 0.9 &&
          ring.height >= r.height * 0.9 &&
          Math.abs(ring.left - r.left) <= 12 &&
          Math.abs(ring.top - r.top) <= 12
        );
      };
      await sleep(1500);
      check(
        'the picture is a third of the window, and the document itself does not scroll',
        await evaluate(
          '(() => { const r = document.getElementById("v").getBoundingClientRect(); const share = r.width * r.height / innerWidth / innerHeight; return share > 0.2 && share < 0.5 && document.scrollingElement.scrollHeight <= innerHeight; })()',
        ),
        true,
      );
      // From the search field above it.
      for (let i = 0; i < 8 && (await focused()) !== 'search'; i++)
        await press((await focused()) === 'home' ? 'ArrowRight' : 'ArrowUp', 500);
      check('the search field above the player is reached', await focused(), 'search');
      await press('ArrowDown');
      check(
        'down from it stops at the picture: nothing of the page is highlighted and the ring is round the picture',
        [await focused(), await ringOnPicture()],
        [null, true],
      );
      await press('Enter', 1500);
      check(
        "OK fills the screen with the player, by the player's own button",
        [await evaluate('document.fullscreenElement?.id ?? null'), await evaluate('__bp.full')],
        ['player', 1],
      );
      await press('Escape', 1500);
      check(
        'Back leaves full screen, back on the picture',
        [await evaluate('document.fullscreenElement'), await focused(), await ringOnPicture()],
        [null, null, true],
      );
      await press('ArrowUp', 1300);
      check(
        'up from the picture brings its controls up, on the play button, though they are marked hidden',
        await focused(),
        'pp',
      );
      await press('ArrowRight', 700);
      check('and right goes along them', await focused(), 'mute');
      await press('ArrowDown', 1300);
      check('down leaves the player for the page below it', await focused(), 'follow');
      // Once the controls have faded again.
      await sleep(1600);
      await press('ArrowUp');
      check('up from below comes back to the picture', [await focused(), await ringOnPicture()], [null, true]);
      await press('ArrowUp', 1300);
      await press('ArrowUp');
      check('up from the play button goes on to the column of channels', /^c\d$/.test((await focused()) ?? ''), true);
      await sleep(1600);
      await press('ArrowRight');
      check(
        'right from a channel level with the picture stops at the picture, not at the chat beyond it',
        [await focused(), await ringOnPicture()],
        [null, true],
      );
      check(
        'the frame over the picture was never landed on',
        await evaluate('document.getElementById("addons").hasAttribute("data-longboard-focus")'),
        false,
      );
    },
  );

  // Seen on a sports network's pages: a card whose picture is bare and
  // whose only link is its title. The highlight is drawn round the card.
  await scenario('cards whose only link is the title', { url: `${site.origin}/titlecards.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, focused } = page;
    const press = (key, wait = 500) => page.press(key, wait);
    const ringRoundCard = async (id) => {
      const ring = await page.ringBox();
      const r = await evaluate(
        `(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height }; })()`,
      );
      return !!ring && ring.top <= r.top && ring.left <= r.left && ring.height >= r.height && ring.width >= r.width;
    };
    await sleep(800);
    await press('ArrowDown');
    await press('ArrowDown');
    check(
      "the highlight lands on the card's title, and is drawn round the whole card, which grows",
      [
        await focused(),
        await ringRoundCard('card1'),
        await evaluate('document.getElementById("card1").hasAttribute("data-longboard-zoom")'),
      ],
      ['title1', true, true],
    );
    await press('ArrowRight');
    check(
      'right goes to the next card, ringed whole the same way',
      [
        await focused(),
        await ringRoundCard('card2'),
        await evaluate('document.getElementById("card1").hasAttribute("data-longboard-zoom")'),
      ],
      ['title2', true, false],
    );
    await press('Enter', 800);
    check('OK opens the title', await evaluate('location.hash'), '#game-2');
  });

  // Seen on a film service's title page, under "More Like This": each card
  // is a button with a small "add" button in it, and only the small
  // buttons could be reached. The cards of a row only partly shown are
  // focusable by script alone.
  await scenario(
    'cards that are buttons with a small button in each',
    { url: `${site.origin}/buttoncards.html` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 500) => page.press(key, wait);
      await sleep(800);
      await press('ArrowDown');
      check('the first press takes the first card, not its small button', await focused(), 'card1');
      await press('ArrowRight');
      check('right reaches the small button in it', await focused(), 'save1');
      await press('ArrowRight');
      check('and right again the next card', await focused(), 'card2');
      await press('ArrowDown');
      check('down goes to the card below', await focused(), 'card5');
      await press('ArrowDown');
      check('and on to the card of the row only partly shown', await focused(), 'card8');
      await press('ArrowDown');
      check('and below that the button that shows them all', await focused(), 'all');
      await press('ArrowUp');
      check('up from it goes back to the card above it', await focused(), 'card8');
      await press('Enter', 800);
      check('OK opens the card', await evaluate('location.hash'), '#opened-8');
    },
  );

  // The covered rule (src/layer/spatial/covered.ts). A bar at the top, a notice
  // fixed across the bottom and a panel over the middle, none of which says
  // what it is in its markup.
  await scenario(
    'a bar, a banner and a pop-up lying over the page',
    { url: `${site.origin}/covered.html` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 600) => page.press(key, wait);
      // Whether the middle of what has the highlight is in front, by the browser's own answer.
      const inFront = () =>
        evaluate(
          `(() => { const f = document.querySelector('[data-longboard-focus]'); if (!f) return false; const r = f.getBoundingClientRect(); const t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!t && f.contains(t); })()`,
        );
      await sleep(800);
      await press('ArrowDown');
      check('the first press takes the first card', await focused(), 'card1');
      await press('ArrowDown');
      await press('ArrowDown');
      check('a card under the notice at the bottom is not jumped over', await focused(), 'card7');
      check('and the page has scrolled it out from under the notice', await inFront(), true);
      await press('ArrowUp');
      await press('ArrowUp');
      await press('ArrowUp');
      check('up from the first card goes to the bar', await focused(), 'home');
      await press('ArrowRight');
      await press('Enter', 800);
      check('OK on the bar’s button opens the panel', await evaluate(`document.getElementById('panel').hidden`), false);
      await press('ArrowDown');
      await press('ArrowDown');
      check('down the first column as before', await focused(), 'card4');
      await press('ArrowRight');
      check('right goes to the panel’s button, not to the card under the panel', await focused(), 'nothanks');
      await press('ArrowRight');
      check('and right again to the card beyond the panel', await focused(), 'card6');
      await press('ArrowLeft');
      check('left comes back to the panel’s button', await focused(), 'nothanks');
      await press('Enter', 800);
      check('OK on it shuts the panel', await evaluate(`document.getElementById('panel').hidden`), true);
      // Where the highlight starts again, with what held it gone, is not the point: from either side, card5 is next.
      await press('ArrowRight');
      for (let i = 0; i < 4 && (await focused()) !== 'card5'; i++)
        await press((await focused()) === 'card6' ? 'ArrowLeft' : 'ArrowRight');
      check('and the card that was under it can be reached again', await focused(), 'card5');
    },
  );

  // The same notice with a dark layer over the whole screen beside it, as a
  // cookie notice may come (seen on a streaming site): the page below the
  // screen would only scroll in under the dark layer. (Down with nothing
  // below still scrolls the dimmed page, as a mouse's wheel does there.)
  await scenario(
    'a notice beside a dark layer over the whole screen',
    { url: `${site.origin}/covered.html?backdrop` },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, focused } = page;
      const press = (key, wait = 500) => page.press(key, wait);
      await sleep(800);
      const where = [];
      for (const key of [
        'ArrowDown',
        'ArrowDown',
        'ArrowDown',
        'ArrowRight',
        'ArrowRight',
        'ArrowDown',
        'ArrowLeft',
        'ArrowUp',
        'ArrowDown',
      ]) {
        await press(key);
        where.push(await focused());
      }
      check(
        'the arrows stay on the notice’s buttons',
        where.every((id) => id === 'agree' || id === 'choices') && where.includes('agree') && where.includes('choices'),
        true,
      );
      for (let i = 0; i < 3 && (await focused()) !== 'agree'; i++) await press('ArrowLeft');
      await press('Enter', 800);
      check('OK on Agree shuts the notice', await evaluate(`document.getElementById('consent').hidden`), true);
      for (let i = 0; i < 4 && !/^card/.test((await focused()) ?? ''); i++) await press('ArrowDown');
      check('and the page can be reached again', /^card/.test((await focused()) ?? ''), true);
    },
  );

  await scenario('a long article: reading with the arrows', { url: `${site.origin}/article.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, press, focused } = page;
    await sleep(800);
    const screen = await evaluate('innerHeight');
    await press('ArrowDown');
    check('the first press takes the first link', await focused(), 'top-home');
    // Down the page to the first link in the text: the page must scroll there a
    // screen at a time, never jump over what lies between.
    let biggest = 0;
    let last = await evaluate('scrollY');
    let presses = 0;
    for (; presses < 12 && (await focused()) !== 'mid-link'; presses++) {
      await press('ArrowDown', 600);
      const now = await evaluate('scrollY');
      biggest = Math.max(biggest, now - last);
      last = now;
    }
    check('down reaches the link in the middle of the text', await focused(), 'mid-link');
    check('by scrolling no more than a screen per press', [presses >= 2, biggest <= screen], [true, true]);
    check(
      'and the link it lands on is on screen',
      await evaluate(
        '(() => { const r = document.getElementById("mid-link").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()',
      ),
      true,
    );
    for (let i = 0; i < 20 && (await focused()) !== 'foot-contact'; i++) await press('ArrowDown', 500);
    check(
      'and carries on to the end of the page',
      [
        await focused(),
        await evaluate('Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2'),
      ],
      ['foot-contact', true],
    );
    await press('ArrowDown', 500);
    check('at the very end the ring bumps instead', await page.ringClass(), 'ring bump-down');
    for (let i = 0; i < 12 && (await focused()) !== 'late-link'; i++) await press('ArrowUp', 500);
    check('up reads back the same way', await focused(), 'late-link');
  });

  await scenario('a web app whose window does not scroll', { url: `${site.origin}/app.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, press, focused } = page;
    await sleep(800);
    await press('ArrowDown');
    check('the first press takes the bar (there is nothing else on screen)', await focused(), 'inbox');
    for (let i = 0; i < 6 && (await focused()) !== 'deep'; i++) await press('ArrowDown', 600);
    check(
      'down reaches a link deep in the scrolling pane',
      [await focused(), (await evaluate('document.getElementById("pane").scrollTop')) > 0, await evaluate('scrollY')],
      ['deep', true, 0],
    );
    for (let i = 0; i < 4; i++) await press('ArrowDown', 500);
    check(
      'and scrolls the pane to its end when there is nothing more to move to',
      await evaluate(
        '(() => { const p = document.getElementById("pane"); return Math.ceil(p.scrollTop + p.clientHeight) >= p.scrollHeight - 2; })()',
      ),
      true,
    );
  });

  // The shapes of a page of results. Found by Andrew on the first evening at
  // a TV: on a search engine's results the title of each result could not be
  // reached, and the box round what could be was cut through its words.
  await scenario('a page of results', { url: `${site.origin}/results.html`, args: ['--zoom=1'] }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, press, focused } = page;
    await sleep(800);
    const walk = [];
    for (let i = 0; i < 7; i++) {
      await press('ArrowDown', 350);
      walk.push(await focused());
    }
    check('each press of Down lands on the next result, never on the small button beside one', walk, [
      'top',
      'first',
      'sub1',
      'sub2',
      'second',
      'story',
      'last',
    ]);
    for (let i = 0; i < 5; i++) await press('ArrowUp', 350);
    check('and Up comes back the same way', await focused(), 'first');
    await sleep(500);
    const ring = await page.overlay(({ cls, style }) => (/(^| )ring( |$)/.test(cls) ? style : undefined));
    const px = (name) => Number(new RegExp(`(?:^|[; ])${name}: (-?[\\d.]+)px`).exec(ring ?? '')?.[1]);
    const held = await evaluate(
      `(() => { const y = scrollY; return ['.site', '.name'].map((s) => { const r = document.querySelector('#first ' + s).getBoundingClientRect(); return [r.top + y, r.bottom + y]; }); })()`,
    );
    check(
      'the box goes round the whole of a result, not through its words',
      [px('top') <= held[0][0], px('top') + px('height') >= held[1][1]],
      [true, true],
    );
    check(
      'a link in a line of text does not grow, and what is pinned in it stays where it was',
      await evaluate(
        `(() => { document.querySelector('[data-longboard-focus]'); return document.querySelectorAll('[data-longboard-zoom]').length; })()`,
      ),
      0,
    );
    await press('ArrowLeft', 350);
    check('the small button is still reached, sideways', await focused(), 'first-more');
    await press('ArrowDown', 350);
    check('and Down from it goes on down the page', await focused(), 'sub1');
    // The referee: everywhere Tab stops, the highlight can reach.
    const said = await page.referee();
    check(
      'everything the Tab key stops at can be reached with the arrows',
      [said.stops, said.seen, said.reached, said.missed],
      [10, 10, 10, []],
    );
  });

  // At a scale of 1: drawn bigger, the browser's own drop-down list opens
  // under where the virtual screen's mouse pointer happens to start, and the
  // entry under the pointer is the one the arrows move from. Measured: with
  // the pointer moved anywhere else first, the scaled run chooses the same
  // entry as this one. STATUS.md lists what that means on a TV.
  await scenario(
    'a search field with suggestions, and a top bar',
    { url: `${site.origin}/combo.html`, args: ['--zoom=1'] },
    async (app) => {
      const page = await app.page(`${site.origin}/combo.html`);
      if (!page) return fail('the page did not open');
      const chrome = await app.chrome();
      await sleep(700);
      await page.press('ArrowDown', 300);
      await page.press('ArrowUp', 400);
      check('Up goes to the top bar, not to the link parked above the page', await page.focused(), 'logo');
      await page.press('ArrowUp', 500);
      check(
        'Up at the top has nowhere to go: the parked link is not a target, and what is beside is not above',
        [await page.focused(), await page.toastText()],
        ['logo', 'Press Up again for the menu'],
      );
      await page.press('ArrowUp', 600);
      check(
        'so Up again opens the menu',
        await chrome.evaluate('document.querySelector("#panel h1")?.textContent'),
        'Menu',
      );
      await chrome.press('Escape', 500);
      await page.press('ArrowRight', 300);
      check('Right goes along the bar to the search field', await page.focused(), 'q');
      await page.press('Enter', 600);
      check('OK on it brings the keyboard', await page.keyboardShown(), true);
      await page.press('Enter', 400);
      await page.press('Escape', 600);
      check(
        'a letter typed opens the suggestions, and they stay when the keyboard is put away',
        [
          await page.keyboardShown(),
          await page.evaluate(
            'document.getElementById("q").getAttribute("aria-expanded") + " " + document.getElementById("q").value.length',
          ),
        ],
        [false, 'true 1'],
      );
      const marked = () =>
        page.evaluate(
          '[document.activeElement?.id, document.getElementById("q").getAttribute("aria-activedescendant")]',
        );
      await page.press('ArrowDown', 500);
      check('Down marks the first suggestion, with the cursor still in the field', await marked(), ['q', 'opt-0']);
      await page.press('ArrowDown', 500);
      check('Down again marks the second', await marked(), ['q', 'opt-1']);
      const ring = await page.overlay(({ cls, style }) => (/\bring\b/.test(cls) ? style : undefined));
      const optTop = await page.evaluate('Math.round(document.getElementById("opt-1").getBoundingClientRect().top)');
      check(
        'the ring is on the marked suggestion',
        Math.abs(Number(/top: ([\d.]+)px/.exec(ring ?? '')?.[1]) - optTop) <= 12,
        true,
      );
      await page.press('ArrowUp', 500);
      check('Up goes back to the first', await marked(), ['q', 'opt-0']);
      await page.press('Enter', 500);
      check(
        'OK chooses the marked suggestion, and does not bring the keyboard',
        [await page.evaluate('window.__chosen'), await page.keyboardShown()],
        ['one', false],
      );
      await page.press('ArrowDown', 500);
      check('with the list closed, Down moves on down the page', await page.focused(), 'first');
      await page.press('ArrowUp', 500);
      check(
        'Up from there passes over the link that jumps lower when it gets the cursor',
        await page.focused(),
        'logo',
      );
      check(
        'a side menu parked off the screen, calling itself a modal dialog, did not take the page away',
        await page.inLayer('globalThis.longboardReferee.targets().length > 4'),
        true,
      );
      await page.evaluate('document.getElementById("stuck").focus(); 0');
      await sleep(400);
      await page.press('ArrowDown', 700);
      check(
        'a field whose "open list" does nothing with the keys does not hold the highlight: Down moves on',
        await page.focused(),
        'after',
      );
      await page.evaluate('document.getElementById("stuck").focus(); 0');
      await sleep(400);
      await page.press('ArrowUp', 700);
      check('and so does Up', await page.focused(), 'second');
    },
  );

  await scenario(
    'a question laid over the whole page, with nothing to say it is a dialog',
    { url: `${site.origin}/gate.html`, args: ['--zoom=1'] },
    async (app) => {
      const page = await app.page(`${site.origin}/gate.html`);
      if (!page) return fail('the page did not open');
      await sleep(700);
      await page.press('ArrowDown', 300);
      check('the first press lands in the layer in front, not on the page behind it', await page.focused(), 'yes');
      await page.press('ArrowDown', 300);
      await page.press('ArrowDown', 300);
      await page.press('ArrowLeft', 300);
      check('and the highlight stays in it', await page.focused(), 'no');
      await page.press('ArrowUp', 300);
      await page.press('Enter', 600);
      check('answering it takes the layer away', await page.evaluate('!document.getElementById("gate")'), true);
      await page.press('ArrowDown', 400);
      await page.press('ArrowDown', 400);
      check('and then the page can be walked', ['one', 'two', 'three'].includes(await page.focused()), true);
    },
  );

  await scenario(
    'a form, and things that only look clickable',
    { url: `${site.origin}/form.html`, args: ['--zoom=1'] },
    async (app) => {
      const page = await app.page(site.origin);
      const { evaluate, press, focused } = page;
      const value = (id) => evaluate(`document.getElementById("${id}").value`);
      await sleep(800);
      await press('ArrowDown', 300);
      check(
        'the first press lands on the text field, and no keyboard gets in the way',
        [await focused(), await page.keyboardShown()],
        ['name', false],
      );
      await press('Enter', 300);
      check('OK on it brings the keyboard up', await page.keyboardShown(), true);
      await press('Enter', 300);
      check('and it types', await value('name'), 'a');
      await press('ArrowRight', 200);
      await press('Enter', 300);
      for (let i = 0; i < 4; i++) await press('ArrowDown', 200);
      await press('ArrowRight', 200);
      await press('Enter', 300);
      check(
        "the keyboard's left arrow moves the cursor in the field, and the keyboard stays",
        [
          await value('name'),
          await evaluate('document.getElementById("name").selectionStart'),
          await page.keyboardShown(),
        ],
        ['ab', 1, true],
      );
      for (let i = 0; i < 4; i++) await press('ArrowUp', 200);
      await press('Enter', 300);
      check('what is typed next goes in where the cursor is', await value('name'), 'acb');
      for (let i = 0; i < 4; i++) await press('ArrowDown', 200);
      await press('ArrowRight', 200);
      await press('Enter', 300);
      check('and the right arrow moves it on', await evaluate('document.getElementById("name").selectionStart'), 3);
      if (process.env.OSK_SHOT) {
        const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
        (await import('node:fs')).writeFileSync(process.env.OSK_SHOT, Buffer.from(data, 'base64'));
      }
      await press('Escape');
      check('Back puts the keyboard away', await page.keyboardShown(), false);
      await press('ArrowDown');
      check('down goes to the drop-down', await focused(), 'colour');
      await press('Enter', 500);
      await press('ArrowDown', 300);
      await press('Enter', 400);
      check("OK opens the browser's own list, the arrows move in it and OK chooses", await value('colour'), 'green');
      await press('ArrowDown');
      check('after which the arrows move the highlight again', await focused(), 'agree');
      await press('Enter');
      check('a checkbox is ticked', await evaluate('document.getElementById("agree").checked'), true);
      await press('ArrowDown');
      await press('ArrowRight');
      await press('Enter');
      check(
        'a radio button is chosen',
        [await focused(), await evaluate('document.getElementById("large").checked')],
        ['large', true],
      );
      await press('ArrowDown');
      check('down goes to the slider', await focused(), 'level');
      await press('ArrowRight', 300);
      await press('ArrowRight', 300);
      check('left and right move a slider', await value('level'), '7');
      await press('ArrowDown', 300);
      check(
        'down passes over the text box without the keyboard',
        [await focused(), await page.keyboardShown()],
        ['notes', false],
      );
      // A plugged-in keyboard just types, and then the keys are the field's.
      await page.type('h ');
      await sleep(200);
      check(
        'a real keyboard types straight into it, spaces included',
        [await value('notes'), await page.keyboardShown()],
        ['h ', false],
      );
      await press('ArrowDown');
      await press('Enter');
      check('the form can be sent', [await focused(), await evaluate('__f.submitted')], ['send', 1]);
      await press('ArrowDown');
      check('a card that is clickable only by script and cursor takes the highlight', await focused(), 'card1');
      await press('Enter');
      await press('ArrowRight');
      await press('Enter');
      await press('ArrowRight');
      check(
        'and is pressed; what is not clickable is passed over',
        [await evaluate('__f.clicks'), await focused()],
        [['card1', 'card2'], 'card2'],
      );
      await press('ArrowLeft');
      await press('ArrowDown');
      await press('Enter');
      check(
        'an element with an inline handler works',
        [await focused(), await evaluate('__f.clicks.at(-1)')],
        ['old', 'old'],
      );
      await press('ArrowDown');
      await press('Enter');
      check(
        'a disclosure opens',
        [await focused(), await evaluate('document.getElementById("more").open')],
        ['summary', true],
      );
    },
  );

  await scenario("a video with the browser's own controls", { url: `${site.origin}/video.html` }, async (app) => {
    const page = await app.page(site.origin);
    const { evaluate, press, focused } = page;
    const paused = () => evaluate('document.getElementById("v").paused');
    await sleep(1200);
    check(
      'the video is playing as part of the page',
      await evaluate('!document.getElementById("v").paused && document.getElementById("v").currentTime > 0'),
      true,
    );
    await press('ArrowDown');
    await press('ArrowDown');
    check('while it is only part of the page the arrows move the highlight, and can land on it', await focused(), 'v');
    await press('ArrowDown');
    check('and move on past it', await focused(), 'theatre');
    await press('Enter', 2500);
    check(
      'once it fills the screen the highlight is put away',
      [await evaluate('document.body.classList.contains("theatre")'), await focused()],
      [true, null],
    );
    await press(' ', 500);
    check('Space pauses it', await paused(), true);
    await press('Enter', 500);
    check('OK resumes it', await paused(), false);
    check(
      'with ordinary key presses, not by calling the video',
      (await evaluate('__v.keys')).filter((k) => k === ' ').length,
      2,
    );
  });
}
