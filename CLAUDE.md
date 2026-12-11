# Crumpet Browser: working rules

Read this file at the start of every session, and re-read the Hard rules before
any commit. Then read `docs/STATUS.md` for where things stand.

Crumpet Browser is an open-source web browser for TVs, driven by a remote or game
controller. It is a Chromium shell with an original navigation layer, a
generic mode for any website and data-only profiles for specific sites. The
owner is Andrew (GitHub: AndrewGBest). Releases go out through GitHub Releases.

## Hard rules

These are not style preferences. A change that breaks one does not ship, even
if asked for casually. If a request conflicts with a rule, stop and say so.
The reasoning for each is in `docs/LEGAL-GUARDRAILS.md`.

1. **No third-party material in the repo or the packages.** No code, fonts,
   logos, artwork, sounds, screenshots or copied text from any website or
   service is committed or shipped. Libraries come as declared dependencies
   with their licences recorded. What Crumpet Browser fetches for the person at
   run time (filter lists, reviewed profiles, a site's icon, an extension
   the person adds) comes from its source, stays on their machine and is
   never committed. The Widevine library is never committed or bundled.
2. **DRM is left alone.** Protected playback goes through the browser's
   standard EME interface with the unmodified CDM. Never extract keys, patch or
   wrap the CDM, inspect or replay licence traffic, record or download streams,
   or work around a resolution or output restriction.
3. **Honest identity, with one kind of exception.** Everywhere it has no
   measured reason to do otherwise, Crumpet Browser says what it is: the embedded
   Chromium's real user agent, without the toolkit's tokens and with
   Crumpet Browser's own name and version at the end (Andrew, 2026-11-21: named to
   every site). **The exception** (Andrew, 2026-11-23: "If reporting as a
   different browser enhances the experience then you can do that.
   Otherwise report truthfully."): for a site where saying it is another
   browser or engine has been **measured** to make the experience better,
   Crumpet Browser may say so to that site. The conditions, all of them: the
   measurement is written in `docs/DECISIONS.md` with what was gained; the
   wording is fixed in `src/main/useragent.ts` and nowhere else; a profile
   chooses it by a keyword and can never supply or alter an identity, nor
   can the person (no user-agent switcher); Crumpet Browser's own name stays in
   it wherever the format has a place for one; no other maker's device,
   console or phone is named and no device ID or serial is invented. The
   two uses so far: a site whose profile says `view.device: "tv"` is told
   the engine TV apps run on, with Crumpet Browser as the device; a site whose
   profile says `view.device: "tv-browser"` is told what every site is
   told, with the plain words for a television with a browser added at
   the end. It is never
   used to get past DRM, a paywall or a region limit (rule 2 stands
   untouched).
4. *(Removed by Andrew, 2026-11-18. Crumpet Browser is a whole browser, not a
   client for streaming services. The number is kept so the other rules keep
   theirs. Rules 2, 3 and 5 still stand.)*
5. **Ad blocking is the person's to control.** As shipped, each site has
   its own switch, which starts off on verified sites (the reviewed list in
   the profiles repository) and on everywhere else. The person can change a
   site's switch, edit the list, or set blocking on or off for every site in
   Settings. Crumpet Browser never changes any of these for the person and never
   ships a default that turns blocking on for a verified site. It works by
   refusing requests on public filter lists: never in-stream ad skipping,
   never anti-detection. The starting-state decision is a tested pure
   function. This is about Crumpet Browser's own blocking. An extension the
   person added is theirs: its own rules are acted on, including rules
   that send a request elsewhere (Andrew, 2026-12-03: "An extension you
   added yourself should be allowed to").
6. **No trademarks in the name, app ID, icon or artwork.** Plain-text
   descriptions of compatibility are fine, with the non-affiliation notice.
   Site icons shown in the UI come from the site at run time, never the repo.
7. **Profiles are data.** A profile cannot contain or load code in format
   version 1. The validator rejects unknown keys. Never add a way for a profile
   to run script without a recorded decision and a new format version.
8. **Selectors come from evidence.** Nothing is added to a reviewed or
   built-in profile without an outline from the live site showing it. Never
   guess a selector from memory. Every site must still work, degraded, with no
   profile.
9. **No reverse engineering of services' apps.** The only inputs are pages
   served to a browser.
10. **Credentials are the user's business.** Sign-in happens on the site's own
    page. An agent or script never types, reads or handles passwords or
    one-time codes, and under `--automation` the on-screen keyboard stays out
    of those fields; a person's own key picks may pass to them. Passwords and
    codes are never logged. Crumpet Browser may keep a password only when the person
    asks it to, encrypted with the system's keyring, on this machine only,
    never synced or sent anywhere. When that keyring is locked, a screen of
    Crumpet Browser's own may take its password from the person and hand it to
    the keyring on this machine, to open it or make it; that password is
    never kept, logged or sent anywhere else (Andrew, 2026-12-04: "we want
    people to not use a keyboard at any step"). On that screen alone the
    on-screen keyboard works in a scripted run too, so it can be tested
    against a throwaway keyring with a made-up password (Andrew,
    2026-12-04: "in this case with the wallet testing I'm not worried
    about that, you may bypass that rule for testing this feature"); never
    a real keyring's password. Never commit cookies,
    profiles of browsing data, HAR files or anything captured from a
    signed-in session. The one exception (Andrew, 2026-12-01): a page
    outline, which is structure only, may come from a signed-in session
    once it has been checked to hold no names, titles, addresses or account
    details, and says that it was.
11. **Automation never spends money.** Any agent- or script-driven run uses
    `--automation`, which blocks purchase, rental, subscription and sign-up
    controls. Never disable or weaken the guard to get a test through.
12. **Privacy by default.** No telemetry, analytics or crash upload. Outlines
    contain structure only and are written locally. Every request Crumpet Browser
    makes by itself in the background is disclosed in Settings and can be
    turned off there; adding one needs a recorded decision. The one it cannot
    turn off is the engine's own download of the protected-playback
    component, which is disclosed.
13. **Least privilege in the shell.** Keep `contextIsolation: true`,
    `sandbox: true`, `nodeIntegration: false`, no `contextBridge` API exposed to
    web pages, default-deny permissions (a site gets camera, microphone,
    location and the like only when the person says yes for that site), no
    click-through on certificate errors.
14. **Stay current.** The shell is updated to each stable castLabs Electron
    release promptly. A browser on an old engine is unsafe; do not postpone
    this for features.

`npm run check` enforces the mechanical parts of these. Passing it is
necessary, not sufficient.

## How to work

- **Verify before claiming.** Run `npm run check` before every commit. Run
  `npm run e2e` (under `xvfb-run -a` if headless) after touching the shell,
  preload, navigation or guard. Report results as they are, including failures.
- **Say what is verified and what is not.** Anything not exercised against a
  live site is unverified; record it in `docs/STATUS.md`, not as done.
- **Test first for logic.** Geometry, input mapping, profile validation and
  matching, the guard, the ad-block decision, the outline sanitiser and URL
  rules are pure and must have unit tests for every change.
- **Fixtures are invented.** Pages in `test/fixtures/` are made-up layouts.
  Outlines from live sites may be committed only after checking they contain
  no titles, names or IDs.
- **Small dependencies.** Adding a runtime dependency needs a line in
  `docs/DECISIONS.md` saying why and what its licence is.
- **Record decisions.** Any choice a future session might re-argue goes in
  `docs/DECISIONS.md` with the date and the reason. Mark the agent's own
  choices as assumptions.
- **Keep STATUS current.** Update `docs/STATUS.md` at the end of each session.
- **Commits.** Small, one purpose each, imperative subject line. Use a branch
  and a pull request once others contribute.
- **Sources.** Andrew wants claims backed by sources and guesses labelled as
  guesses. Apply that to docs, commit messages and reports.

## Map

| Path | What |
|---|---|
| `src/main/` | Shell: starting up, sessions, profile store, ad blocking, updates |
| `src/main/browser/` | The window and everything in it, one subject per file (ARCHITECTURE.md 2.1) |
| `src/preload/` | Boots the layer in the isolated world |
| `src/layer/` | Navigation engine, profile interpreter, generic mode, pointer, player, on-screen keyboard |
| `src/chrome/` | Crumpet Browser's own screens: Home, menu, Settings, the profile editor's panels |
| `src/phone/` | The page a phone opens for typing from a phone |
| `src/voice/` | The page that hears speech, in a view of its own |
| `src/extension/` | What extensions' own pages and workers are given |
| `src/keyring/` | The screen that asks for the desktop keyring's password before the browser opens |
| `src/platform/` | Per-OS code |
| `src/shared/` | Types and the profile schema |
| `profiles/` | Built-in profiles and the template |
| `test/` | Unit tests, invented fixtures, end-to-end harness |
| `scripts/` | Build and rule checks |
| `docs/` | Design, architecture, profiles, guardrails, roadmap, status, decisions |
| `site/` | The project's website: plain files, published to GitHub Pages by a workflow |

## Commands

```
npm run check        # typecheck + lint + format check + unit tests + build + rule checks
npm run format       # lay the code out with Prettier
npm run e2e          # the real app against the invented fixtures, driven over the DevTools protocol
npm run e2e:package  # the same against a package built on the spot
npm run scorecard    # generic mode against the fixed list of public sites (test/scorecard/)
npm start            # a window; add an address to open it
npm run tv           # full screen
```

`e2e` and `scorecard` need a display: `xvfb-run -a npm run e2e` when headless.
Every scripted run uses `--automation` (rule 11); the harness in
`test/e2e/harness.mjs` adds it and there is no way to launch through it without.
