// English strings for the page around the screens (the app bar, the tabs, the Settings sheet, the first-run card and
// the Update prompt): name -> text, where {name} marks a value t() fills in (src/phone/i18n.ts).
export default {
  // The page (src/phone/index.html, data-t and data-t-label, filled by phone.ts): its title, the app bar, the Update
  // bar, the alert banner's name and Seen, the tab bar and the Settings sheet.
  title: 'STRATUM phone',
  offline: 'Ready offline',
  settings: 'Settings',
  close: 'Close settings',
  updateReady: 'New version ready: it runs after you tap Update.',
  update: 'Update',
  updateSay: 'New version ready. Tap Update to switch.',
  alert: 'Alert',
  seen: 'Seen',
  screens: 'Screens',
  'tab.listen': 'Listen',
  'tab.report': 'Report',
  'tab.family': 'Family',
  'tab.ledger': 'Odds',
  'tab.care': 'Care',
  'display.title': 'Display',
  'display.night': 'Night colours',
  'display.nightWhy': 'A black screen with dimmer text, for a dark room. The tier words and colours stay the same.',
  'display.font': 'Readable font',
  'display.fontWhy': 'Atkinson Hyperlegible, a typeface made for low vision. Latin letters only.',
  'notice.title': 'When listening stops',
  'notice.buzz': 'A phone browser stops the microphone when the screen turns off or another app is in front. STRATUM can then put a notice on this phone, with its own buzz, so you know it is not listening. Tap the notice to come back. Your browser asks for permission first.',
  'notice.turnOn': 'Turn on the notice',
  'notice.turnOff': 'Turn off the notice',
  'notice.on': 'On: a notice appears when this phone stops listening.',
  'notice.off': 'Off.',
  'notice.blocked': 'Notices are blocked for this site. Allow them in the browser settings, then tap again.',
  'notice.cannot': 'This browser cannot show notices.',
  history: 'Alerts so far',
  'about.title': 'About STRATUM',
  'about.version': 'Version {version}, build {build}.',
  'about.unsaved': 'not saved on this phone yet',
  'about.ready': 'Every file is saved: it works with no network.',
  'about.notReady': 'Not every file is saved yet: keep this page open online once.',
  // Resource Timing: what this page loaded.
  'about.egress': "{n} requests left this site since this page opened · {label}. Counted by this page (Resource Timing): it cannot see the browser's own requests or those of extensions.",
  'about.egress1': "1 request left this site since this page opened · {label}. Counted by this page (Resource Timing): it cannot see the browser's own requests or those of extensions.",
  'about.updates': 'Updates:',
  'about.updateWhen': 'STRATUM keeps running the copy saved on this phone until you tap Update, or until every STRATUM tab has closed.',
  'about.trust': 'The first visit and an update still trust whoever serves this site; signed releases and an installable app (planned) cover more.',
  // The first-run card on Listen (its Hollow lines are in shell.hollow.ts).
  'firstRun.title': 'New here?',
  'firstRun.message': 'To message, two phones type the same six family words on the Family tab.',
  'firstRun.alone': 'Alone? Try the Care tab.',
  'firstRun.ok': 'Got it',

  // The Add to Home Screen guidance on an iPhone or iPad in a Safari tab: in the first-run card and a Settings row (3iC.1).
  'install.title': 'Add STRATUM to your Home Screen',
  'install.how': 'Tap Share, then Add to Home Screen, then open STRATUM from its icon.',
  'install.why7days': 'Safari deletes what STRATUM keeps after 7 days of Safari use without a tap in STRATUM.',
  'install.whyNotice': 'Only the Home Screen app can show a notice when listening stops.',
  'install.whyCopy': 'The Home Screen app keeps its own copy: if your family is not there, join it in the app.',
  'install.whyMic': 'The iPhone may ask for the microphone each time STRATUM opens.',
  'install.floor': 'iPhone: iOS 16.4 or later.',
  'install.untested': 'Not yet tested on an iPhone.',
  'install.open': 'How to add STRATUM to the Home Screen',
  // The app-bar chip in a Safari tab on an iPhone (3iC.1).
  offlineWeekly: 'Ready offline while you open STRATUM and tap in it at least once a week',
  // Settings, When listening stops, where the phone cannot buzz: what stops, by where STRATUM runs (3iC.5).
  'notice.noBuzz': 'A phone browser stops the microphone when the screen turns off or another app is in front. STRATUM can then put a notice on this phone so you know it is not listening. Tap the notice to come back. Your browser asks for permission first.',
  'notice.app': 'In the Home Screen app, listening stops when you lock the screen or leave STRATUM. STRATUM can then put a notice on this phone, with no buzz, so you know it is not listening. Your browser asks for permission first. Not yet tested on an iPhone.',
  'notice.tab': 'In a Safari tab, listening may go on with the screen locked; not yet tested on an iPhone. A notice when listening stops needs the Home Screen app.',
  noticeIphoneTab: 'On iPhone the notice needs Add to Home Screen first. Not yet tested on an iPhone.',

  // Shelter mode's plain words for the three labels (D-03): app.labelText says a number's source with these where the
  // Hollow shows the LIVE, REPLAY and SIMULATED chips; About explains them.
  'label.LIVE': 'measured on this phone',
  'label.REPLAY': 'a recording played back',
  'label.SIMULATED': 'simulated, not heard',
  legendPlain: 'Every number says where it comes from: measured on this phone, a recording played back, or simulated (not heard).',
  // The retention registry (Settings, About).
  holdsProfile: 'Which mode this phone runs in',
  // Scanning a QR code with the camera (qr.ts), from Report, Family and setup.
  'scan.title': 'Scan a code',
  'scan.cancel': 'Cancel',
} satisfies Record<string, string>;
