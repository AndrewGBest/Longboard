# Crumpet Browser: guardrails and why

Not legal advice. These are the lines the project has chosen to stay behind,
with the reasoning for each. The project began as Tropic Video, a client for
streaming sites, and several rules came from there; they were gone over on
2026-11-18, when it became a general web browser for a TV named Longboard
(renamed Crumpet Browser on 2026-12-10), and
Andrew removed one and changed two (DECISIONS.md). The short form is the Hard
rules list in [CLAUDE.md](../CLAUDE.md); the numbers match.

| # | Rule | Why, for a browser |
|---|---|---|
| 1 | No third-party material in the repo or the packages (reworded 2026-11-19 to say what is fetched at run time) | Copying a site's code, artwork, fonts or text is the plainest copyright problem a project like this can have. Open-source libraries are used as ordinary dependencies, each with its licence recorded in DECISIONS.md; filter lists and the Widevine module are fetched by each copy and never committed or bundled |
| 2 | DRM is left alone | Circumventing access controls is unlawful in many places regardless of intent. Crumpet Browser uses the standard interface with the unmodified module and never works around a quality or output limit |
| 3 | Honest identity | Claiming to be another browser, another system or another maker's TV or console to get service not offered to this one is misrepresentation, and usually the first step of a DRM workaround. The cost is accepted: some sites treat a Linux browser worse. "Desktop site" changes only the width a site is given. **Amended by Andrew, 2026-11-21:** saying that Crumpet Browser is running as a TV is not a misrepresentation, because it is one. For a site whose profile says `view.device: "tv"`, Crumpet Browser adds that one statement after its unchanged identity (real engine, real version, real system, its own name; no other maker, model or serial). **Second use, 2026-11-23:** for a site whose profile says `view.device: "tv-browser"`, the unchanged identity with the generic words for a television with a browser at the end, measured to be what makes one site's pages reachable with a remote (docs/DECISIONS.md). Limits that stay: fixed wordings set in the code, no identity from a profile or from the person, and never as a way past DRM, payment, region or resolution limits. **Not legal advice, and a risk that is accepted:** a site's terms may still say its TV interface is only for its own apps or certified devices, and a site can stop serving it to Crumpet Browser at any time. **Amended again by Andrew, 2026-11-21:** Crumpet Browser's own name and version are part of the identity, to every site. Until then the name was taken out so that Crumpet Browser looked like any Chromium; that is the opposite of what the search company's published guidance for browsers asks ("identify itself clearly in its User-Agent", "not use another browser's User-Agent string"), and its sign-in refused the nameless identity and accepted the named one. The cost, accepted: any site can tell a Crumpet Browser user from other people, and a site may treat an unfamiliar name worse. **Amended by Andrew, 2026-11-23** ("If reporting as a different browser enhances the experience then you can do that. Otherwise report truthfully."): for a site where it has been measured to make the experience better, Crumpet Browser may say it is another browser or engine. First use: a site with an interface for TVs is told the engine TV apps run on (measured: the video site's TV app serves its first tier instead of its third, with page animation). **Said plainly (2026-12-11):** this identity does not add to the honest one, it replaces it. It names another engine, Cobalt, with that engine's version and its Starboard number, none of which is true of Crumpet Browser, and leaves Chromium out: `Mozilla/5.0 (<system>) Cobalt/<version> (unlike Gecko) v8/<real version>-jit gles Starboard/<number>, CrumpetBrowser_TV_<chip>_<year>/<version> (CrumpetBrowser, <system>)` (`src/main/useragent.ts`). The device part read `Longboard_TV_… (Longboard, …)` when it was measured; **with the new name it has not been measured again** (DECISIONS.md, 2026-12-11). **Not legal advice, and a risk that is accepted by the owner:** this is a statement to a site that is not true, made to be served an interface the site gives that engine; a site's terms may forbid it and a site may stop serving it. What limits it: the measurement on record, one fixed wording in the code, Crumpet Browser's own name as the device, no other maker's device named, no device ID invented, and never as a way past DRM, payment or region limits |
| 4 | *Removed* | It said streaming services were not altered: no rewriting of responses, headers or scripts on any site, no region workarounds, and no direct control of a site's video. It was written for a streaming client. A browser legitimately does things it forbade (sending Do Not Track, showing a reader view), so Andrew removed it. What still holds is in the note below |
| 5 | Ad blocking is the person's to control, with careful defaults (reworded 2026-11-19 to name the settings for every site) | See below |
| 6 | No trademarks in names, icons or artwork | Profile names and settings may name a site in plain text. Tiles and launcher entries use the site's own icon as served to the person's machine, never one stored in the repo |
| 7 | Profiles are data | A profile that could run code would make the catalogue a way to attack users. Data-only profiles can be reviewed by reading them |
| 8 | Selectors come from evidence | Keeps profiles honest and reviewable, and keeps guesses out |
| 9 | No reverse engineering of services' apps | The only inputs are pages served to a browser |
| 10 | Credentials are the user's business | An agent or script never types, reads or handles passwords or codes; they are never logged; nothing from a signed-in session is committed. Changed 2026-11-18: Crumpet Browser may keep a password when the person asks, encrypted with the system's keyring, on the machine only. Built 2026-11-19: kept only when asked, only with a real keyring, filled only on a press, never in a scripted run |
| 11 | Automation never spends money | Agent- or script-driven runs use the automation flag, which blocks purchase and sign-up controls |
| 12 | Privacy by default | No telemetry. Changed 2026-11-18 from a fixed list of two background requests to a test every such request must pass: disclosed in Settings, can be turned off there, added only by a recorded decision. As of 2026-12-01 they are, of Crumpet Browser's own: the profile index, the filter lists, the harmful-site lists, the check for a new version and, before installing one, its build record, the check for newer versions of extensions when any are installed, the icons of sites on Home, search suggestions (off unless turned on), and the speech model (fetched once and only when agreed to). The list kept current is the text Settings shows (`src/shared/about.ts`) and one the engine makes that cannot be turned off (the Widevine component) |
| 13 | Least privilege in the shell | Sandboxed, isolated pages; nothing exposed to them (an extension the person added runs in the pages it asked for, as extensions do; its interfaces exist only in its own pages and workers); no way past a certificate error. Stricter than mainstream browsers on the last point, on purpose |
| 14 | Stay current | A browser on an old engine is unsafe. The project updates the engine promptly, and each copy looks for a new release daily and, as an AppImage, installs it |

## With rule 4 gone

Removing the rule did not change what Crumpet Browser does. As of 2026-11-18 it
still changes no response and sends a site's player ordinary key presses
rather than driving its video directly. It does now put things into pages,
each by a recorded decision: a stylesheet for the highlight and bigger
focused cards (`src/layer/ui/tv.css`), and, in the page's own world, the
corrections that make the page tell the truth about what this engine can
play (`audio-truth`, `video-truth`; ARCHITECTURE.md). Changing any of these
is an ordinary recorded decision.

What remains forbidden, by the rules that are left:

- Anything touching DRM, including getting round a quality or output limit (rule 2).
- Claiming to be another device, system or browser, except in the measured
  and recorded cases rule 3 now allows; never another maker's device, and
  never to get past DRM, a paywall or a region limit (rule 3).
- Skipping or hiding advertising inside a video stream, and defeating a
  site's detection of ad blocking (rule 5). This is about what Crumpet Browser
  does itself. What an extension the person added does by its own rules is
  that extension's doing (Andrew, 2026-12-03).

What no rule forbids any longer (confirmed by Andrew, 2026-11-19: "Now that
rule 4 is gone they aren't forbidden"): region or VPN workarounds, and
changing pages on sites, within rules 2, 3 and 5. Neither has been built;
each would be an ordinary recorded decision.

## Ad blocking

Andrew's decisions (2026-11-18). This is where Crumpet Browser departs from Tropic
Video's rules, so the scope is written down carefully.

- **Every site has a switch.** The person can turn blocking on or off for
  any site, including streaming services.
- **Starts off on verified sites:** websites reviewed by a person and listed
  as having non-malicious advertising. Prime Video and YouTube are Andrew's
  examples.
- **Starts on everywhere else.**
- **Crumpet Browser never flips the switch by itself.**
- **The person can set it for all sites at once** (Andrew, 2026-11-18): on
  everywhere, ignoring the list of sites where it starts off, or off
  everywhere. They can also edit that list for themselves. Crumpet Browser ships
  with neither: the starting positions above are what a new copy does.
- **Trackers too, when asked** (Andrew, 2026-11-18): a setting adds the
  public EasyPrivacy list. It works by the same per-site switch, so it is
  off wherever ad blocking is off.
- **What it is:** refusing network requests that match public filter lists,
  as many browsers do. As built: only requests are refused. Nothing on a
  page is hidden, no script is put into a page, no response or header is
  changed, and nothing is served in place of what was refused.
- **The lists are not Crumpet Browser's and are not shipped.** Each copy
  downloads EasyList from its authors (dual licensed GPL-3.0-or-later and
  CC BY-SA 3.0-or-later; https://easylist.to/pages/licence.html). The
  matching code is Ghostery's adblocker library, MPL-2.0, which Mozilla's
  FAQ says may be combined into a GPL work
  (https://www.mozilla.org/en-US/MPL/2.0/FAQ/). Both are named in the README.
- **What it is not:** skipping, hiding or shortening advertising that is part
  of a video stream, or defeating a site's detection of blocking. Those stay
  forbidden whatever the switch says.

Risk, in the agent's judgment **[Guess]**: letting a person switch blocking
on for a paid, DRM-protected service is the part most likely to draw a
complaint from a service. The agent recommended locking it off there; Andrew
chose a switch that starts off. What keeps the project's own conduct
defensible is that the default respects those sites and the choice to change
it is the person's.

## The name

The project began as Tropic Video. It was named "Longboard" on 2026-11-18,
and renamed "Crumpet Browser" on 2026-12-10 and 11, when it joined Crumpet
(DECISIONS.md). What follows down to the note of 2026-12-11 is about the
name LONGBOARD only.

"Longboard" was chosen on 2026-11-18 after a first screen only. Third-party
trademark listings show a cancelled LONGBOARD registration for telecom
software and at least two live LONGBOARD registrations whose goods the agent
could not read. Before a public release: look both up on the USPTO register,
search the Canadian register, and be ready to rename. Sources are in
DECISIONS.md.

**Not done properly yet (2026-12-01).** Releases have been public since
0.1.0. A web search on 2026-12-01 found no LONGBOARD registration for
software in the results it gave: a dead magazine mark (US serial 74371989),
LONGBOARD PHARMACEUTICALS (serial 90232106) and LONGBOARD THERAPY
(serial 85884840), none for software. That is not a register search. The
search itself (USPTO Trademark Search, classes 9 and 42; the Canadian
Trademarks Database) needs a person at those sites, and is Andrew's, or a
lawyer's.

**"Crumpet" and "Crumpet Browser": no screening on record (2026-12-11).**
Nothing in this repository records a trademark search, of any kind, for
"Crumpet" or "Crumpet Browser": not a first screen, not a register search.
The paragraphs above were about LONGBOARD and say nothing for the new
name. Rule 6 (no trademarks in the name, app ID, icon or artwork) is
therefore **unverified for the name the browser now has**, its app ID
`io.github.oncrumpet.browser` and its icon. The search is the same one
that was owed for Longboard (USPTO, classes 9 and 42; the Canadian
Trademarks Database), and is Andrew's, or a lawyer's. If one was made
elsewhere for Crumpet as a whole, it should be recorded here.

## The notice

Shown on the About panel and in the README of every release, word for word
(a test compares them):

> Crumpet Browser is an independent project. It is not affiliated with any website or
> streaming service it can display. It does not provide, unlock or bypass access
> to any content and does not remove or work around DRM.

## Rights holders

If you represent a rights holder and have a concern, open an issue on the
repository and it will be addressed promptly.
