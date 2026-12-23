# <img src="app/site/icon.svg" alt="" width="32" height="32"> Faya Timetables

**Built on [FET](https://lalescu.ro/liviu/fet/).**
A tool for making school timetables: enter the teachers, subjects, classes, and rules in plain words, and it suggests
timetables to review, change, print, and share. For people with no coding experience, on phones as well as computers,
with or without the internet.

**It's new, and still being tested.** You can enter the week, subjects, teachers, and classes, share the classes out
between the teachers, add rules, and make, view, and print the timetable. [FET](https://lalescu.ro/liviu/fet/) can open
the files it saves. Next comes changing a timetable by hand. The plan is in
[issue #8](https://github.com/togetherings-org/timetables/issues/8).

**Try it:** [faya.games/timetables](https://faya.games/timetables/). To install it, tap
**Install it** on the start page, or **Add to Home screen** in the browser's menu. After that, it opens without the internet.

**What's next:** [Faya Timetables' plans](https://faya.games/plans/#timetables)

## What's here

- **`app/`**: the page. [app/README.md](app/README.md) says how it's made.
- **`engine/`**: what makes the timetables. It's FET 7.14.0, the free timetabling program by Liviu Lalescu, Volker Dirr,
  and contributors, unchanged and built to run in a browser. [engine/README.md](engine/README.md) says how it works and
  how to build it.
- **`speed-test/`**: a page that makes three invented schools' timetables and times them, to see how a phone copes.
- **`tests/`**: the invented schools, and checks that the page works and the timetables are correct.

## Get the page as a file

Run `python app/build.py`. It makes `app/timetables.html`, one file of about 2 MB that works without the internet: copy it
to a phone or computer, and open it in a browser.

## Try the speed test

1. Run `python speed-test/build.py`. It makes `speed-test/timetable-speed-test.html`, one file of about 2 MB. It's also
   in the **Artifacts** of each run of the checks, on the Actions tab.
2. Send the file to a phone, and open it in a browser. It doesn't need the internet.
3. Tap **Start the test**, and keep the screen on until it finishes.

It can also time a `.fet` file of your own, which stays on your device.

## Tests

With Python 3.9 or later (`pip install segno` for the QR code's test), and Node.js:

```
node --test tests/test_app.js
python -m unittest discover -s tests
```

`tests/browser_app_test.py` and `tests/browser_speed_test.py` use the pages in a browser (they need
[Playwright](https://playwright.dev/python/)).

## Privacy

This repository is public. Never add a real school's file, or real people's names, to it.

## Licence

Copyright (c) 2026 Ryan Lake. Everything here is free software under the
[GNU Affero General Public License, version 3](LICENSE), or any later version: you can use, change, and share it. If you
share a changed version, or let people use one over a network, you must offer them its source code too. The timetables
you make are yours.

FET is copyright (c) 2002-2026 Liviu Lalescu, Volker Dirr, and its contributors, under the same licence.
`engine/licenses/` has the licences of the libraries built into the engine.

---

A resource in [Faya Games](https://faya.games/), a project by [Togetherings](https://github.com/togetherings-org).
