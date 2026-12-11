<div align="center">

<img src="assets/icon.png" width="96" height="96" alt="">

# Crumpet Browser

**A web browser for the TV.** Drive any website from the couch with a remote,
a game controller or a keyboard.

[Download](#install) · [Website](https://oncrumpet.github.io/Crumpet-Browser/) · [What works](#what-works) · [Release notes](docs/RELEASE-NOTES.md) · [Report a problem](https://github.com/OnCrumpet/Crumpet-Browser/issues/new/choose)

[![Latest release](https://img.shields.io/github/v/release/OnCrumpet/Crumpet-Browser?label=release)](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest)
[![Checks](https://github.com/OnCrumpet/Crumpet-Browser/actions/workflows/ci.yml/badge.svg)](https://github.com/OnCrumpet/Crumpet-Browser/actions/workflows/ci.yml)
[![Licence: GPL-3.0-only](https://img.shields.io/badge/licence-GPL--3.0--only-blue)](LICENSE)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/OnCrumpet/Crumpet-Browser/badge)](https://scorecard.dev/viewer/?uri=github.com/OnCrumpet/Crumpet-Browser)

<img src="site/images/social.png" width="820" alt="Crumpet Browser. A web browser for the TV, driven by a remote. Its icon, a white longboard coming out of a round portal on a blue-green tile, and Crumpet's name below">

<sub>Part of [Crumpet](https://github.com/OnCrumpet).</sub>

</div>

## What it is

Websites are built for a mouse or a finger. Crumpet Browser makes them work with
six buttons: up, down, left, right, OK and Back. It finds the things you can
press on a page and moves a highlight between them. There is nothing to set
up per site.

- **Any website.** News, search, shops, video, music, web apps. Not a list
  of supported services: a whole browser, built on Chromium.
- **Streaming services play.** Protected video plays through the browser's
  standard component (Widevine), as it does in other browsers.
- **An on-screen keyboard** comes up when you press OK on a text field, and
  you can also type from your phone or speak.
- **Any site can be an app.** Add a site to Home and to your TV's app list
  and it opens like one, with a full-screen loading screen in between.
- **A pointer when you need one.** One button gives you an on-screen cursor
  for the rare page the highlight cannot handle.
- **Profiles for the finishing touches.** A profile is a small settings
  file for one website: where the highlight starts, or that the site has an
  interface or a layout made for TVs, which Crumpet Browser then asks for. Profiles are
  data, not programs; anyone can
  [write one](https://github.com/OnCrumpet/Crumpet-Browser-Profiles).
- **Ad blocking you control**, per site, and **no telemetry** at all.

**What it is not:** it is not a media centre, it holds no content and it
unlocks nothing. You need your own accounts, and each site decides what it
shows you.

**How far along it is:** early, released and in daily use on its owner's TV.
It is tested by scripts against invented pages and a list of 68 well-known
sites (the 50 most-visited websites and 18 streaming services), and by its
owner with a remote. Nobody else has reported on it yet:
expect rough edges, and please [say what you find](https://github.com/OnCrumpet/Crumpet-Browser/issues/new/choose).

<table>
<tr>
<td><img src="site/images/home.png" alt="Home on first start: the search field, and three cards saying how to search, where your sites appear and how to get a pointer"></td>
<td><img src="site/images/menu.png" alt="The menu panel open over a page: address, Home, Back, Reload, zoom, pointer mode, ad blocking"></td>
<td><img src="site/images/keyboard.png" alt="The on-screen keyboard over a form"></td>
</tr>
<tr>
<td align="center"><sub>Home</sub></td>
<td align="center"><sub>The menu</sub></td>
<td align="center"><sub>The on-screen keyboard</sub></td>
</tr>
</table>

<sub>The pages in these pictures are invented for this project. Crumpet Browser shows real websites; their pictures are not ours to print.</sub>

## Install

Linux with a desktop session, on a 64-bit Intel/AMD or ARM machine. These
links always point at the newest release.

| | Intel / AMD | ARM |
|---|---|---|
| **AppImage** (updates itself) | [Crumpet-Browser-x86_64.AppImage](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest/download/Crumpet-Browser-x86_64.AppImage) | [Crumpet-Browser-arm64.AppImage](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest/download/Crumpet-Browser-arm64.AppImage) |
| **Flatpak** file | [Crumpet-Browser-x86_64.flatpak](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest/download/Crumpet-Browser-x86_64.flatpak) | [Crumpet-Browser-aarch64.flatpak](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest/download/Crumpet-Browser-aarch64.flatpak) |
| **tar.gz** | [Crumpet-Browser-x64.tar.gz](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest/download/Crumpet-Browser-x64.tar.gz) | [Crumpet-Browser-arm64.tar.gz](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest/download/Crumpet-Browser-arm64.tar.gz) |

**AppImage:** download it, make it runnable, run it.

```
chmod +x Crumpet-Browser-x86_64.AppImage
./Crumpet-Browser-x86_64.AppImage
```

**Flatpak:** `flatpak install --user ./Crumpet-Browser-x86_64.flatpak`, then
`flatpak run` it or pick it from your app list. It is a file, not on Flathub,
so it does not update itself.

### Coming from Longboard

Crumpet Browser was called Longboard until version 0.4.0. Longboard does not
update itself into Crumpet Browser: download it once from the table above.

- **Comes with you** (AppImage and tar.gz): the first time it starts,
  Crumpet Browser takes over Longboard's folder, with your settings, history,
  list of apps and profiles. Close Longboard first: while it is running its
  folder is left alone, Crumpet Browser starts empty, and the folder is not
  taken over at a later start.
- **Does not come with you:** sign-ins and kept passwords, where the system
  keyring is in use. The keyring files the key they are locked with under
  the program's name, which changed. Sites ask you to sign in again.
- **The Flatpak starts empty.** It is a new app, `io.github.oncrumpet.browser`,
  beside Longboard's `io.github.andrewgbest.Longboard`, and Flatpak keeps
  each app's files to itself. Set it up again, then remove Longboard.

None of this has been tried on a real Longboard install: it is what the code
does, checked by the automated tests.

Each file's SHA-256 digest is on the
[release page](https://github.com/OnCrumpet/Crumpet-Browser/releases/latest).
From 0.3.28 a release also says, verifiably, that it was built by this
repository's workflow: `gh attestation verify <file> -R OnCrumpet/Crumpet-Browser`.
The ARM packages are built and tested by script on ARM machines and have not
yet been tried on an ARM TV box.

## Buttons

| Button | Does |
|---|---|
| Arrows, D-pad | Move the highlight; scroll when there is nothing to move to |
| OK, Enter, A | Select. On a text field: the on-screen keyboard |
| Back, Backspace, Escape, B | Back; Home from a site's first page |
| Menu key, Start, Ctrl+O; or Up twice at the top of a page (in pointer mode, with the pointer at the top edge) | The menu: address, Home, Back, Forward, Reload, zoom, pointer, ad blocking for this site, Speak, Type from a phone, tabs, history, Settings |
| "Pointer mode" in the menu, F2, pressing the right stick | The on-screen pointer, on and off |
| Back or B, held, with the pointer out | The pointer away (a press is Back, as usual) |
| A remote's Home button | Home |
| Ctrl+Q | Quit |

While a video plays, OK pauses and plays, left and right seek, and up and
down bring up the player's own controls. A remote's or keyboard's buttons can
be given other jobs in Settings; a controller's in `config.json` (Settings
says where that file is).

## What works

Any site should be usable; these are the ones somebody has actually sat
through. "Tested" means by the owner or by script on the date in
[docs/STATUS.md](docs/STATUS.md), which has the detail and the rough spots.
Names are used only to say what was tested; see the notice at the foot.

| Site | State | Notes |
|---|---|---|
| YouTube | Works, in its TV interface | Crumpet Browser opens the interface the site makes for TVs, with previews |
| Netflix | Works | Browsing, search, playback and the progress bar |
| Prime Video | Works | With a reviewed profile |
| Disney+ | Works | |
| Apple TV | Works | |
| Spotify | Works | With a reviewed profile |
| Sportsnet+, TSN | Work | Live channels play; the player sits in a long page and is reached with the arrows |
| Players embedded from another site | Work | OK on the player takes it full screen, where the remote drives it |
| Rogers Xfinity Stream | **Does not play** | The service refuses playback on Linux in any browser we tried ([issue 1](https://github.com/OnCrumpet/Crumpet-Browser/issues/1)) |
| The 68 surveyed sites: the 50 most-visited websites and 18 streaming services | Navigable | The highlight gets around each, signed out, when last surveyed (0.3.27); see [docs/SCORECARD.md](docs/SCORECARD.md) |

> [!NOTE]
> Picture quality is the service's decision. Several services send a browser
> on Linux a smaller picture than they send a TV app, because of how
> protected playback works there (Netflix, for one, lists browsers on Linux
> as "up to HD (720p)":
> [its help page](https://help.netflix.com/en/node/23742)). Crumpet Browser does not, and will not, work
> around that.

## What is missing

Compared with a mainstream browser, today:

- **No Safe Browsing as the big browsers have it.** From 0.3.29 Crumpet Browser
  asks before opening a site that is on one of three public lists of
  harmful sites. That catches what the lists know about; a service that
  is asked about every address, as Google's is, catches more and sooner.
  Up to 0.3.28 nothing warns at all.
- No sync between machines and no translation.
- Passwords are kept only on a system with a keyring, and only filled in
  when asked; there is no other autofill. Speech is English only.
- Extensions from the Chrome Web Store can be added, but not all work
  (`docs/EXTENSIONS.md` says which were tried). One that blocks by rule
  lists blocks; its rules that rewrite a request's headers are not acted on.
- Ad blocking refuses requests that a public filter list names. It does not
  hide the gaps ads leave and does nothing about adverts inside a video.
- USB, serial and screen capture are refused to every site.
- Linux only. An Android TV version is researched, not built.

## What it will not do

- **Remove or work around DRM**, download streams, skip adverts inside a
  video, or get round a paywall or a region limit.
- **Send telemetry.** No analytics, no crash upload. What it fetches by
  itself in the background is listed in Settings and in
  [PRIVACY.md](PRIVACY.md), and can be turned off, but for one thing the
  engine fetches.
- **Pretend to be something it is not, except where that is measured to
  help.** Crumpet Browser tells sites what it is: the engine it is built on, and
  its own name. The two exceptions today: a site with an interface made
  for TVs is told the engine TV apps run on, with Crumpet Browser as the device,
  because that is what makes the site serve its TV interface; and a site
  with a larger layout for browsers on TVs is told, after everything
  Crumpet Browser always says, that it is on one. It never
  claims to be another maker's device, and never does this to get past DRM,
  a paywall or a region limit.

The reasons are in [docs/LEGAL-GUARDRAILS.md](docs/LEGAL-GUARDRAILS.md).

## Build it yourself

Node 22 or newer, on Linux:

```
git clone https://github.com/OnCrumpet/Crumpet-Browser
cd Crumpet-Browser
npm install
npm start          # in a window; add an address to open it
npm run tv         # full screen, as on a TV
```

[CONTRIBUTING.md](CONTRIBUTING.md) says how to help: report a site, write a
profile (no programming needed), or change the code. Questions go to
[Discussions](https://github.com/OnCrumpet/Crumpet-Browser/discussions);
[SUPPORT.md](SUPPORT.md) says what goes where.

## Documents

| Document | What it covers |
|---|---|
| [docs/DESIGN.md](docs/DESIGN.md) | What Crumpet Browser is, who it is for, how it behaves |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it is built |
| [docs/PROFILES.md](docs/PROFILES.md) | The profile format, the catalogue, import and export |
| [docs/LEGAL-GUARDRAILS.md](docs/LEGAL-GUARDRAILS.md) | The rules and why they exist |
| [docs/STATUS.md](docs/STATUS.md) | What exists and what has been checked, newest first |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Choices made, with dates and reasons |
| [docs/RELEASE-NOTES.md](docs/RELEASE-NOTES.md) | What changed in each release |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Order of work |
| [docs/SCORECARD.md](docs/SCORECARD.md) | How it did on a fixed list of public sites |
| Research: [browsers](docs/RESEARCH-BROWSERS.md), [store and ARM](docs/RESEARCH-STORE-ARM.md), [Android](docs/RESEARCH-ANDROID.md), [voice](docs/RESEARCH-VOICE.md) | What others do and what was found, with sources |
| [PRIVACY.md](PRIVACY.md) | What it sends, to whom, and what it keeps |
| [SECURITY.md](SECURITY.md) | How to report a security problem |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | How people here treat each other |
| [CLAUDE.md](CLAUDE.md) | Working rules for every contributor, human or AI |

## How it is made

The code is written with Claude Code, an AI coding agent, directed and tested
by the owner, who is responsible for what is released. It grew out of
[Tropic Video](https://github.com/AndrewGBest/Tropic-Video), which does this
for one website.

## Licence

GPL-3.0-only for the application (the text is in [LICENSE](LICENSE)). Profiles in the shared catalogue are data and are
CC0-1.0, free for anyone to reuse.

Ad blocking uses the request matcher from Ghostery's adblocker library
(MPL-2.0, https://github.com/ghostery/adblocker), which is built into the
program, and the EasyList filter list (https://easylist.to, by the EasyList
authors, GPL-3.0 or CC BY-SA 3.0), which is not part of Crumpet Browser: each
copy of Crumpet Browser downloads it from its authors.

The warning before sites that may be harmful goes by three lists, none of
them part of Crumpet Browser, each downloaded by each copy from its publisher:
the Online Malicious URL Blocklist (malware-filter, from abuse.ch URLhaus;
CC0, https://gitlab.com/malware-filter/urlhaus-filter), Badware risks
(uBlock Origin; GPL-3.0, https://github.com/uBlockOrigin/uAssets) and the
Phishing Army blocklist (Andrea Draghetti, https://phishing.army). None of
their makers has endorsed Crumpet Browser.

Crumpet Browser is part of [Crumpet](https://github.com/OnCrumpet).

Crumpet Browser is an independent project. It is not affiliated with any website or
streaming service it can display. It does not provide, unlock or bypass access
to any content and does not remove or work around DRM.

The names of websites and services above are used only to say what was
tested. They belong to their owners, who have not endorsed Crumpet Browser.
