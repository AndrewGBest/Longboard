// The About and help panel's words. The notice is the wording
// LEGAL-GUARDRAILS.md requires in every release; keep the two in step.
import { PRODUCT } from './product';

/** The non-affiliation notice. */
export const NOTICE =
  `${PRODUCT.name} is an independent project. It is not affiliated with any website or streaming service it can display. ` +
  'It does not provide, unlock or bypass access to any content and does not remove or work around DRM.';

/** What Crumpet Browser fetches by itself, said where the person can read it (Hard rule 12). */
export const BACKGROUND =
  `${PRODUCT.name} sends no usage data. Once a day it downloads the list of reviewed profiles and verified sites from the ` +
  'Crumpet-Browser-Profiles repository on GitHub; the whole list is fetched, so nothing is revealed about the sites you visit. ' +
  'Settings, under Profiles and apps, can stop it. ' +
  'For ad blocking it downloads a public filter list, EasyList, from its authors at easylist.to every four days, also whole (or, if config.json names filter lists of your own, those from their addresses instead). ' +
  'Settings, under Ad blocking, "Off for every site", stops that download. ' +
  "For the tiles on Home it fetches each site's icon from the site itself when you open it, and again after a week; Settings, under Privacy, can stop that. " +
  'To warn before sites that may be harmful it downloads three public lists of such sites twice a day, each whole and from its own publisher (malware-filter.gitlab.io, ublockorigin.github.io, phishing.army); no address you open is sent anywhere. Settings, under Privacy, can stop that. ' +
  'If you turn on search suggestions (Settings, under Search and starting; off as shipped), the words you type in the address field are sent to your search site as you type them. ' +
  'The first time you use "Speak" it asks to fetch a speech model from its makers at download.moonshine.ai, once; what you say is then worked out on this machine and never sent anywhere. ' +
  `Once a day it asks GitHub whether there is a newer release of ${PRODUCT.name}; Settings, under New versions, can stop that. ` +
  "Before installing one it asks GitHub for the new version's build record, and Sigstore (tuf-repo-cdn.sigstore.dev) for its public list of signing keys when the copy kept here is out of date, to check that this project's own release workflow built the file; nothing about you is sent with either. " +
  'If you have added extensions, it asks the Chrome Web Store once a day for newer versions of them; Settings, under Extensions, can stop that. ' +
  'The browser engine itself downloads the component that plays protected video (Widevine) from Google and keeps it up to date; that one cannot be turned off here.';

/** Said on the first website of a run, until the menu has been opened on a website once. */
export const MENU_TIP = 'For the menu, press Up twice at the top of the page';

/** The keys and what they do, as the help panel lists them: remote, keyboard and controller in one line each. */
export const HELP: readonly (readonly [string, string])[] = [
  ['Arrows or D-pad', 'Move'],
  ['OK, Enter or A', 'Select; play or pause on a full-screen video'],
  ['Back, Backspace, Escape or B', 'Back'],
  ['Menu key (the one with three lines), Ctrl+O or Start', 'Open or close the menu'],
  [
    'Up, twice, at the top of a website (in pointer mode, at the top edge); Menu on Home',
    'Open the menu with a remote that has no key for it',
  ],
  ['Home key', 'Home'],
  ['"Pointer mode" in the menu, F2, or pressing the right stick', 'Pointer mode on or off'],
  ['Back or B, held, in pointer mode', 'Leave pointer mode'],
  ['Space or X', 'Play or pause'],
  ['Left, Right, LB or RB on a video', 'Skip back or forward'],
  ['/ or Y', "Go to the page's search field"],
  ['Ctrl+Shift+D', 'Save a page outline (structure only)'],
  ['Ctrl+Q', 'Quit'],
];

export { SHORTCUT_HELP } from './shortcuts';

export function aboutTitle(version: string | undefined): string {
  return version ? `${PRODUCT.name} ${version}` : PRODUCT.name;
}
