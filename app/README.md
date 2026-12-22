# The page

Plain JavaScript, with nothing to install. `python app/build.py` joins everything into one HTML file, which works from a
website, from the box, or opened as a file.

| File | What it does |
|---|---|
| `js/school.js` | The school, and every change people can make to it. The first lines describe the data. |
| `js/fet.js` | Reads and writes `.fet` files. |
| `js/xml.js` | A small XML reader and writer. |
| `js/ui.js` | Parts that several pages share. |
| `js/pages.js` | The pages, and keeping the school in the browser's storage. |
| `lang/en.json` | Every word people see. |
| `style.css`, `index.html` | The look, and the frame around it all. |

## Files

The only format is FET's own, for saving, opening, and the browser's storage.

- **Rules and settings this page doesn't know are kept** exactly as they were, and follow along when something is renamed.
  When something is removed, the rules about it go too, and the page says how many first.
- **FET has no place for a few things:** a teacher's fewest periods, "two periods in a row with one class", which subjects
  can take an extra period, breaks, shifts, and "the same every day". They're on one line at the end of the school's
  comments, which FET keeps. Someone's own comments stay above it.
- **Joined classes** are one FET activity with several students sets. **Blocked periods** are FET's break times. With
  **two shifts**, the afternoon's periods follow the morning's, and each class is "not available" in the other shift.
- **Classes** are FET's years, or a year's groups when the groups have most of the lessons (JSS 1, with JSS 1A and 1B).
- Only FET's "Official" kind of file opens. The others work differently.

## Old phones

The target is a Tecno Pop 3: 320 pixels wide, 1 GB of memory, and perhaps a browser from 2019 that never updates. So no
`?.`, `??`, `replaceAll`, or `Array.flat`, and no `gap` between flex items (grids can have one: write `grid-gap`).
`tests/test_app.js` looks for these. The page never loads the engine until someone makes a timetable.
