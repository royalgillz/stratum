// English strings for the app bar, the tabs, the first-run card and the Update prompt: name -> text, where {name} marks a value t() fills in (src/phone/i18n.ts).
export default {
  // Reserved for wave 3i, shown by the lane item named: the Add to Home Screen card on an iPhone in a Safari tab (3iC.1).
  'install.title': 'Add STRATUM to your Home Screen',
  'install.how': 'Tap Share, then Add to Home Screen, then open STRATUM from its icon.',
  'install.why7days': 'Safari deletes what STRATUM keeps after 7 days without a visit.',
  'install.whyNotice': 'Only the Home Screen app can show a notice when listening stops.',
  'install.whyCopy': 'The Home Screen app keeps its own copy: if your family is not there, join it in the app.',
  'install.whyMic': 'The iPhone may ask for the microphone each time STRATUM opens.',
  'install.floor': 'iPhone: iOS 16.4 or later.',
  'install.untested': 'Not yet tested on an iPhone.',
  // The app-bar chip in a Safari tab on an iPhone (3iC.1).
  offlineWeekly: 'Ready offline while you visit at least once a week',
  // Settings, When listening stops, in a Safari tab on an iPhone (3iC.5).
  noticeIphoneTab: 'On iPhone this notice works after Add to Home Screen.',
} satisfies Record<string, string>;
