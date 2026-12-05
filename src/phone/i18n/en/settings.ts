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
  'listen.feelAgain': 'RED and a fan stop buzz again every 30 s until you tap Seen. A phone without a vibration motor skips the buzz; the alert still shows and a screen reader reads it out.',
  'listen.screenOn': 'The screen stays on while listening.',
  'listen.screenOnIphone': 'The screen stays on while listening. Not yet tested on an iPhone.',
  'listen.fanLog': 'Fan test log (for testers)',
  'listen.fanBody': "For testing the fan alert: saves this session's fan readings (time, level, state) as a CSV file. Nothing is uploaded.",
  'listen.fanSave': 'Save fan log',

  // A phone that cannot buzz (every iPhone browser): no Vibrate row; Alert sound instead, off unless turned on (3iB.1).
  'listen.noBuzz': 'This phone cannot buzz for STRATUM in the browser.',
  'listen.alertSound': 'Alert sound',
  'listen.alertSoundBody': 'Plays a short tone in place of each buzz. Off unless you turn it on, and never while Pass on is Receive only.',
  'listen.alertSoundIphone': 'On an iPhone or iPad the tone is meant to play through Silent mode from iOS 17. Not yet tested on an iPhone.',
  'listen.feelIphone': 'On an iPhone or iPad the screen flashes, the banner shows and a screen reader reads the alert out; with Alert sound on, a tone plays in place of the buzz. Not yet tested on an iPhone.',
  'listen.feelNoBuzz': 'On this phone the screen flashes, the banner shows and a screen reader reads the alert out; with Alert sound on, a tone plays in place of the buzz.',
  'listen.toneAmber': 'AMBER: one long tone.',
  'listen.toneRed': 'RED: three short, then three long.',
  'listen.toneFan': 'Fan stopped: long, short, long.',
  'listen.toneNeed': 'A family need: two quick tones.',
  'listen.toneCount': 'A breath count has ended: two short tones.',
  'listen.toneNone': 'No tone for a public alert (anyone can send one), a recovery, a message passed on or your own message.',
  'listen.toneAgain': 'RED and a fan stop flash again every 30 s until you tap Seen, and sound again with Alert sound on.',
  holdsAlertSound: 'The Alert sound setting (phones that cannot buzz)',

  // The readings log for device runs (3iB.4): in memory only, never kept on the phone.
  'listen.readingsLog': 'Readings log (for testers)',
  'listen.readingsBody': "For device tests: saves the last 10 minutes, second by second (the hum state, signal to noise, frequency, and the sound blocks the microphone sent and how many were silent) as a CSV file, with the microphone's settings on the first line. Held in memory only, gone when the page closes. Nothing is uploaded.",
  'listen.readings': 'Save readings',

  // The power line monitor (shelter mode): no hum warning to feel, and research mode, the power line log (4C.1).
  'listen.feelAgainMains': 'A fan stop buzzes again every 30 s until you tap Seen. A phone without a vibration motor skips the buzz; the alert still shows and a screen reader reads it out.',
  'listen.toneAgainMains': 'A fan stop flashes again every 30 s until you tap Seen, and sounds again with Alert sound on.',
  'listen.research': 'Research mode (power line log)',
  'listen.researchBody': 'For a test beside a reference meter: keeps each second of what the power line monitor hears (frequency, signal, whether the phone is charging, your marks) on this phone for up to 30 days, and saves it as a CSV file. Off unless you turn it on; turning it off deletes the log. Nothing is uploaded.',
  holdsResearch: 'Power line research log, if you turn research mode on: what the power line monitor heard each second, whether the phone was charging, and your marks (latest 6 hours)',
} satisfies Record<string, string>;
