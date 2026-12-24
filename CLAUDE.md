# Notes for working on this repository

- Faya Timetables ("Built on FET"): a tool for making school timetables, for people with no coding experience, on phones
  first. The plan is issue #8 (https://github.com/togetherings-org/timetables/issues/8): read it before starting
  something new, and keep it up to date.
- **Never add a real school's file or real people's names**: this repository is public. `tests/make_school.py` makes
  invented schools; add what a test needs there.
- **Everything is AGPL-3.0-or-later** (owner's choice). Every page must link to this repository's source code.
- **Never change anything in `engine/fet/`**: it's FET's own source, checked against `SHA256SUMS`. What the browser needs
  differently goes in `engine/compat/`. engine/README.md says how to build the engine and move to a new version of FET.
- `engine/built/` is committed, so nothing else needs the compilers. Change it only with `engine/build.sh`.
- `app/README.md` says how the page is made, what goes where in a `.fet` file, and what old browsers can't do. **Never lose
  anything from someone's file:** what the page doesn't know goes in `kept`, and anything removed is counted and asked about.
- The page must also work without anything in `app/site/` (opened as a file, or from the box). Anything new the website loads
  must go in `build_site()`'s list in `app/build.py`, or it won't open offline.
- Every word people see is in `app/lang/en.json`. Every change to the school goes through `change()` in `pages.js`.
- **Use FET's file format (`.fet`)** for saving, import, and export, never a format of our own.
- What the tool must support: lessons that join two or three classes, classes that split into groups, and blocked
  periods (a short Friday).
- Nothing needs a server or the internet, and pages must work from a plain `http://` address and from a file. No
  libraries loaded from other servers.
- Plain JavaScript with no build step for the page itself, apart from joining files. 0 is a value: never test a period
  or a number for truth (`if (!value)`).
- Words people see: plain words, sentence case (titles, buttons, and labels too), active voice, and the Oxford comma in
  English lists. English first, then French; never add another language without the owner.
- Tests: `node --test tests/test_app.js`, `python -m unittest discover -s tests`, `python tests/browser_app_test.py`, then
  `python speed-test/build.py` and `python tests/browser_speed_test.py` (`CHROME=/usr/bin/google-chrome` to use an
  installed Chrome).
  `tests/check_timetable.py` and `app/js/check.js` check timetables without FET's code: teach them each new kind of rule.
- **This project's `status` issue has only its version, what's next, and what's done**, in under 2,000 characters.
  Anything still to do gets its own issue, and reference goes in `docs/` (togetherings-org/plans' README, "Current
  progress").
- **New issues** get the labels in togetherings-org/plans' README: `planned` or `idea`, `from-owner` or `from-claude`,
  and a kind when one fits (`bug`, `accessibility`, `translation`, `documentation`, `help wanted`).
- **Test pictures never go in the repository** (`screenshots/`, `kolibri-screenshots/`,
  `games-page-screenshots/`).
- **The version changes only in the first pull request after a release is published** (check the latest release first),
  never again before the next release: a significant update bumps the minor number (0.6.0 to 0.7.0), a smaller one only
  the patch (0.6.0 to 0.6.1). Later pull requests add to that version's CHANGELOG section (a plain `## X.Y.Z` heading).
- Changes reach `main` through pull requests only, with **Checks passed** green; the owner merges and publishes
  releases (tag `vX.Y.Z`).
