// What becomes of a question that leaves the screen unanswered (dropQuestion),
// and handing an account back to the program that asked for it
// (main/handback.ts): nothing is shared before the person says yes. Also
// holds the reader view's article, and which panel the last layout showed.
import { renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { app, type WebContents } from 'electron';
import {
  afterAnswer,
  askedMark,
  HAND_BACK_WAIT_MS,
  handBackExpired,
  LEAVE_DELAY_MS,
  markAllowedIn,
  secondRequest,
  DECLINED,
  HAND_BACKS,
  signInCode,
  steamStorePage,
  steamWho,
  type HandBack,
} from '../handback';
import { type Panel } from '../../shared/chrome';
import { type Article } from '../../shared/reader';
import { PRODUCT } from '../../shared/product';
import type { Core } from './core';

/** What this part adds to the browser for the other parts to use. */
export interface HandBackPart {
  /** The article shown in the reader view, while it is open. */
  reading: (Article & { site: string }) | null;
  /** When the question now on screen was put there. */
  promptShownAt: number;
  /** The panel as of the last layout, which is how layout tells that one has opened or closed. */
  shownPanel: Panel | null;
  /**
   * A question that is no longer on screen cannot be answered, so it is
   * answered "not now": the site is refused this once, the file is dropped,
   * the profile is asked about another time. Left waiting, it would refuse
   * every later question until Crumpet Browser was closed.
   */
  dropQuestion: () => void;
  /** Writes the answer where the asking program looks for it: whole or not at all, and for this user only. */
  writeHandBack: (ask: HandBack, line: string) => void;
  /** Opens the sign-in page for what was asked for. One request at a time: while one waits, a new one is told no. */
  handBack: (ask: HandBack) => void;
  /**
   * After the person's own answer, yes or no: Crumpet Browser gets out of the way,
   * so the program that asked is in front again (afterAnswer in main/handback.ts).
   */
  backToAsker: (ask: HandBack) => void;
}

export function createHandBack(core: Core): Omit<HandBackPart, 'reading' | 'promptShownAt' | 'shownPanel'> {
  /** The article shown in the reader view, while it is open. */
  core.reading = null;
  /** When the question now on screen was put there. */
  core.promptShownAt = 0;
  core.shownPanel = null;
  const dropQuestion = (): void => {
    const asked = core.pending;
    if (!asked) return;
    core.pending = null;
    if (asked.what === 'permission') for (const answer of asked.answer) answer(false);
    else if (asked.what === 'download') {
      if (!asked.download.arrived) asked.download.item.cancel();
      rmSync(asked.download.temp, { force: true });
    } else if (asked.what === 'extension') core.extensions.discard(asked.extension);
    // A question that went unanswered is a no, and the program waiting is told.
    else if (asked.what === 'handBack') writeHandBack(asked.ask, DECLINED);
  };

  const writeHandBack = (ask: HandBack, line: string): void => {
    if (core.wanted === ask) core.wanted = null;
    const part = `${ask.to}.part`;
    try {
      // A new file each time: whatever sits at that name (a link another user
      // put there, to have the answer written somewhere else) is removed, and
      // the write fails rather than follow one that appears in between.
      rmSync(part, { force: true });
      writeFileSync(part, line, { mode: 0o600, flag: 'wx' });
      renameSync(part, ask.to);
      rmSync(askedMark(ask.to), { force: true });
    } catch (err) {
      console.error(`[longboard] the answer could not be written: ${String(err).slice(0, 200)}`);
    }
  };

  /**
   * A request that has waited too long is over: the program that asked is
   * told no, and a question still on screen for it goes. True when it was.
   */
  const expire = (ask: HandBack): boolean => {
    if (core.wanted !== ask || !handBackExpired(ask.askedAt, Date.now())) return false;
    if (core.pending?.what === 'handBack' && core.pending.ask === ask) {
      core.pending = null;
      if (core.panel === 'prompt') core.panel = null;
      if (!core.win.isDestroyed()) core.layout();
    }
    writeHandBack(ask, DECLINED);
    core.notify(
      `Nothing was shared from ${HAND_BACKS[ask.what].site}: the program that asked was not answered in ${HAND_BACK_WAIT_MS / 60_000} minutes`,
    );
    return true;
  };

  /**
   * Once the person is past Steam's sign-in page: sees who is signed in, by
   * fetching Steam's front page as this browser, and asks whether to share.
   * Nothing is put into the page, and nothing leaves before the answer.
   */
  /**
   * A sign-in asked for: once the site has sent the browser to its "done"
   * address with the one-time code, the code is taken from the address and
   * held, the page is sent on to the site's front page (so the address with
   * the code in it is not what stays on screen), and the person is asked.
   * Nothing is written before the answer.
   */
  const lookForSignIn = (wc: WebContents, url: string): void => {
    const ask = core.wanted;
    if (!ask || HAND_BACKS[ask.what].kind !== 'signIn' || core.pending || wc !== core.page || expire(ask)) return;
    const code = signInCode(url, ask.at);
    if (!code || core.win.isDestroyed() || core.surface !== 'page') return;
    core.pending = { what: 'handBack', ask, steamid: '', from: wc.session, code };
    core.panel = 'prompt';
    core.layout();
    void wc.loadURL(ask.at.home).catch(() => undefined);
  };

  const lookForHandBack = async (wc: WebContents, url: string): Promise<void> => {
    if (core.wanted && HAND_BACKS[core.wanted.what].kind === 'signIn') {
      lookForSignIn(wc, url);
      return;
    }
    const ask = core.wanted;
    if (!ask || core.lookingForAccount || core.pending || wc !== core.page || !steamStorePage(url, ask.at)) return;
    if (expire(ask)) return;
    core.lookingForAccount = true;
    const site = HAND_BACKS[ask.what].site;
    try {
      const response = await wc.session.fetch(ask.at.home, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      const who = steamWho(await response.text());
      if (core.wanted !== ask) return;
      // Nobody yet: the person is still on their way through signing in.
      if (who === 'nobody') return;
      if (who === 'unreadable') {
        // The site's page no longer says who is signed in the way known here.
        // Nothing can be shared, and both the person and the program waiting are told so.
        writeHandBack(ask, DECLINED);
        core.notify(
          `${site}'s pages have changed and ${PRODUCT.name} can no longer tell who is signed in, so nothing was shared`,
        );
        return;
      }
      if (core.pending || core.win.isDestroyed() || wc !== core.page || core.surface !== 'page') return;
      core.pending = { what: 'handBack', ask, steamid: who.steamid, from: wc.session };
      core.panel = 'prompt';
      core.layout();
    } catch {
      // Not reachable just now. Said once; the next page the person opens there looks again.
      if (core.wanted === ask && !saidUnreachable.has(ask)) {
        saidUnreachable.add(ask);
        core.notify(
          `${site} did not answer when asked who is signed in. ${PRODUCT.name} will look again on the next ${site} page you open`,
        );
      }
    } finally {
      core.lookingForAccount = false;
    }
  };
  const saidUnreachable = new WeakSet<HandBack>();
  // A page of the store reached either way: by a new page, or by the site changing the address of the one it is on.
  core.eachPage((wc) => wc.on('did-navigate', (_e, url) => void lookForHandBack(wc, url)));
  core.eachPage((wc) =>
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (isMainFrame) void lookForHandBack(wc, url);
    }),
  );

  const handBack = (ask: HandBack): void => {
    const held = core.wanted;
    const second = secondRequest(held, ask, Date.now());
    if (held && second === 'refuse') {
      // One at a time, and the first keeps its turn (secondRequest in main/handback.ts).
      writeHandBack(ask, DECLINED);
      core.notify(
        `Another program asked ${PRODUCT.name} to share something while it was still waiting for your answer to the first. It was told no`,
      );
      return;
    }
    if (held && second === 'same') {
      // The same program asking again: its sign-in page is opened again, and nothing else changes.
      core.open(held.at.signIn, false);
      return;
    }
    // Waited too long, and its timer has not said so yet (a machine that slept): told no before the new one is taken up.
    if (held) expire(held);
    ask.askedAt = Date.now();
    core.wanted = ask;
    setTimeout(() => expire(ask), HAND_BACK_WAIT_MS).unref();
    // Said at once, beside where the answer will go: that this Crumpet Browser knows what
    // was asked for. A program asking an older one for something it does not know
    // would otherwise wait for an answer that never comes. The mark is empty, and
    // is made only in a folder that is the person's alone (markAllowedIn).
    try {
      if (markAllowedIn(statSync(dirname(ask.to)).mode)) {
        rmSync(askedMark(ask.to), { force: true });
        writeFileSync(askedMark(ask.to), '', { mode: 0o600, flag: 'wx' });
      }
    } catch {
      // The answer itself will fail the same way, and say so.
    }
    core.open(ask.at.signIn, false);
  };

  const backToAsker = (ask: HandBack): void => {
    setTimeout(() => {
      // Another request has come in the meantime: the person is wanted here again.
      if (core.win.isDestroyed() || core.wanted || core.pending?.what === 'handBack') return;
      if (afterAnswer(ask) === 'close') app.quit();
      else core.win.minimize();
    }, LEAVE_DELAY_MS);
  };
  return { dropQuestion, writeHandBack, handBack, backToAsker };
}
