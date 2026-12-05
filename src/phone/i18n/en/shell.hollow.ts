// English strings for the app bar, the first-run card and About that only the Hollow shows (the field build leaves
// this file out: src/phone/i18n/hollow.ts): name -> text, where {name} marks a value t() fills in (src/phone/i18n.ts).
export default {
  // The first-run card: what this is and how to try it with judge mode ({judge}, {story}: links with the words below).
  'firstRun.intro': 'STRATUM hears the grid and tells your family you are OK. Sound only: no network needed. The Hollow is a fictional test city.',
  'firstRun.hear': 'To hear the grid, play {judge} nearby with Sound on, then tap Start listening.',
  'firstRun.judge': 'judge mode',
  'firstRun.laptop': 'On a laptop? This page is for a phone held near the hum. Watch {story} here instead.',
  'firstRun.story': 'the 90-second story',
  // About: the three labels ({live}, {replay}, {sim}: the chips) and the home page link.
  legend: '{live} measured on this phone, {replay} real recordings played back, {sim} from the model of the Hollow.',
  home: 'STRATUM home: the story, District 7 and the evidence',
  // The first open on the web app (D-02): the language, then a real place or the Hollow; and the switch in Settings.
  'welcome.title': 'Welcome to STRATUM',
  'welcome.intro': 'Tell your family you are OK, by sound, with no network.',
  'welcome.real': 'Set up for a real place',
  'welcome.realHelp': 'Shelter mode: plain words, your own places, and a few steps to get this phone ready.',
  'welcome.demo': 'Try the Hollow demo',
  'welcome.demoHelp': 'The Hollow is a fictional test city: hear its grid with judge mode and try every screen.',
  'set.hollow': 'The Hollow demo.',
  'set.switchHelp': 'Switching reloads the page. Your family, PIN and other settings stay.',
} satisfies Record<string, string>;
