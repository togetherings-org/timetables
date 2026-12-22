# The page

Plain JavaScript, with nothing to install. `python app/build.py` joins everything into one HTML file, which works from a
website, from the box, or opened as a file.

| File | What it does |
|---|---|
| `js/school.js` | The school, and every change people can make to it. The first lines describe the data. |
| `js/fet.js` | Reads and writes `.fet` files. |
| `js/xml.js` | A small XML reader and writer. |
| `js/who.js` | Who teaches what: sharing the courses between the teachers, and the extra periods. |
| `js/ui.js` | Parts that several pages share. |
| `js/device.js` | Installing, working without the internet, and sharing. |
| `js/pages.js` | The pages, and keeping the school in the browser's storage. |
| `lang/en.json` | Every word people see. |
| `site/` | Only for the website: the worker that keeps the page on the phone, the manifest, and the icons. |
| `style.css`, `index.html` | The look, and the frame around it all. |

## Files

The only format is FET's own, for saving, opening, and the browser's storage.

- **Rules and settings this page doesn't know are kept** exactly as they were, and follow along when something is renamed.
  When something is removed, the rules about it go too, and the page says how many first.
- **FET has no place for a few things:** a teacher's fewest periods, "two periods in a row with one class", which subjects
  can take an extra period (and which have one now), locked teachers, breaks, shifts, and "the same every day". They're on one line at the end of the school's
  comments, which FET keeps. Someone's own comments stay above it.
- **What teachers can teach** is FET's Qualified_Subjects. When a file has none, it's what they teach now.
- **Joined classes** are one FET activity with several students sets. **Blocked periods** are FET's break times. With
  **two shifts**, the afternoon's periods follow the morning's, and each class is "not available" in the other shift.
- **Classes** are FET's years, or a year's groups when the groups have most of the lessons (JSS 1, with JSS 1A and 1B).
- Only FET's "Official" kind of file opens. The others work differently.

## The website

`python app/build.py --site FOLDER` makes the page and what phones need to install it. `site/sw.js` keeps a copy of the page
on the phone and opens that one first; a newer version arrives behind it, and the start page offers it. This needs `https://`
(or localhost), so from the box's plain `http://` address the page works but can't be installed.

The school stays in the browser's storage, and moves between phones only as a file. Browsers refuse to send `.fet` files, so
**Send the school** names it `.fet.txt`; **Open a file** takes both.

The QR code in `js/device.js` is made with segno (`segno.make(LINK, error="m", micro=False)`, border 2), a row of the path
for each run of dark squares. `tests/test_site.py` checks it against the link.

## Old phones

The target is a Tecno Pop 3: 320 pixels wide, 1 GB of memory, and perhaps a browser from 2019 that never updates. So no
`?.`, `??`, `replaceAll`, or `Array.flat`, and no `gap` between flex items (grids can have one: write `grid-gap`).
`tests/test_app.js` looks for these. The page never loads the engine until someone makes a timetable.
