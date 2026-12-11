An early build of Crumpet Browser (known until now as Longboard), a web browser for the TV driven by a remote or
game controller. Its owner has tested it at a TV with a remote, and it is checked
by automated tests; not every part has been tried by hand. Expect rough
edges.

New in 0.4.2:

- **The menu's last two buttons can be read again.** "Quit Crumpet Browser" is
  longer than "Quit Longboard" was, and side by side with "About and help" both
  were cut short. Each now has a line of its own. Seen and fixed by using the
  released 0.4.1 at a desk.

New in 0.4.1:

- **Coming from Longboard:** the entries Longboard left in the TV's app list,
  which opened nothing once its folder was taken over, are removed. And
  Longboard's folder is no longer taken while Longboard is still running:
  close it before you start Crumpet Browser for the first time.
- **The colour is Crumpet's Sea salt**: the blue-green of the icon, in place
  of Longboard's green, on Home, in the menu and Settings, on the on-screen
  keyboard and on the phone page.
- **Updates are safer.** A new version is checked as the file that is on the
  disk, not as it arrived; a full or failing disk stops the update and no
  longer leaves it waiting; and the version you had is kept beside the new
  one as `Crumpet-Browser-….AppImage.old`, so you can go back by hand.
- **Lists stay fresh on a browser left running**: the filter lists and the
  reviewed profiles are looked at every hour and fetched when they are due,
  not only when Crumpet Browser starts. Settings says where your own filter
  lists come from, if `config.json` names any, where it said easylist.to.
- **Sharing with another program** (Crumpet Store asking for a sign-in): a
  request you have not answered within ten minutes is refused for you, and a
  second program asking in the meantime is told no, so the question on screen
  is always about the program you started with.
- The page for typing from a phone says truly who could read what you send:
  nobody who is only listening on your network; someone able to change what
  travels on it could.
- Every download now carries Crumpet Browser's licence and the licences of
  the libraries in it (`LICENSE`, `THIRD-PARTY-NOTICES.md`), and there is a
  page saying what the browser sends and keeps: `PRIVACY.md`.
- Built on a newer browser engine (castLabs Electron 45.5.0).
- Checked by the automated tests on both kinds of processor, on the new
  engine, and used by hand at a desk with a keyboard (Home, the menu, the
  on-screen keyboard, YouTube's TV app). **Not tried at a TV with a remote,
  and not on an install that had Longboard before.**

New in 0.4.0:

- **Longboard is now Crumpet Browser.** The same browser under Crumpet's name,
  with Crumpet's icon. The program is `crumpet-browser`, its downloads are named
  `Crumpet-Browser-…`, and the desktop knows it as `io.github.oncrumpet.browser`.
- **Some of what you had comes with you**: the first time it starts,
  Crumpet Browser takes over Longboard's folder, with your settings, history,
  list of apps and profiles. **Sign-ins and kept passwords do not come with
  it where the system keyring is in use** (corrected 2026-12-11): the keyring
  files the key they are locked with under the program's name, which
  changed, so sites ask you to sign in again and passwords have to be kept
  again. The Flatpak is a new app beside Longboard's (Flatpak keeps each
  app's files to itself): install it, set it up again, then remove Longboard.
- **Longboard does not update itself into this version**: its files have new
  names. Download Crumpet Browser by hand once; it updates itself from then on.
- Websites Longboard added to the TV's app list are added again under
  Crumpet Browser's name at its first start. In this version Longboard's own
  entries for them are left behind beside the new ones and no longer open
  the site (corrected 2026-12-11; 0.4.1 removes them).
- To a website it now says `CrumpetBrowser/<version>` at the end of what it
  says it is, where it said `Longboard/<version>`.
- Tested by the automated checks. Not tested: taking over a real Longboard
  folder on a person's device, and the Flatpak. The two corrections above
  come from reading the code, not from a real install either.

New in 0.3.46:

- **Longboard has moved to github.com/OnCrumpet/Crumpet-Browser**, as part
  of Crumpet; it becomes Crumpet Browser later. Its website is now
  oncrumpet.github.io/Crumpet-Browser, and the old one sends you there.
  This version looks for new versions there directly. A copy older than
  0.3.44 cannot follow the move and will not find new versions by itself:
  download this one by hand.
- Settings says where the reviewed profiles come from by their new name,
  Crumpet-Browser-Profiles.
- Tested by the automated checks. That the move works was checked by
  asking the new addresses for the release list and the profiles.

New in 0.3.45:

- **Longboard's new home has its name.** The repositories it moves to on
  GitHub are named after the products: github.com/OnCrumpet/Crumpet-Browser,
  and its reviewed profiles OnCrumpet/Crumpet-Browser-Profiles. 0.3.44 knew
  them by shorter names; this version looks for new versions and profiles
  there first, and at the old addresses while they are still there. Update
  to this version before Longboard moves.
- Tested by the automated checks. Not yet tested against the moved
  repositories, which do not exist until the move is made.

New in 0.3.44:

- **Longboard is moving house.** Its home on GitHub moves to the Crumpet
  organisation (github.com/OnCrumpet/browser, and its reviewed profiles
  to OnCrumpet/browser-profiles); later it takes Crumpet's name. From
  this version Longboard looks for new versions and profiles at the new
  addresses first and at the old ones while they are still there, and
  accepts a new version built by the release process of either. A copy
  older than this one will stop finding new versions once the move is
  made, so update to this one.
- **Arrows reach a video player beside a chat** on a page that scrolls
  inside a box, as streaming sites' channel pages do: the picture is a
  stop from above, below and beside; OK fills the screen by the site's
  own button; Up lands on play/pause.
- **A cookie notice beside a dark layer over the whole screen** can be
  reached: the first Down no longer goes to a link under the layer.
- Tested by the automated checks, with made-up addresses standing in
  for both homes. Not yet tested against the moved repositories, which
  do not exist until the move is made.

New in 0.3.43:

- **A player's language panel closes when you leave it.** 0.3.42 was not
  enough: while the highlight was on any of the player's controls,
  Longboard put the pointer back in the middle of the screen every
  second to keep the controls showing, on top of the panel, so the panel
  stayed open. Now the pointer stays there only while the highlight is in
  the panel or on the button that opened it. Move the highlight
  elsewhere, or press Back, and the panel closes, as it would for a
  mouse.
- Tested on a made-up player whose panel behaves the way the one on the
  TV did. Not yet tested on the film service where it was seen.

New in 0.3.42:

- **Back closes a player's language panel.** To keep a video player's
  controls on screen, Longboard keeps the pointer in the middle of the
  screen, and a panel that opens there (such as a list of audio and
  subtitle languages) stayed open under it. Back now moves the pointer
  onto the picture, away from the panel, so a panel that closes when the
  pointer leaves it closes. If it is still open, the next Back works as
  before.
- Tested on a made-up player that behaves this way. Not yet tested on
  the film service where it was seen.

New in 0.3.41:

- **A web app has one tab.** Each time an app was started, Longboard
  kept the app's tab from last time and opened it again in another, so
  tabs of the same app piled up. Opening an app now goes back to the tab
  it is in, as you left it, and its old tabs from earlier starts are
  closed the first time you open it. Tabs of other sites, private tabs
  and apps that keep their own sign-ins are left as they are.
- **The extensions store's "Choose Chrome" notice can be dismissed.** It
  is a small frame laid over the page, and the highlight only went into
  it if you pressed OK on its outline. Now an arrow that reaches a frame
  like this goes straight in, so its "no" can be chosen.
- **The store says how to add an extension.** Its own "Add to Chrome"
  button is shut to every other browser. On an extension's page,
  Longboard now says to open the menu and choose "Add this extension",
  which is how extensions are added.
- Tested by automated tests and on the live store. Not yet tested on a
  TV, nor the "how to add" notice when the page is reached from a card
  in the store.

New in 0.3.40:

- **After a sign-in for another program, Longboard gets out of the way.**
  The Bilby app store can ask Longboard to show a store's sign-in page on a
  TV. Once you had answered Longboard's question, it stayed in front and
  told you to go back yourself. Now a Longboard that was opened only for
  that closes, and one that was already running steps back and keeps your
  pages, so the program that asked is in front again.
- **Another program can ask to be signed in to GOG.** Until now such a
  program could only be handed a list (your Steam library). It can now ask
  for a sign-in to GOG: Longboard shows GOG's own sign-in page, then asks
  "Sign that program in?", saying in plain words that the program would be
  able to act as you on GOG, to see what you own there and download it,
  until you sign it out. Nothing is shared unless you say yes, and the
  highlight starts on "Do not share". Your password is never shared.
- **A program that asks is told at once that it was understood**, so one
  asking an older Longboard for something it does not know no longer waits
  for an answer that never comes.
- On Home, the label on a tile ("Reviewed", "Yours") no longer runs over
  the site's icon. Start-up says in the log which keyring was found.
- Tested by the automated checks against invented stores. Not tested
  against GOG itself from Longboard, with Bilby on a real TV, or that a
  Longboard that steps back leaves the other program in front on every
  desktop.

New in 0.3.39:

- **The Flatpak no longer shows the wallet's own window, or black pages.**
  In the Flatpak, Longboard could not reach KDE Wallet or GNOME Keyring,
  so 0.3.38's own unlock screen never appeared there: the wallet asked in
  a window of its own, and until it was answered every website stayed
  black while Home worked. The Flatpak may now talk to the desktop's
  keyring, and to nothing else new, so the unlock screen works there too.
- **KDE Wallet is recognised under another desktop's name.** A session
  that is not called KDE but runs KDE Wallet (a game console's session on
  a KDE machine) now gets the same screen.
- **A keyring that does not answer is said so on screen.** When the
  desktop's keyring is one Longboard cannot open and nothing has answered
  it for a minute, Longboard says what it is waiting for and offers
  "Close, and start without the keyring next time". That next start
  leaves the keyring alone, once; sites will ask you to sign in again.
- **"Keyring off" now holds in the Flatpak.** With the keyring turned off
  in Settings, the Flatpak still asked the wallet. It no longer does.
- Tested in the built Flatpak with throw-away KDE and GNOME wallets. Not
  tested on Fedora Kinoite itself, with KDE Wallet 6.24 inside a Flatpak,
  or with a game controller on these screens.

New in 0.3.38:

- **A locked wallet is unlocked from the remote.** When KDE Wallet or
  GNOME Keyring is locked, Longboard used to leave the desktop to ask for
  its password in a window of its own, which a remote cannot type into.
  Now, as it starts, Longboard asks on a screen of its own, with the
  on-screen keyboard, and hands the password to the wallet. It is not
  kept or written down. This only concerns people who keep passwords in
  Longboard or have turned on "Lock cookies and passwords with the
  desktop's keyring".
- **No wallet yet? Longboard makes one.** On a desktop with no wallet,
  the same screen makes it. Left with no password, it never asks again.
- **A wallet Longboard cannot open is no longer hidden.** Other wallets,
  and KDE wallets of the GPG kind, still ask in their own window, which
  needs a keyboard. Longboard now waits for that answer before opening,
  so that window is not left underneath. Choosing Cancel there signs you
  out of sites.
- Tested with KDE Wallet 5, 6.13 and 6.24 and with GNOME Keyring, on
  throw-away wallets. Not tested with a game controller on that screen,
  or on Wayland.

New in 0.3.37:

- **Extensions are easier to use.** On a website, the menu now has a row
  for each extension you have added. Choosing it opens the extension's
  panel in a strip beside the page, and what the panel does, it does to
  that page. Back closes it. Before, a panel opened as a page of its own
  and its "this site" switches acted on nothing.
- **Extensions that block by rule lists now block.** uBlock Origin Lite
  and others like it used to start and block nothing. Longboard now acts
  on their rules that block a request or send it elsewhere. Rules that
  rewrite a request's headers are still not acted on.
- **More extensions start.** One that stopped as it started now runs, and
  extensions no longer open their welcome page in front of your page each
  time Longboard starts. `docs/EXTENSIONS.md` lists the twelve that were
  tried and what was seen; none was tried signed in.
- **Extensions' own menu entries and notices.** What an extension adds to
  the right-click menu for a page is under "From extensions" on the menu's
  "This page". A notice an extension puts up is shown on screen.
- **The highlight keeps out from under pop-ups and banners.** Something
  lying wholly under a pop-up can no longer be highlighted, and a pop-up's
  own buttons are reached like the rest of the page. A card under a bar
  at the edge of the screen is scrolled into the open, not skipped.
- **Disney+:** the arrows at the ends of each row no longer take the
  highlight; they are pressed for you when Left or Right runs out. This
  comes as a profile, and reaches 0.3.36 too.

New in 0.3.36:

- **Back works in pointer mode.** It used to put the pointer away; now
  it goes back, closes a pop-up or leaves a player as it does without the
  pointer. To put the pointer away, hold Back (or B) for about a second,
  or use "Pointer mode" in the menu, F2 or the right stick as before.
- **Up twice at the top opens the menu in pointer mode too.** With the
  pointer against the top edge of a page that is at its top, Up says
  "Press Up again for the menu", and Up again opens it, as it does with
  the highlight.
- **Netflix's "More Like This" titles can be highlighted.** On a title's
  preview, Down under "More Like This" went only to each title's "+"
  button. Each title there is now a stop of its own: Right goes from a
  title to its "+" and on to the next title, and Down reaches every row.

New in 0.3.35:

- **No more KDE Wallet window holding pages up.** Since 0.3.34 the
  desktop's keyring was asked for the key cookies are encrypted with, and
  where the wallet was locked, KDE showed a window of its own asking for
  its password, which the remote cannot reach; no page loaded until it was
  answered. Longboard now uses the desktop's keyring only when you turn it
  on (Settings, Privacy and site data) or keep passwords with Longboard.
  Cookies are still stored encrypted, with the engine's own key. If you
  answered the wallet window on 0.3.34, you may be signed out once of
  sites you signed into since then.
- **Sportsnet+'s rows, again.** 0.3.34's fix held on the test machine but
  not on Andrew's TV: the highlight went onto the half-hidden card at the
  edge and on past it, and the page slid sideways. Sportsnet+ hangs a
  row's Right arrow from the row's bottom edge, touching it or a fraction
  of a pixel under it depending on the screen, and Longboard only looked
  for arrows that overlap the row. An arrow inside the row itself is now
  the row's wherever the site draws it.
- **OK on a player in a page fills the screen.** On pages like TSN's live
  page, the player is one stop on the way down the page. That stop now
  has the ring round the picture, and OK fills the screen with it, using
  the player's own full-screen button when it has one. Back returns to
  the page. Play and pause there is the remote's play/pause key, or OK
  once the picture fills the screen.
- **Cards whose only link is their title are highlighted whole.** TSN's
  rows of games made only the title a link, so the highlight went round
  two lines of text. The whole card is now ringed, grows a little and is
  brought on screen.
- **The highlight stays in Prime Video's player while it is starting.**
  For a moment after Play, the player covers the screen before its video
  has begun, and Longboard did not yet treat it as a player, so Down
  could reach the title's page underneath. While a site's player (named
  in its profile) covers the screen, the highlight now stays in it.
- **A web app's window carries its own name and icon.** While an app's
  site is in front, Longboard's window is called by the app's name and
  shows its icon, so the TV's list of open windows says which app it is.
  On Home and any other site it is Longboard again.

New in 0.3.34:

- **Sportsnet+'s rows move again with the remote.** Right went on to
  cards past the edge of the screen and the row stayed put, so the
  highlight disappeared. Rows built like Sportsnet+'s (they hide what
  overflows, slide their cards along and have arrows of their own) are
  now moved by their own arrows, as Netflix's have been since 0.3.31.
- **The highlight goes into pop-ups that do not say they are pop-ups.**
  Sportsnet+'s "watch live" pop-up left the highlight on the page
  underneath it, and Back did not close it. A dialog over the middle of
  the screen, on a layer that covers the whole page, is now treated as a
  pop-up even when the site does not mark it as one. A pop-up with a
  Play, Watch live or Resume button now starts there.
- **A remote can no longer lose its Back button in Settings.** While
  Settings waited for a button, Back on many remotes (which send the
  browser's Back key) was taken as the button and given the job. Every
  Back key now cancels, Back and OK can never be given another job, the
  wait has a Cancel row and ends by itself after ten seconds, and "Put
  every setting back" also takes away buttons given jobs.
- **Back no longer presses a "Close account" button.** Since 0.3.33 Back
  presses a pop-up's close button when the site ignores Escape. It took
  any button whose name began with "Close" or "Dismiss"; now only one
  named just that ("Close", "Close dialog", "Close modal for …"), or a
  cross.
- **A new version is installed only when it can be shown to be built by
  this project.** Before the AppImage replaces itself it checks the new
  file's build record: signed through Sigstore for this repository's
  release workflow, at that version's tag. A file that fails is not used.
  That asks GitHub, and now and then Sigstore, one more question when a
  new version is about to be installed; Settings' text on background
  requests says so.
- **Extensions get only what they asked for.** An extension can read
  cookies only if it asked to, is told which pages are open only if it
  asked to see them, cannot send a tab to an address you could not open
  yourself, and none of this works from a script it puts into a website.
  Before, every extension could read every site's cookies whatever it
  said. Updates to extensions are now checked as a first install is (the
  extension's own signature, nothing unpacked outside its folder), and an
  update that would be able to do more is not taken: Settings says what it
  would add.
- **Smaller safety fixes.** An advertisement's frame can no longer put a
  page in place of the site you are on; frames are kept from sites on the
  harmful-site lists; wrong PINs are counted across starts; a site's icon
  is never drawn from an SVG; spell-checking is off, so no dictionaries
  are fetched; only a reviewed profile can change what Longboard tells a
  site it is.
- **Cookies are stored encrypted** on disk, with the system's keyring
  where there is one. Sign-ins carry over. Going back to an older version
  by hand afterwards would sign you out of every site.
- **Site icons have a switch** (Settings, Privacy), and Settings' text on
  what Longboard fetches by itself now names them.
- **Ctrl+Shift+F and Ctrl+Shift+B are the page's own** except while a
  video is watched, where they still skip (for Media Center remotes).

New in 0.3.33:

- **A remote's fast forward and rewind buttons** skip in a player however
  they arrive: as the media keys, as the track keys (many remotes have
  only those), as the browser's "forward" key, or as a Windows Media
  Center remote's Ctrl+Shift+F and Ctrl+Shift+B. They now work with the
  highlight on one of the player's controls too, where before they did
  nothing. A desktop that takes these buttons for itself and asks the
  program to seek (KDE Plasma 6.6 and later) was already answered; its
  "next" and "previous" now skip as well, on sites that do not handle or
  switch off those themselves.
- **Netflix's progress bar moves the film.** Left and right on the knob
  slid the knob and left the film where it was. They now skip ten seconds,
  as the site's own keys do.
- **A page about a title opens with the highlight on Play**, not on its
  close button, and **Back closes it** (the site ignores Escape there).
  The same for any pop-up that starts on its own close button or does not
  close when asked.
- **Back closes a menu a button has opened** ("More" on Netflix) and the
  highlight stays in such a menu while it is open. Before, Back went to
  the page before and the highlight wandered onto what lay beneath.
- **Up and down go to what is straight above or below.** Going into a row
  no longer jumps to its first card or to the card last used there; and a
  row scrolled half under a bar across the top can be gone up into at any
  of its cards, not only one.
- **The highlight lets go of what a page has hidden.** After Netflix's
  search was closed the ring stayed round the place where the field had
  been. It now goes back to what had it before.

New in 0.3.32 (released with 0.3.33):

- **A row that is sliding is left to finish.** On Netflix, pressing Right
  or Left again while a row was still sliding made the row jump to its end
  in place of sliding there. The highlight now waits until the row has
  stopped; a press made meanwhile does nothing.

New in 0.3.31:

- **Rows that only their own arrows move** (Netflix's, since its site
  changed late in November 2026). Right at the last card showing in such a
  row went on to cards that were out of sight: the highlight vanished and
  the page slid to the left. Now Right at the last card showing presses
  the row's own arrow and the highlight takes the first new card; Left at
  the first does the same the other way.

New in 0.3.30:

- **Choosing Longboard in the TV's app list shows Home.** When Longboard
  was still running with a site open, choosing it again brought that site
  back. Now it shows Home, as a fresh start does; the site is still
  loaded, and "Back to" in the menu returns to it. An entry made for one site
  or app still opens that site or app.

New in 0.3.29:

- **A warning before sites that may be harmful.** Longboard now asks
  before opening a site that is on a public list of sites that hand out
  harmful software, imitate others to take passwords, or trick people.
  "Go back" is under the highlight; "Open it anyway" opens it and does not
  ask again for that site until Longboard is closed. It goes by three
  lists, fetched whole twice a day from their publishers (about 16 MB in
  all); no address you open is sent anywhere. Settings, under Privacy,
  has the switch and names the lists. It is not Google's Safe Browsing:
  it knows only what the lists know, and the lists can be wrong.
- **Ad blocking no longer judges a new page's first requests by the page
  being left.** For a moment as a site arrived, a request or two could be
  decided by the previous site's switch: an advertisement refused on a
  site where blocking is off, or let through where it is on. It happened
  rarely, and mostly on a busy machine. Found by a test that failed about
  once in fifteen runs under load.
- **The tabs that were open are there next time.** Longboard starts as it
  always did (Home, or the last site, as you chose), and the tabs from
  last time are in the Tabs list behind it. Each one loads when you choose
  it, not before. Private tabs are never kept. Settings, under Privacy,
  has the switch ("Keep the open tabs for next time"); nothing is kept
  while "clear what sites stored when Longboard closes" is on.
- **The list of downloads remembers files saved earlier.** Their names
  are under "Saved earlier" in the menu's Downloads list. Not kept while
  history is switched off, nor for a file fetched in a private tab;
  clearing the history clears them.
- **The packaged program can no longer be used as a general script
  runner.** The engine's switches for that (`ELECTRON_RUN_AS_NODE`,
  `NODE_OPTIONS`, `--inspect`) are turned off in the package, and it runs
  only the code in its own archive. Nothing Longboard does used them.
  Longboard's own screens are no longer a `file:` page, and `file:` pages
  get no special treatment.
- **Back works properly in apps made for TVs** (YouTube's, for one).
  Back from a remote's Back key, a controller or the menu went back
  through the page's history, and such an app adds to that every time a
  video is left: after a few videos, Back opened them again one by one
  and the app's first screen could not be reached. Every Back is now
  given to the app as its own Back, so it goes from the video to the
  list to the app's first screen. Back there leaves the app, and
  Longboard shows Home; before, the window was left showing nothing.
- **Longboard's "on its way" screen no longer hangs after a refused
  redirect.** When a page sent its visitor on at once to an address
  Longboard refuses (a site outside the lock, or now a listed one), the
  screen that names the site being opened stayed in front for up to 12
  seconds. It now comes down as soon as the address is refused.
- Reader view puts a page's list items in a list, so a screen reader
  announces them as one.
- In Settings, a "press again to clear" row no longer stays armed after a
  visit to one of the pick-one lists.
- While the on-screen keyboard types into a field inside a frame, a key
  it does not send is no longer remembered as one it did.

New in 0.3.28:

- **An advertisement's frame at the top of a page no longer holds the
  highlight.** On a newspaper's front page, Up went round between the page
  and the frame and the menu could not be opened with Up twice. Now Up out
  of such a frame is Up at the top of the page, and a frame as big as the
  screen is scrolled past like anything else.
- **A profile can ask for the layout a site gives browsers on TVs**
  (`view.device: "tv-browser"`). Longboard then adds, after everything it
  always says about itself, that it is on a TV, and goes on moving the
  highlight itself. The first profile to use it is for a cloud-gaming
  site, where the ordinary layout's side bar kept the arrow keys and the
  games could not be reached; in the TV layout every row can. Checked by
  script, signed in, as far as a game's own panel. Playing a game has not
  been tried.
- "Clear site data" and "Clear cache" in Settings now cover a private
  tab that is open at the time.
- The library that unpacks extension files is updated to a version with
  no known vulnerabilities.
- A release now comes with `SHA256SUMS.txt` and a build attestation (see
  "Checking a file" below), and cannot be changed once published.
- Inside, the code was reorganised into smaller files and is now checked
  by a linter. Nothing is meant to behave differently for it; all the
  automatic tests pass.

New in 0.3.27:

- **A big player in the middle of a long page is a stop, not a trap.** On
  a page with tabs above the picture and a row of channels below it (a
  sports network's live page), the highlight was shut inside the player.
  Now Down goes from the tabs to the picture, through the player's
  controls and on to the channels; Left and Right choose a channel; OK on
  one takes you back to the picture; Up goes back the same way. At the
  picture nothing is highlighted and OK, Left and Right are the player's.
- A link a site hides until a keyboard's Tab reaches it ("skip to main
  content") is no longer the first thing landed on.

New in 0.3.26:

- **A site arriving in place of another is covered.** While an app or
  another site is opening, the whole window shows Longboard's own screen
  with the site's name, not the site being left.
- **An idle mouse pointer no longer opens things.** A pointer nobody is
  using still counted as resting on whatever lay under it, and a film
  service opened its whole list of categories for it. When the remote is
  used, and as a page arrives, the page is told the pointer has left.
- **A cookie notice's close button is where the highlight starts**, on a
  site whose profile names it (the music service's profile now does).
  Back closes it too.
- **Backing out of a search box closes it.** On a site whose search box
  spreads over the menu when opened, Back with nothing typed now also
  tells the site "Escape", which is what closes such a box. Before, it
  stayed open over the menu. Checked on a film service.

New in 0.3.25:

- **OK pauses and plays on players that ignore the remote until they have
  been clicked.** When the player's own key does nothing, Longboard clicks
  the picture once, which starts it listening. Seen on a sports network's
  live player; before, only players inside a frame were helped this way.

New in 0.3.24 (it takes in 0.3.23, which was never released):

- **YouTube's TV app gives Longboard its full interface: video previews
  and page animation.** To that app, and only to it, Longboard now says
  what a TV says (the engine TV apps run on, with Longboard as the
  device). Told the plain truth the site served its lowest tier. This is
  the owner's decision; everywhere else Longboard says what it is.
- **YouTube's TV app plays at full size and frame rate.** It was held at
  1280x720 and 30 pictures a second: the app asks a browser impossible
  questions to see whether its answers can be trusted, and the engine
  said yes to all of them. Longboard now says no to what it cannot play.
  Measured in a 1920x1080 window: 1920x1080 at 60 for the same video.
- **The menu cannot be left stranded.** A key that reaches the page while
  the menu (or Settings, or Home) is in front is passed on to it, and a
  game controller is read only by the screen in front.
- **No highlight is drawn over a picture shown full screen.**

New in 0.3.23 (never released on its own):

- **A video player embedded in a page can be watched with the remote.**
  Many video sites show their player inside a frame from another site.
  The highlight now lands on it (it was skipped when the site's own bar
  overlapped it); OK shows it full screen and hands it the remote: OK
  plays and pauses, Left and Right seek, Down brings up its controls,
  with the progress bar first and the buttons after, and Back returns to
  the page. Before, such a player could only be used with the pointer.
  Checked on one video site's embedded player and an invented one.
- A player whose page has no height of its own (everything in it pinned to
  the window) no longer has all its controls taken for hidden.

New in 0.3.22:

- **Disney+ plays.** It showed error 83. The engine Longboard is built on
  tells sites on Linux that it can play Dolby Digital sound, which it
  cannot; the site sent that sound and its player stopped. Longboard now
  gives sites the true answer, and the site sends ordinary sound instead.
  Checked signed in: a title played. Other sites that failed the same way
  should be helped too; none has been tried.
- The profile setting added in 0.3.21 (leaving Longboard's name out for a
  site) is taken out again: the name turned out not to be the cause.

New in 0.3.21 (withdrawn in 0.3.22):

- **A site's profile can ask Longboard to leave its own name out of what
  it says it is.** One streaming site is reported to refuse to play (its
  error 83) for any identity but the engine's own; a profile for it now
  exists. Whether that makes it play has not been tried yet.

New in 0.3.20:

- **The on-screen keyboard has two arrow keys that move the cursor in the
  field,** so a letter in the middle can be put right, and the cursor
  brought back when a site moves it.
- **Up while watching brings the controls up with the highlight on the play
  button,** not on the close button. A layer some players lay over the
  whole picture is no longer highlighted as if it were a control. Checked
  on a public video site; not yet tried on a subscription service's player.

New in 0.3.19:

- **A video's progress bar can be highlighted and moved.** A bar drawn only
  a few pixels high was passed over as too small to aim at, so Down went to
  a button instead. Now Down while watching lands on the bar, Left and
  Right move it, and Down again goes on to the buttons. Checked on a public
  video site; not yet tried on a subscription service's player.

New in 0.3.18:

- **Sites added as apps now reach the TV's app list when Longboard is
  installed as a Flatpak.** They were written where no desktop looks. Apps
  you added before appear after this version has been started once.

New in 0.3.17:

- **Up twice opens the menu inside a site's own TV app too.** There the
  arrows belong to the app, so the menu could not be reached without a
  Menu key.

New in 0.3.16:

- **Another program can ask Longboard to show Steam's sign-in page and,
  with your yes, hand back the list of games you own.** The Bilby app
  store uses this on a TV. You sign in on Steam's own page; Longboard asks
  before anything is shared, starts on "Do not share", and passes on only
  the account number and the list. Not yet tried signed in to Steam.
- **Longboard tells sites its name.** Its identity now ends with
  `Longboard/<version>`, after the engine and system it always named.
  With the name left out, a large sign-in service refused it as "may not
  be secure"; with it, the same page goes on to ask for the account.
  Whether the rest of that sign-in works has not been tried yet.

New in 0.3.15:

- **With a profile for a site's TV interface, the site always opens in
  that interface**, whatever address was asked for; a link to one video
  opens that video there.
- **"Use this site's profile"** in the site menu switches a site's
  profile off (and on again), for the site as any browser gets it.

New in 0.3.14:

- **A site's front page can open straight at its interface for TVs.** With
  the video site's profile, going to its plain address now lands on its
  TV app; a link to one video or one search still opens as before.

New in 0.3.13:

- **Sites with an interface made for TVs can be given it.** A profile can
  say a site has one; Longboard then tells that site it is running as a
  TV, which it is, and leaves the remote to the site's own app. It still
  never claims to be another browser or another maker's device. The first
  such profile is for a video site's TV app, at its `/tv` address.

New in 0.3.12, from a run over 49 sites with the owner's sign-ins:

- **A pop-up card that closes when the highlight steps into it** (the card
  about a picture's owner on a photo site) no longer swallows the
  highlight: it goes back to the picture and passes the card over.
- **When a page redraws what was highlighted**, the next press carries on
  from there, not from the top.
- **An app of panes is no longer pushed up off the screen** as the
  highlight moves.
- **A profile for a music player's web app** is in the catalogue: the app
  now fits on the screen whole.

New in 0.3.11:

- **The highlight goes inside embedded frames.** A sign-in prompt that is
  a page within the page can be walked with the arrows: no pointer
  needed. The pointer still takes over for frames with nothing to
  select, such as maps.
- **A strip under the part of a page that scrolls** (a "which country"
  question) is offered on the way down, once.

New in 0.3.10:

- **Sign-in prompts the browser draws in front of everything** no longer
  hide the pointer, the highlight and the on-screen keyboard, and the
  keyboard stays up while you type in them.
- **The X on a cookie notice** can be reached with Left and Right from
  the notice's other buttons.

New in 0.3.9, from the owner signing in to 45 sites by hand:

- **Cookie notices pinned to the top or bottom of the screen** can be
  reached with the arrows. Before, some could not be answered at all.
- **Sign-in prompts that are a page within the page:** the arrows now
  switch to the pointer there by themselves, and choosing a text field
  with the pointer brings up the on-screen keyboard. Before, nothing
  could be typed into such a prompt with a remote.

New in 0.3.8, from a second pass over 68 well-known sites:

- **Shelves in a part of the page that scrolls by itself** can be walked
  to the end. Before, a notice underneath could take the highlight and
  the rest was out of reach.
- **The highlight no longer goes to buttons a site has folded away** (a
  music player's bar before anything plays).
- **The page behind a cookie notice that fills the screen** stays where
  it is while the notice is open.

New in 0.3.7:

- A search field whose list of suggestions does nothing with the arrow
  keys no longer holds the highlight.

New in 0.3.6:

- **A question laid over the whole page** (an age check, a consent wall)
  keeps the highlight in it until it is answered, also on sites that do
  not mark it as a dialog. Before, the highlight could wander off among
  the links hidden behind it.

New in 0.3.5, from trying 63 well-known sites:

- **A shop's whole page could not be reached** once the highlight touched
  its menu button. Fixed.
- **Sites where no button did anything** (an advertisement had taken the
  keyboard). Fixed.
- **Down going round in a loop** at the foot of a page with a tall banner,
  and jumping back up a side column on a music site. Fixed.
- **Up twice for the menu** now works on more sites with a "skip" link
  hidden at the top.
- **A small notice in a corner no longer shuts the highlight in.**

New in 0.3.4:

- **Suggested searches can be chosen.** With suggestions showing under a
  search field, Down steps through them and OK takes the one highlighted.
  Put the on-screen keyboard away with Back first.
- **Up twice for the menu works on sites with a bar across the top.** On
  some sites the highlight went round in the bar and never reached the top.
- **"Add this site as an app" is on the menu's first page.**

New in 0.3.3:

- **The menu without a menu key.** On a website, press Up at the top of
  the page, then Up again; Longboard says so on screen until you have
  done it once. On Home there is a Menu button at the top
  right. A remote with no menu key could not open the menu before, and so
  could not reach Settings, the pointer or "Add as an app".
- **The line of key names at the foot of Home is gone.** It named keys a
  remote does not have.
- A remote's Home button goes Home.

New in 0.3.2:

- **Links that run over two lines can be selected.** In an article, a link
  that started on one line and ended on the next could not be reached.
  Found by a new test that compares what the Tab key can reach with what
  the remote can, on ten public sites.

New in 0.3.1, from the first evening at a TV:

- **Search results can be selected.** On a page of results the title of
  each result could not be reached; the highlight went to a small menu
  button beside it. Each press of Down now lands on the next result.
- **The box goes round the whole of what is selected**, where it used to cut
  through a result's words, and it no longer runs off the edge of the screen.
- **Text links no longer grow when selected.** Only pictures do, on sites
  with no profile.

These are changes to how every site with no profile is driven, checked on
one search engine's results and on invented pages.

New in 0.3.0:

- **64-bit ARM.** Packages for ARM boxes (a Raspberry Pi 4 or 5 with a 64-bit
  system, Rockchip boxes and the like), built and tested on ARM machines but
  not yet tried on a TV box. Video is probably decoded by the processor, not
  the graphics chip.
- **Passwords.** After you sign in, the menu offers to keep the password; on
  a sign-in page the menu's first row fills it in. Needs a keyring on the
  system (GNOME Keyring, KWallet); without one nothing is kept.
- **Type from a phone.** The menu shows a code; scan it and the phone becomes
  a keyboard and a remote. Its keyboard can take dictation.
- **Speak.** The menu's "Speak" listens and types or searches for what you
  said, worked out on the machine itself. The first use fetches a 51 MB
  model. English only; needs a microphone the system can see.
- **Search suggestions**, off unless you turn them on under Settings, Search
  and starting.
- **Extensions:** ones written for "browser" now start; what comes from the
  store is checked against its maker's signature. Blockers that work by rule
  lists (uBlock Origin Lite) start and block nothing: the engine does not
  act on such rules. Longboard's own ad blocking is unaffected.

**Which file:** `Crumpet-Browser-x86_64.AppImage` for Intel and AMD boxes,
`Crumpet-Browser-arm64.AppImage` for ARM ones. Then `chmod +x` it and run it. It
needs Linux with a desktop session; it does not run on Android TV or on
32-bit systems. If it says FUSE is missing, run it with
`--appimage-extract-and-run`. Menu key, Ctrl+O or a controller's Start opens
the menu; Ctrl+Q quits.

- **AppImage:** make it executable and run it. It looks for new releases
  once a day and installs them; Settings, under "New versions", can turn
  that off.
- **tar.gz, Flatpak:** these are told when a new version is out, and do not
  replace themselves.

**Checking a file:** `SHA256SUMS.txt` lists each file's SHA-256 sum. From
0.3.28 each release also carries a build attestation: a signed statement,
kept by GitHub, that the files were built by this repository's release
workflow. With GitHub's command-line tool:
`gh attestation verify Crumpet-Browser-x86_64.AppImage -R OnCrumpet/Crumpet-Browser`.

What exists and what has been checked is in `docs/STATUS.md`; what is
missing is in the README.

Crumpet Browser is an independent project. It is not affiliated with any website or
streaming service it can display. It does not provide, unlock or bypass access
to any content and does not remove or work around DRM.
