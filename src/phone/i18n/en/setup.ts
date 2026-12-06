// English strings for "Before the next cut", the setup flow (4A.3; src/phone/screens/setup.ts), and its Settings slot: name ->
// text, where {name} marks a value t() fills in (src/phone/i18n.ts). Neutral: the field build shows every line.
export default {
  title: 'Before the next cut',
  intro: 'A few steps to get this phone ready. Skip any of them; setup can run again from Settings.',
  stepOf: 'Step {n} of {total}',
  back: 'Back',
  next: 'Next',
  skipAll: 'Skip setup',
  finish: 'Finish',

  'lang.title': 'Language',
  'lang.why': 'Choose the language for this phone. You can change it later in Settings.',

  // Join the site (D-25 (a)): the code as the staff board shows it, the place names and the harm contact, typed.
  'site.title': 'Join your site',
  'site.why': 'If staff at this site gave you a site code, join it here: you can then send a need to shelter staff as well as to your family.',
  'site.none': 'No site code? Go on to the next step: this phone works as before, with your family and people nearby.',
  'site.code': 'Site code',
  'site.codeHelp': 'Six words or six numbers, then the number of places, as the staff board shows them.',
  'site.names': 'Place names (optional)',
  'site.namesHelp': 'One per line, in the order the staff board lists them.',
  'site.harm': 'Who to tell about harm at this site (optional)',
  'site.join': 'Join the site',
  'site.forge': 'Anyone with the site code can read messages sent to shelter staff, and can send false ones.',
  'site.joined': 'This phone holds the site code: {n} places.',
  'site.joined1': 'This phone holds the site code: 1 place.',
  'site.leave': 'Leave the site',
  'site.left': 'This phone no longer holds the site code.',
  siteCount: 'type six words or six numbers, then the number of places.',
  siteWord: '"{word}" is not one of the code words. Check its spelling.',
  siteNumber: '{number} is not a code number: each is from 1 to 2048.',
  sitePlaces: 'the last number is the number of places: from 0 to 24.',
  siteError: 'Not joined: {why}',

  'family.title': 'Your family',
  'family.why': 'Family phones share the same family words. One phone makes them, then every other phone in the family types the same words.',
  'family.make': 'Make new family words',
  'family.words': 'Family words',
  'family.join': 'Join with these words',
  'family.in': 'This phone is in a family.',
  'family.made': 'Type the same words, or the numbers, on every other phone in your family now.',
  'family.error': 'Not joined: {why}',

  'meet.title': 'Where to meet',
  'meet.why': 'Agree on a place to meet if phones and power fail. It stays on this phone and is never sent.',
  'meet.label': 'Meeting place',
  'meet.save': 'Save the meeting place',
  'meet.saved': 'Saved on this phone: {place}',

  'safety.title': 'Before you rely on it',
  'safety.harm': 'To report harm at this site: {who}',
  'safety.pass': 'Pass on messages for others',

  'alerts.title': 'Alerts',
  'alerts.spoken': 'Let a spoken alert start by itself at the first RED',
  'alerts.spokenHelp': 'Off: an alert shows on screen and speaks only when you tap it. On: it can speak with no tap, and people nearby can hear it.',
  'alerts.receiveOnly': 'This phone is receive only, so it never plays a sound by itself.',

  'pin.title': 'A PIN (optional)',
  'pin.why': 'A PIN locks STRATUM on this phone when it closes or sits unused. Forget it and only Remove everything opens STRATUM again.',
  'pin.set': 'This phone has a PIN.',

  'test.title': 'Test with a second phone',
  'test.why': 'Put a second family phone nearby, open STRATUM on it and start listening. Then start listening here and send a test OK. When the other phone replies, this phone shows "Heard by 1".',
  'test.listen': 'Start listening',
  'test.listening': 'Listening.',
  'test.send': 'Send a test OK',
  'test.noFamily': 'Join a family first: the test goes to your family.',

  'end.title': 'Ready',
  'end.text': 'Setup is done. Settings has every choice you made here, and can run setup again.',
  'end.time': 'Keep how long setup took on this phone, for a field test',
  'end.timeHelp': 'Kept on this phone only and never sent. Remove everything deletes it.',
  'end.timeKept': 'Setup took {min} min.',

  // The Settings slot (#set-setup).
  'set.title': 'Setup',
  'set.shelter': 'Shelter mode.',
  'set.again': 'Run setup again',
  'set.siteNone': 'No site code on this phone.',
  'set.neutral': 'Neutral name and icon',
  'set.neutralHelp': 'Shows "Tones" and a plain icon instead of STRATUM, for a phone that may be searched. It applies when you add STRATUM to the Home Screen: if it is there already, remove it and add it again.',
  neutralName: 'Tones',

  // The retention registry: what each store of setup and places holds (Settings, About).
  holdsSiteKeys: "The site's keys, made from the site code (never the code itself)",
  holdsSite: "The site's number of places, their names and who to tell about harm there",
  holdsPlaces: "Your family's own places and their numbers",
  holdsMeet: 'Your meeting place',
  holdsSetup: 'How far setup got',
  holdsSetupTime: 'How long setup took, only if you chose to keep it',
  holdsNeutral: 'Whether the neutral name and icon are on',
} satisfies Record<string, string>;
