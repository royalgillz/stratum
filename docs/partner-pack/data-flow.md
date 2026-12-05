# Data-flow statement

What STRATUM does with information when a partner (an organisation running a shelter or a site) uses it: who is
responsible for what, what each part takes in, keeps and gives out. It describes the field build in this repository.
It is a template for your own records: your data-protection officer decides what applies to you, and nothing here is
legal advice.

## Who is responsible for what

| Who | Responsible for |
| --- | --- |
| The STRATUM project (open source, MIT licence; no company, account or server) | The app's design, its defaults, its code and security fixes, and these documents. Security problems in the app: [GitHub private reporting](https://github.com/royalgillz/stratum/security/advisories/new) |
| The partner: **[name of your organisation]** | The decision to offer STRATUM at a site; the staff board laptop; the site code (who is given it, when it is replaced); the place names staff type; every CSV file staff save; the server, if you host the release zip; training; the notice to residents; answering harm reports and incidents |
| Each person or family | Their own phone: whether to install the app, their six family words, what they send, and removing the app |

## The parts

### A resident's phone (the phone app in shelter mode)

- **Takes in:** sound from the microphone while the person has listening on. Each block of sound is checked and then
  dropped (see "What happens to each block of sound" below).
- **Gives out:** sound only. A message is 25 bytes played as a short chirp. The app makes no network request while it
  runs.
- **What a message carries:** its kind (OK, NEED, report), the minute it was sent, a random number, how many times it
  may be passed on, a sender number, what it says (a code such as "I am OK" or "Food"), a count, and a place (a
  number from 1 to 24, or none).
- **Who can read a message:**
  - Family messages: only phones holding the family's six words. They are encrypted and authenticated with keys made
    from those words.
  - Requests sent to staff: anyone holding the site code, staff and residents alike. **Anyone who has the site code
    can read the requests sent to staff, and can send a false one.**
  - Public reports: anyone. Anyone can also send one, so the app marks them unverified.
  - Anyone nearby can hear *that* a message was sent, and a few microphones could work out roughly where from.
- **Keeps:** the stores in the [retention table](retention.md), each with its maximum age.

### The staff board (a laptop at the desk, `/src/board/`)

- **Takes in:** sound from the laptop's microphone while staff have Listen on, handled the same way as on a phone.
- **Typed by staff:** the site code (created on the board or typed in), the number of places and a name for each place.
- **Shows:** requests sent to staff under the site code, most urgent first; public reports with how many senders
  confirm each one and whether it is out of date; a total per kind of report, including reports that gave no place.
  With no site code, it shows public reports only.
- **Keeps:** nothing in the browser's storage. The site code, the place names and everything heard live in the page's
  memory and are gone when the page is closed or reloaded. The browser keeps the app's offline copy (its files, no
  data) and its own history.
- **Gives out:** no sound, ever. The only thing that leaves is a CSV file a staff member chooses to save (Save as CSV):
  the rows on screen, with place names, sender numbers and times. It goes wherever it is saved or sent, and from then
  on it is the partner's record.

### The trainer demo (`/src/board/trainer.html`)

Two practice phones in one page that pass messages inside the page (marked "simulated, not heard"), not by sound. Nothing is kept:
no storage on disk, no sound played, and the practice family's words are gone when the page closes.

### The server that hosts the app

Every web server sees the address (IP address) of each phone or laptop that loads a page, the time and the browser.
That happens when the app is first opened, and each time the browser checks for a new version (the file `sw.js`),
which it does when the app opens with a network. No message, request or report ever reaches the server.

For a pilot, host the [release zip](host-it-yourself.md) on your own server, so you, not a third party, hold those
logs, and keep the logs short or turn them off. If people load the app from the project's public site instead, that
site's host keeps its own logs (what it keeps, and for how long: to verify before a pilot).

## What happens to each block of sound

1. The microphone hands the page a block of sound, a fraction of a second long.
2. The page checks it: on a phone, for the power-line hum and the fan (below 1.7 kHz) and for messages (above
   1.875 kHz); on the board, for messages only.
3. The block is dropped. Only what was found stays: a message that decoded, and on a phone the hum and fan readings.
4. Nothing is recorded, saved as sound or sent.

How a reviewer can check this rather than take our word for it: the code is open source; every page carries a
Content-Security-Policy that lets it fetch only from its own site; and on a phone, Settings, About counts the
requests that left the page. The [threat model](../threat-model.md) says what these checks do not cover.

## Location data

The place number in a message, the place names staff type, the totals per place and the CSV files all say where
people are. Treat them as location data: together they can show where a group shelters or where a sick person is.
Name places neutrally ("Zone 3", "Room B"), never by who is there.

## Health data

A request such as "Medicine" or a danger sign, with a place and a sender number, is information about someone's
health. Where a law treats health data as a special category, the board's CSV files holding such rows fall under it.

## Copies outside the app

Leave family and Remove everything delete only what the app keeps. They do not reach:

- CSV files saved from the board, and logs saved from a phone;
- the clipboard (Copy, on the family words);
- screenshots;
- paper with the six family words or the site code;
- the browser's history and the app's offline copy, which show the app was used;
- backups of a phone or the laptop.

The [retention table](retention.md) says how long the partner keeps its own copies, and the
[do-no-harm checklist](do-no-harm.md) when to destroy them.
