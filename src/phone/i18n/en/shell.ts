// English strings for the app bar, the tabs, the first-run card and the Update prompt: name -> text, where {name} marks a value t() fills in (src/phone/i18n.ts).
export default {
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
} satisfies Record<string, string>;
