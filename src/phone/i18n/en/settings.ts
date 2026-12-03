// English strings for the Settings sheet's Listen section (#set-listen): name -> text, where {name} marks a value t()
// fills in (src/phone/i18n.ts).
export default {
  'listen.title': 'Listen and alerts',
  'listen.vibrate': 'Vibrate on alerts',
  'listen.feel': 'What will I feel?',
  'listen.feelAmber': 'AMBER: one long buzz.',
  'listen.feelRed': 'RED: three short, then three long.',
  'listen.feelFan': 'Fan stopped: long, short, long.',
  'listen.feelNeed': 'A family need: two short taps.',
  'listen.feelSent': 'Your own message has finished playing: one short buzz.',
  'listen.feelCount': 'A breath count has ended: two short buzzes.',
  'listen.feelNone': 'No buzz for a public alert (anyone can send one), a recovery, or a message passed on.',
  'listen.feelAgain': 'RED and a fan stop buzz again every 30 s until you tap Seen. Phones without a vibration motor (and iPhones) skip the buzz; the alert still shows and a screen reader reads it out. The screen stays on while listening.',
  'listen.fanLog': 'Fan test log (for testers)',
  'listen.fanBody': "For testing the fan alert: saves this session's fan readings (time, level, state) as a CSV file. Nothing is uploaded.",
  'listen.fanSave': 'Save fan log',
  // Reserved for wave 3i, shown by the lane item named: Listen and alerts on a phone that cannot buzz (3iB.1, 3iB.4).
  'listen.noBuzz': 'This phone cannot buzz for STRATUM in the browser.',
  'listen.alertSound': 'Alert sound',
  'listen.alertSoundBody': 'Plays a short tone in place of each buzz. Off unless you turn it on.',
  'listen.feelIphone': 'On an iPhone the screen flashes, the banner shows and a screen reader reads the alert out; with Alert sound on, a tone plays in place of the buzz. Not yet tested on an iPhone.',
  'listen.screenOn': 'The screen stays on while listening.',
  'listen.readings': 'Save readings',
} satisfies Record<string, string>;
