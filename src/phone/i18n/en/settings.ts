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
} satisfies Record<string, string>;
