// English strings for the Listen screen that only the Hollow shows (the field build leaves this file out:
// src/phone/i18n/hollow.ts): name -> text, where {name} marks a value t() fills in (src/phone/i18n.ts).
export default {
  intro: "Listens for the Hollow's 400 Hz grid hum. <span class=\"try-it\">To try it, play judge mode (from the home page) with Sound on, on a laptop or a second phone, and hold this phone about 30 cm from its speaker.</span> Uses the microphone on this phone only. Nothing is recorded or uploaded.",
  'do.NO_HUM': 'Hold the phone near the hum: here, judge mode playing with Sound on.',
  'replay.hollow': 'The grid here runs at 400 Hz, not 50 Hz, so take these figures as a guide · REPLAY',
} satisfies Record<string, string>;
