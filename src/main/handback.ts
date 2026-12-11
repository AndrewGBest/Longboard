// Handing something back to the program that started Crumpet Browser.
//
// Another program on this machine (Crumpet Store is the first) cannot
// show a website's sign-in page on a TV, and Crumpet Browser can. So such a program
// may start Crumpet Browser asking for one named thing and a file to put it in.
// Crumpet Browser opens the site's own sign-in page; when the person has signed
// in, it asks them whether to share that one thing, and only on a yes does
// it fetch it and write it to the file.
//
// What can be asked for is the short list here, by name. A program cannot
// name an address, a page or a cookie: only one of these, and what each one
// yields is decided in this file. Pure, so it is unit-tested; the shell does
// the asking, the fetching and the writing.
//
// Two kinds of thing are on the list (Andrew, 2026-12-05, amending the rule
// of 2026-11-21 that a hand-back is "a list, not a way to act as the
// account"). A "list" is that: something read from the site, and no more. A
// "signIn" is the site's own one-time sign-in code for the asking program,
// which that program swaps for a key to the account: a way to act as the
// account there, and the question says so in those words.

import { isAbsolute } from 'node:path';

/** What may be asked for, and the words the question uses for it. */
export const HAND_BACKS = {
  'steam-library': { kind: 'list', site: 'Steam', wants: 'the list of games and tools you own on Steam' },
  'gog-sign-in': { kind: 'signIn', site: 'GOG', wants: 'to be signed in to your GOG account' },
} as const;
export type HandBackName = keyof typeof HAND_BACKS;

/** The three addresses a hand-back uses: where signing in starts, the page that says who is signed in, and the list. */
export interface Addresses {
  signIn: string;
  home: string;
  owned: string;
  /** For a sign-in: where the site sends the browser once the person has signed in, with the one-time code. */
  done?: string;
}

export interface HandBack {
  what: HandBackName;
  /** The file the answer is written to. */
  to: string;
  /** The site's addresses: Steam's own, except in a scripted run pointed at a stand-in on this machine. */
  at: Addresses;
  /** True when this copy of Crumpet Browser was started for this request and nothing else. */
  alone?: boolean;
  /** When the request was taken up, on this machine's clock. */
  askedAt?: number;
}

/**
 * How long a request waits for the person. Past it the program that asked is
 * told no, and the question is not put on screen: a request made on Monday
 * must not ask "share this?" on the first visit to the site on Thursday,
 * when nobody remembers what asked or why. Long enough to sign in with a
 * remote and a code from a phone.
 */
export const HAND_BACK_WAIT_MS = 10 * 60 * 1000;

/** Whether a request taken up at `askedAt` has waited too long. A clock that went backwards has not made it younger. */
export function handBackExpired(askedAt: number | undefined, now: number): boolean {
  return askedAt === undefined || now < askedAt || now - askedAt >= HAND_BACK_WAIT_MS;
}

/**
 * What becomes of a request that arrives while another may be waiting:
 *
 * - "take": nothing is waiting, or what was has waited too long (it is told no first).
 * - "same": the program that is waiting asked again, for the same thing into the same
 *   file. The one request stands, with the time it had left.
 * - "refuse": something else is waiting. The NEW request is told no. The other way
 *   round, the person would be asked "share this?" on behalf of whichever program
 *   asked last while still signing in for the first, and the answer would go to a
 *   file they were never shown.
 */
export function secondRequest(
  held: Pick<HandBack, 'what' | 'to' | 'askedAt'> | null,
  ask: Pick<HandBack, 'what' | 'to'>,
  now: number,
): 'take' | 'same' | 'refuse' {
  if (!held || handBackExpired(held.askedAt, now)) return 'take';
  return held.what === ask.what && held.to === ask.to ? 'same' : 'refuse';
}

/**
 * Whether the "asked" mark may be written in a folder with these permission
 * bits. It is written before the person has agreed to anything, at a path a
 * command line chose; in a folder other users can write to (the shared
 * temporary folder, say) that would be making files where another user can
 * have put links, on any program's say-so. The answer itself is written
 * there all the same, after a yes or a no, as a new file.
 */
export function markAllowedIn(folderMode: number): boolean {
  return (folderMode & 0o022) === 0;
}

/**
 * What Crumpet Browser does once the person has answered: it gets out of the way,
 * so that the program that asked is in front of them again without their
 * doing anything. A Crumpet Browser that was started only to ask closes; one that
 * was already running, with the person's own pages open, steps back and
 * keeps them.
 */
export function afterAnswer(ask: Pick<HandBack, 'alone'>): 'close' | 'stepBack' {
  return ask.alone === true ? 'close' : 'stepBack';
}

/**
 * The empty file that says "asked": written beside where the answer will go as
 * soon as a request is taken up, and removed when the answer is written. It is
 * how the asking program tells a Crumpet Browser that knows what was asked for from an
 * older one that does not, without waiting for an answer that never comes.
 */
export function askedMark(to: string): string {
  return `${to}.asked`;
}

/** How long the line saying what happened stays in front before Crumpet Browser gets out of the way. */
export const LEAVE_DELAY_MS = 1500;

/** Steam's own addresses: where signing in starts, the page that says who is signed in, and the list of what they own. */
export const STEAM: Addresses = {
  signIn: 'https://store.steampowered.com/login/?redir=&redir_ssl=1',
  home: 'https://store.steampowered.com/',
  owned: 'https://store.steampowered.com/dynamicstore/userdata/',
};

/**
 * GOG's own addresses for signing a launcher in: the page GOG gives other
 * launchers to sign in on (with the id of GOG's own launcher, which is what
 * GOG publishes for that), and where it sends the browser afterwards with the
 * one-time code. [The same two Crumpet Store uses in its own sign-in
 * window, with which a real account was signed in on 2026-12-04. Not tried
 * from Crumpet Browser against GOG itself.]
 */
export const GOG: Addresses = {
  signIn:
    'https://auth.gog.com/auth?client_id=46899977096215655&redirect_uri=https%3A%2F%2Fembed.gog.com%2Fon_login_success%3Forigin%3Dclient&response_type=code&layout=client2',
  home: 'https://www.gog.com/',
  owned: '',
  done: 'https://embed.gog.com/on_login_success',
};

/**
 * The same three addresses on a stand-in for the site, for a scripted run:
 * only ever on this machine's own address, so the option cannot point the
 * question at another website. Null for anything else.
 */
export function standInAt(base: string | undefined): Addresses | null {
  if (!base || !/^http:\/\/127\.0\.0\.1:\d{2,5}(\/[A-Za-z0-9_-]+)*$/.test(base)) return null;
  return {
    signIn: `${base}/login/`,
    home: `${base}/`,
    owned: `${base}/dynamicstore/userdata/`,
    done: `${base}/on_login_success`,
  };
}

/**
 * The request on a command line: `--hand-back=<name> --hand-back-to=<file>`.
 * Null unless the name is one known here and the file is a whole path to a
 * .json file, so nothing can be asked for by a name Crumpet Browser does not know.
 */
export function handBackFrom(args: readonly string[], automation = false): HandBack | null {
  const what = args.find((a) => a.startsWith('--hand-back='))?.slice('--hand-back='.length);
  const to = args.find((a) => a.startsWith('--hand-back-to='))?.slice('--hand-back-to='.length);
  if (!what || !to || !Object.hasOwn(HAND_BACKS, what)) return null;
  if (!isAbsolute(to) || !to.endsWith('.json') || to.includes('\0')) return null;
  // `--hand-back-site=` counts only in a scripted run, like the other options that point one at a stand-in.
  const standIn = automation
    ? standInAt(args.find((a) => a.startsWith('--hand-back-site='))?.slice('--hand-back-site='.length))
    : null;
  return { what: what as HandBackName, to, at: standIn ?? (what === 'gog-sign-in' ? GOG : STEAM) };
}

/** Whether this address is one of Steam's store pages past its sign-in page: the moment to look at who is signed in. */
export function steamStorePage(url: string, at: Addresses = STEAM): boolean {
  try {
    const u = new URL(url);
    const home = new URL(at.home);
    return (
      u.origin === home.origin &&
      u.pathname.startsWith(home.pathname) &&
      !u.pathname.startsWith(`${home.pathname}login`)
    );
  } catch {
    return false;
  }
}

const unescapeAttribute = (text: string): string =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/**
 * Who the store's front page, as Steam served it, says is signed in: the
 * account's number; "nobody"; or "unreadable" when the page no longer says
 * either in the way known here. The last matters: these pages are Steam's
 * own and it may change them, and then the person must be told that nothing
 * can be shared, not left looking at a store that never asks.
 * [verified 2026-11-21 against the live page, signed out: the page carries
 * `<div id="application_config" data-userinfo="{&quot;logged_in&quot;:false,...}">`.
 * The signed-in form (`logged_in: true` with `steamid`) is from the Playnite
 * project's Steam plugin, which reads the same attribute; not seen here.]
 */
export function steamWho(html: string): { steamid: string } | 'nobody' | 'unreadable' {
  const tag = /<div\s[^>]*id="application_config"[^>]*>/.exec(html)?.[0];
  const raw = tag ? /\sdata-userinfo="([^"]*)"/.exec(tag)?.[1] : undefined;
  if (raw === undefined) return 'unreadable';
  try {
    const info = JSON.parse(unescapeAttribute(raw)) as { logged_in?: unknown; steamid?: unknown };
    if (info.logged_in === false) return 'nobody';
    const id = typeof info.steamid === 'string' || typeof info.steamid === 'number' ? String(info.steamid) : '';
    return info.logged_in === true && /^\d{5,20}$/.test(id) ? { steamid: id } : 'unreadable';
  } catch {
    return 'unreadable';
  }
}

/** The number of the account signed in, or null when nobody is or the page cannot be read. */
export function steamAccount(html: string): string | null {
  const who = steamWho(html);
  return typeof who === 'object' ? who.steamid : null;
}

/**
 * The line written for a yes: the account's number and the ids of what it
 * owns, and nothing else of what Steam said. Null when Steam's answer is not
 * a list of ids. [verified 2026-11-21, signed out: the address answers
 * `{"rgOwnedApps":[],...}`.]
 */
export function steamAnswer(steamid: string, userdata: unknown): string | null {
  if (!/^\d{5,20}$/.test(steamid) || typeof userdata !== 'object' || userdata === null) return null;
  const apps = (userdata as { rgOwnedApps?: unknown }).rgOwnedApps;
  if (!Array.isArray(apps)) return null;
  const owned = apps.filter((id): id is number => Number.isInteger(id) && id >= 0 && id <= 0xffffffff);
  return JSON.stringify({ steamid, owned });
}

/**
 * The one-time code in the address a sign-in ends at, or null: only at the
 * site's own "done" address (same origin, same path), and only a code of
 * the plain letters such codes are made of. An address that merely mentions
 * that one, or sits on a host that begins like it, yields nothing.
 */
export function signInCode(url: string, at: Addresses): string | null {
  if (!at.done) return null;
  try {
    const u = new URL(url);
    const done = new URL(at.done);
    if (u.origin !== done.origin || u.pathname !== done.pathname) return null;
    const code = u.searchParams.get('code') ?? '';
    return /^[A-Za-z0-9_-]{8,400}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** The line written for a yes to a sign-in: the code, and nothing else. */
export function signInAnswer(code: string): string | null {
  return /^[A-Za-z0-9_-]{8,400}$/.test(code) ? JSON.stringify({ code }) : null;
}

/** The line written for a no. */
export const DECLINED = JSON.stringify({ declined: true });
