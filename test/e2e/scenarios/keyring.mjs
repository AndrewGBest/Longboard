// The desktop's keyring, locked or not there yet: asked for and made on a
// screen of Crumpet Browser's own, with the on-screen keyboard, before the browser
// opens.
//
// These scenarios bring their own keyring: a throw-away one on a bus of its
// own (../keyring-services.mjs), with a made-up password. The on-screen
// keyboard is used on a password field here, in a scripted run, on this one
// screen (Hard rule 10's sentence on the keyring; never a real keyring).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, launch, sleep, until } from '../harness.mjs';
import { keyringOnThisMachine, startKeyring } from '../keyring-services.mjs';
import { scenario } from './setup.mjs';

const ASK = 'longboard://keyring/';
/** The screen's title, once it is drawn. */
const heading = (view) =>
  until(
    () => view.evaluate('document.querySelector("#panel h1")?.textContent ?? null'),
    (text) => !!text,
  );
const fieldValue = (view) => view.evaluate('document.getElementById("keyring-password")?.value ?? null');
const problem = (view) => view.evaluate('document.querySelector("#panel .warn")?.textContent ?? null');

/** Picks keys on the on-screen keyboard, which opens on "a": the made-up password is "abc". */
async function pickAbc(view, { extraThenDelete = false } = {}) {
  await view.press('Enter', 500);
  const shown = await until(
    () => view.keyboardShown(),
    (on) => on,
  );
  await view.press('Enter', 250);
  await view.press('ArrowRight', 250);
  await view.press('Enter', 250);
  await view.press('ArrowRight', 250);
  await view.press('Enter', 250);
  let typed = null;
  if (extraThenDelete) {
    await view.press('ArrowRight', 250);
    await view.press('Enter', 250);
    typed = await fieldValue(view);
    // Down to the bottom row (it lands on the right-arrow key), along to "delete".
    for (let i = 0; i < 4; i++) await view.press('ArrowDown', 250);
    await view.press('ArrowRight', 250);
    await view.press('ArrowRight', 250);
    await view.press('Enter', 400);
  } else {
    // From "c" the bottom row is met at the left-arrow key; "delete" is three along.
    for (let i = 0; i < 4; i++) await view.press('ArrowDown', 250);
    for (let i = 0; i < 3; i++) await view.press('ArrowRight', 250);
  }
  return { shown, typed, left: await fieldValue(view) };
}
/** From "delete", the keyboard's own enter key: one to the right. */
async function pressKeyboardEnter(view) {
  await view.press('ArrowRight', 250);
  await view.press('Enter', 300).catch(() => undefined);
}

async function oneKeyring(kind) {
  const name = keyringOnThisMachine(kind);
  if (!name) {
    console.log(`\n# the keyring scenarios for ${kind}: skipped, this machine has no such keyring to test with`);
    return;
  }
  let services = null;
  // The data folder outlives each start here: the same Crumpet Browser is started several times against the one keyring.
  let data = null;
  const options = () => ({ keyring: true, config: { keyring: true }, env: services.env, keep: data });
  const begin = async () => {
    services = await startKeyring(kind);
    data = mkdtempSync(join(tmpdir(), 'longboard-e2e-'));
    return options();
  };
  const end = async () => {
    await services.stop();
    rmSync(data, { recursive: true, force: true });
  };

  await scenario(
    `keyring (${name}): made, opened and refused on Crumpet Browser's own screen, with the on-screen keyboard`,
    { prepare: begin },
    async (first) => {
      let app = first;
      try {
        check(
          `the throw-away ${name} is running (${services.program}), with no keyring made yet`,
          [services.started, services.exists()],
          [true, false],
        );

        // 1. No keyring yet.
        let ask = await app.view((u) => u === ASK);
        check(
          'with no keyring yet, Crumpet Browser says so on a screen of its own',
          await heading(ask),
          'This desktop has no keyring yet',
        );
        check(
          'the highlight starts on the field',
          await until(
            () => ask.focused(),
            (id) => id === 'keyring-password',
          ),
          'keyring-password',
        );
        check(
          'the browser is not built while the keyring is asked about',
          await app.view((u) => u.startsWith('longboard://screens/'), 5),
          null,
        );
        const made = await pickAbc(ask, { extraThenDelete: true });
        check(
          'OK on the field brings the on-screen keyboard up, in a scripted run too on this screen',
          made.shown,
          true,
        );
        check(
          'its letters go into the field, and its delete key takes one out',
          [made.typed, made.left],
          ['abcd', 'abc'],
        );
        check(
          'the field hides what is typed',
          await ask.evaluate('document.getElementById("keyring-password").type'),
          'password',
        );
        await pressKeyboardEnter(ask);
        let chrome = await app.chrome();
        check(
          "the keyboard's enter key makes the keyring, and the browser opens",
          [!!chrome, services.exists(), services.isOpen()],
          [true, true, true],
        );
        check(
          'the asking screen is gone once the browser is up',
          await until(
            async () => !!(await app.view((u) => u === ASK, 1)),
            (there) => !there,
            40,
            200,
          ),
          false,
        );
        await app.close();

        // 2. Locked: a wrong password, then the right one.
        check(
          'the keyring locks when its service starts again',
          [await services.lock(), services.isOpen()],
          [true, false],
        );
        app = await launch(options());
        ask = await app.view((u) => u === ASK);
        check('a locked keyring is asked for by name', await heading(ask), `${name} is locked`);
        await until(
          () => ask.focused(),
          (id) => id === 'keyring-password',
        );
        await ask.type('wrong');
        await ask.press('Enter', 300);
        check(
          'a wrong password is said to be wrong, and nothing opens',
          [
            await until(
              () => problem(ask),
              (text) => !!text,
              60,
              100,
            ),
            services.isOpen(),
            await fieldValue(ask),
          ],
          [`That is not ${name}'s password. Nothing was changed; try again.`, false, ''],
        );
        check(
          'the highlight is back on the field',
          await until(
            () => ask.focused(),
            (id) => id === 'keyring-password',
          ),
          'keyring-password',
        );
        const again = await pickAbc(ask);
        check('the same picks on the keyboard', again.left, 'abc');
        await pressKeyboardEnter(ask);
        // "delete" was not pressed this time: the enter key is one further along.
        if (!(await app.view((u) => u.startsWith('longboard://screens/'), 10))) await pressKeyboardEnter(ask);
        chrome = await app.chrome();
        check('the right password opens it, and the browser opens', [!!chrome, services.isOpen()], [true, true]);
        await app.close();

        // 3. Open already: nothing is asked.
        app = await launch(options());
        chrome = await app.chrome();
        check(
          'with the keyring open, Crumpet Browser starts without asking',
          [!!chrome, await app.view((u) => u === ASK, 3), services.isOpen()],
          [true, null, true],
        );
        await app.close();

        // 4. The way out.
        await services.lock();
        app = await launch(options());
        ask = await app.view((u) => u === ASK);
        await until(
          () => ask.focused(),
          (id) => id === 'keyring-password',
        );
        await ask.press('ArrowUp', 300);
        check('up from the field goes round to "Close Crumpet Browser"', await ask.focused(), 'keyring-quit');
        await ask.press('Enter', 300).catch(() => undefined);
        check(
          'which closes Crumpet Browser, the keyring still locked',
          [await Promise.race([app.exited, sleep(6000).then(() => false)]), services.isOpen()],
          [true, false],
        );
        await app.close();
      } finally {
        if (app !== first) await app.close();
        await end();
      }
    },
  );

  await scenario(`keyring (${name}): made with no password, it never asks again`, { prepare: begin }, async (first) => {
    let app = first;
    try {
      const ask = await app.view((u) => u === ASK);
      await until(
        () => ask.focused(),
        (id) => id === 'keyring-password',
      );
      await ask.press('ArrowDown', 300);
      check('down from the empty field is "Make the keyring"', await ask.focused(), 'keyring-open');
      await ask.press('Enter', 300).catch(() => undefined);
      check(
        'pressed with nothing typed, it makes one and the browser opens',
        [!!(await app.chrome()), services.exists(), services.isOpen()],
        [true, true, true],
      );
      await app.close();
      check(
        'the keyring is shut when its service starts again',
        [await services.lock(), services.isOpen()],
        [true, false],
      );
      app = await launch(options());
      check(
        'Crumpet Browser opens it without asking anyone',
        [!!(await app.chrome()), await app.view((u) => u === ASK, 3), services.isOpen()],
        [true, null, true],
      );
    } finally {
      if (app !== first) await app.close();
      await end();
    }
  });
}

/**
 * KDE Wallet holding the secrets of a session that does not call itself KDE:
 * the engine then reaches it as the desktop's secret service, and Crumpet Browser
 * has to notice whose that is (seen on 0.3.38: it did not, and the wallet's
 * own window came up).
 */
async function walletUnderAnotherName() {
  const name = keyringOnThisMachine('kwallet');
  if (!name) return;
  let services = null;
  let data = null;
  const options = () => ({ keyring: true, config: { keyring: true }, env: services.env, keep: data });
  await scenario(
    `keyring (${name}, in a session with another desktop's name): asked for on Crumpet Browser's own screen all the same`,
    {
      prepare: async () => {
        services = await startKeyring('kwallet', { desktop: 'gamescope' });
        data = mkdtempSync(join(tmpdir(), 'longboard-e2e-'));
        return options();
      },
    },
    async (first) => {
      let app = first;
      try {
        let ask = await app.view((u) => u === ASK);
        check(
          'with no wallet yet, Crumpet Browser says so on a screen of its own',
          ask ? await heading(ask) : null,
          'This desktop has no keyring yet',
        );
        await until(
          () => ask.focused(),
          (id) => id === 'keyring-password',
        );
        await pickAbc(ask);
        await pressKeyboardEnter(ask);
        check(
          'a password picked on the keyboard makes the wallet, and the browser opens',
          [!!(await app.chrome()), services.exists(), services.isOpen()],
          [true, true, true],
        );
        await app.close();
        await services.lock();
        app = await launch(options());
        ask = await app.view((u) => u === ASK);
        check('locked, it is asked for by name', ask ? await heading(ask) : null, `${name} is locked`);
        await until(
          () => ask.focused(),
          (id) => id === 'keyring-password',
        );
        await pickAbc(ask);
        await pressKeyboardEnter(ask);
        check(
          'the same password opens it, and the browser opens',
          [!!(await app.chrome()), services.isOpen()],
          [true, true],
        );
      } finally {
        if (app !== first) await app.close();
        await services.stop();
        rmSync(data, { recursive: true, force: true });
      }
    },
  );
}

/**
 * A wallet Crumpet Browser cannot open (its salt is gone, as with a wallet made
 * some other way), left unanswered: its own window is up and nobody types
 * into it. Seen on 0.3.38: the browser opened after the wait and every
 * website stayed black.
 */
async function walletThatCannotBeOpened() {
  const name = keyringOnThisMachine('kwallet');
  if (!name) return;
  let services = null;
  let data = null;
  const options = () => ({ keyring: true, config: { keyring: true }, env: services.env, keep: data });
  await scenario(
    `keyring (${name}, one Crumpet Browser cannot open, left unanswered): Crumpet Browser says what it waits for and offers to go on without it`,
    {
      prepare: async () => {
        services = await startKeyring('kwallet');
        data = mkdtempSync(join(tmpdir(), 'longboard-e2e-'));
        return options();
      },
    },
    async (first) => {
      let app = first;
      try {
        let ask = await app.view((u) => u === ASK);
        await until(
          () => ask.focused(),
          (id) => id === 'keyring-password',
        );
        await pickAbc(ask);
        await pressKeyboardEnter(ask);
        await app.chrome();
        await app.close();
        rmSync(join(services.env.XDG_DATA_HOME, 'kwalletd', 'kdewallet.salt'));
        await services.lock();
        app = await launch(options());
        // The wallet's own window has the screen to itself first (KEYRING_WAIT_MS, a minute).
        check(
          "for the first while there is no screen of Crumpet Browser's, and no browser",
          [await app.view((u) => u === ASK, 30), await app.view((u) => u.startsWith('longboard://screens/'), 1)],
          [null, null],
        );
        ask = await app.view((u) => u === ASK, 700);
        check(
          'then Crumpet Browser says what it is waiting for',
          ask ? await heading(ask) : null,
          `Waiting for ${name}`,
        );
        check(
          'the highlight is on the way on without the keyring, and there is no field',
          [
            await until(
              () => ask.focused(),
              (id) => id === 'keyring-without',
            ),
            await fieldValue(ask),
          ],
          ['keyring-without', null],
        );
        await ask.press('Enter', 300).catch(() => undefined);
        check(
          'pressed, Crumpet Browser closes and leaves a note for its next start',
          [await Promise.race([app.exited, sleep(8000).then(() => false)]), existsSync(join(data, 'keyring-skip'))],
          [true, true],
        );
        await app.close();
        app = await launch(options());
        check(
          'started again, the browser opens without the keyring: nothing is asked, the wallet stays locked',
          [!!(await app.chrome()), await app.view((u) => u === ASK, 3), services.isOpen()],
          [true, null, false],
        );
        check('and the note is gone: it was for that start alone', existsSync(join(data, 'keyring-skip')), false);
      } finally {
        if (app !== first) await app.close();
        await sleep(500);
        await services.stop();
        rmSync(data, { recursive: true, force: true });
      }
    },
  );
}

/** Runs this file's scenarios, one after another. */
export default async function run() {
  await oneKeyring('gnome');
  await oneKeyring('kwallet');
  await walletUnderAnotherName();
  await walletThatCannotBeOpened();
}
