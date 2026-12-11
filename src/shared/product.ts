// What this program is called. Everything a person sees, the name the
// desktop knows it by, the name a website is told (`agent`, put at the end
// of the user agent) and the engine's own token that is taken out of it
// (`packageName`) come from here, so an app built from this source (one site, its own name) changes
// this one file and nothing else. Hard rule 6 applies to whatever is put
// here: no trademarks in a name or an app ID.
export const PRODUCT = {
  /** The name shown on Home, in the menu, in notices and in the window title. */
  name: 'Crumpet Browser',
  /** The desktop's name for the program; entries for web apps are named after it, so two programs never write the same file. */
  appId: 'io.github.oncrumpet.browser',
  /** package.json's "name": the engine adds "<this>/<version>" to the user agent, and it is taken out again. */
  packageName: 'crumpet-browser',
  /** The name as one word, for where a name cannot hold a space: the end of the user agent. */
  agent: 'CrumpetBrowser',
} as const;
