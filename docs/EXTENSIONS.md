# Extensions: what was tried

Crumpet Browser adds extensions from the Chrome Web Store (DESIGN.md 4.11). The
engine it is built on has only part of what Chrome gives extensions, so
some work and some do not. This page says which were tried and what was
seen. It is a record of a scripted look, not a promise.

Independent work. Not affiliated with, endorsed by or supported by Google or
by the makers of any extension named here. Names are used only to say which
extension a line is about.

## How it was done

`xvfb-run -a node test/scorecard/extensions.mjs` adds each extension on
`test/scorecard/extension-list.json` through Crumpet Browser's own screens (the
store page, the menu's "Add this extension", the question), each in a new
data folder, with `--automation` and the engine's sandbox on. It then starts
Crumpet Browser a second time on a plain page and records: whether the
extension's background worker is running; which `chrome.*` interfaces its
code names that it is not given; whether its button is in the menu; and
whether its panel opens beside the page with something in it, and is told
the page is the tab in front. Nothing is signed in to.

**What this cannot tell:** whether an extension does its job. A password
manager's panel opening says nothing about filling a password; that needs a
person and their account.

## 2026-12-03, Crumpet Browser after 0.3.36 (not released), castLabs Electron 45.2.1

All twelve were fetched, passed the signature check and were added.

| Extension (version) | Worker | Panel beside the page | Not given | Seen |
|---|---|---|---|---|
| Bitwarden (2026.11.0) | runs | opens: its start screen, "Create account" and "Log in" | `sidePanel` | Signing in and filling were not tried (they need an account) |
| Dark Reader (4.9.135) | runs | opens, with its switches for the site in front | `fontSettings` | Worked on 2026-11-19 too |
| uBlock Origin Lite (2026.1127.1828) | runs | opens, shows the site and its filtering mode | `userScripts` | **Blocks:** with Crumpet Browser's own blocking off, three ad and tracker addresses were refused and two ordinary ones answered. Its redirect rules were not measured |
| SponsorBlock (6.1.6) | runs (did not before this day's fix) | opens | - | Not tried on a video |
| Return YouTube Dislike (4.1.7) | runs | opens | `identity` | Not tried on a video |
| 1Password (8.12.48.25) | runs | none until it is set up: its button does nothing, with an error in its own code | `devtools` | Opens its welcome page when added. Setting up needs its desktop program or an account; not tried |
| Proton Pass (1.45.0) | runs | opens: "Sign in with Proton" | - | Signing in not tried |
| Privacy Badger (2026.9.15.2) | runs | opens | - | Its rule-based blocking should now act; not measured |
| Tampermonkey (5.5.1) | runs | opens, and says user scripts must be allowed | - | **Does not work:** it needs the `userScripts` interface, which the engine lacks |
| Video Speed Controller (0.11.2) | runs | opens: its speed buttons | - | Not tried on a video |
| Ghostery (10.6.16) | runs | opens | `browsingData`, `userScripts` | In one of three runs its worker was not yet running six seconds after the start |
| Enhancer for YouTube (3.0.19) | runs | opens | - | Opened its settings page in front of the page asked for, on the second start too |

"Not given" leaves out `browserAction`, the older name for `action`, which
extensions ask for only as a fallback.

## Known limits

- An extension's rules that rewrite a request's headers are not acted on.
  Rules that block, allow, redirect or upgrade to https are (redirects
  only for an extension that asked for access to sites, as in Chrome).
- `userScripts`, `sidePanel`, `identity`, `devtools`, `fontSettings` and
  `browsingData` are not there. An extension that cannot do without one of
  them does not work.
- What an extension adds to the right-click menu for a page as a whole is
  a row under "From extensions" on the menu's "This page". Its entries for
  a link, a picture or chosen text are not offered: Crumpet Browser has no way to
  say which link or which words.
- A notice an extension puts up is shown as Crumpet Browser's own notice: its
  title and words, for a few seconds. It cannot be pressed.
- An extension's keyboard shortcuts do nothing: a remote has no keys for
  them.
- Extensions do not run in private tabs or in apps that keep their own
  sign-ins.
- An extension cannot open a page by itself in the first 20 seconds after
  Crumpet Browser starts.
- Without the engine's sandbox (some systems make Crumpet Browser run so), an
  extension's worker gets none of the added interfaces.
