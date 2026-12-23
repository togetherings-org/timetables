# Changelog

## 0.1.0

- The engine: FET 7.14.0's command-line version, unchanged and built for the browser, with a worker that runs it.
- A speed test page that makes three invented schools' timetables, to try on phones.
- The engine is built to need little memory in the browser, for phones with 1 or 2 GB.
- The first pages: the week (days, periods, breaks, blocked periods, and one or two shifts), subjects, teachers, and
  classes (periods for each subject, extra periods, and joined classes). It works offline and keeps the school on the
  device.
- Who teaches what: shares the classes out between the teachers who can teach each subject, evenly and within their most
  periods, and gives the empty periods to extra subjects. Anyone can be changed and locked by hand.
- A button tapped right after typing in a box works the first time.
- The website can be installed on a phone or computer, opens without the internet, and says when there's a new version.
- Share the page with a link or a QR code, and send the school by WhatsApp, Bluetooth, or another app where the browser
  allows it.
- Makes the timetable on the phone or computer, with the engine, and shows it for each class and teacher: day by day on
  phones, as a table on wider screens, and on paper. It says what to put right first, how far it is, and what's hardest
  to place when it doesn't fit. After a change to the school, it says what no longer fits.
- Rules as sentences with blanks to fill, found by typing a name or a word: double periods, two subjects one after the
  other, limits for teachers (in a row, in a day, days at school, free periods, and last periods), a subject's time of
  day, fixed times, and shared rooms. Each one must be kept, or is kept if possible, and the timetable says how often a
  wish wasn't kept.
- Opens files that FET saved with their timetable.
- Opens and saves FET's `.fet` files, and keeps the rules it doesn't know.
- The name: **Faya Timetables**, built on FET, on its pages, when installed, and in the README. (Installed, the
  home screen still says "Timetables", which fits under an icon.)
- An icon of its own, a calendar of lessons with a clock, on the website and when installed. The app's blue is now the same
  as Edugame's (`#1f4480`).
- The website moved to **faya.games/timetables** (the old address still leads there), so the link and QR code for sharing
  the page changed. A school saved in the browser at the old address doesn't move by itself: where the page still
  opens there (installed, or used before), save the school as a file, and open that at the new address.
