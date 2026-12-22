# The engine

[FET](https://lalescu.ro/liviu/fet/)'s command-line version, `fet-cl`, built for the browser with WebAssembly. It takes a
`.fet` file and makes a timetable, offline, with every rule FET supports. It gives exactly the same timetable as desktop
FET does for the same file and random seed.

| Folder or file | What it is |
|---|---|
| `fet/` | FET 7.14.0's source code, unchanged: the parts the command-line version needs. `SHA256SUMS` lists every file, and the tests check them. From `fet-7.14.0.tar.xz` (SHA-256 `989557008fd32aa5b441d073274f701c15931aa876f104cfcd93acbe8b5f0f85`). |
| `compat/QSemaphore` | An empty stand-in for a Qt class that a build without threads doesn't have. `fet-cl` never uses it: only desktop FET solves in a separate thread. |
| `compat/entry.cpp` | `fetRun(options)`, which starts `fet-cl` from JavaScript. |
| `build.sh` | Builds everything. |
| `built/` | The finished engine: `fet-cl.js`, and `fet-cl.wasm.gz` (about 2 MB; 13 MB unpacked). |
| `worker.js` | Runs the engine in the background of a page. Its first lines say what to send it and what comes back. |
| `licenses/` | The licences of what's built into the engine besides FET. |

## Using it

Join `built/fet-cl.js` and `worker.js` into one worker script, unpack `fet-cl.wasm.gz` (`DecompressionStream`), and send
the worker both the engine (`await WebAssembly.compile(...)`) and a `.fet` file. `speed-test/page.html` is an example. Use
a new worker for every run, and `terminate()` it to stop, but compile the engine only once per page.

**Memory:** the engine itself uses 67 MB, but the browser uses much more while it optimizes the engine in the background.
Making the three timetables in the speed test, Chrome 158's page process on a computer peaked at about 420 MB. Two things
keep it down (it was about 2,000 MB): `build.sh` stops small functions being joined into giant ones, and pages compile the
engine once. Measure the whole browser, not only the engine, after changing either.

It doesn't use threads, so it needs no special headers from the web server, and it works from a file or a plain
`http://` address.

## Building it

On Ubuntu 24.04:

```
sudo apt-get install emscripten qt6-base-dev ninja-build nodejs npm git
engine/build.sh
```

It takes about 20 minutes, 1.5 GB of disk space, and more than 6 GB of memory (FET's `generate.cpp` is one very large
file: with less memory, add swap). `-Os` instead of `-O2` needs less memory, but solving took up to 3.5 times as long.

GitHub builds the engine again, and compares its timetables with desktop FET's, whenever something in this folder
changes. Commit the new `built/` files with the change.

## Moving to a new version of FET

1. Replace the files in `fet/` with the same ones from the new version, and change nothing in them.
2. Make `fet/SHA256SUMS` again:
   `cd engine/fet && find . -type f ! -name SHA256SUMS | LC_ALL=C sort | xargs sha256sum > SHA256SUMS`
3. Change the version and the archive's SHA-256 in the table above, the version in the main README, and the `<fet version>`
   in `tests/make_school.py`.
4. Run `engine/build.sh` and the tests, and commit `built/`.

## What's built in

| What | Version | Licence |
|---|---|---|
| FET | 7.14.0 | AGPL-3.0-or-later |
| [Qt Core](https://github.com/qt/qtbase/tree/v6.4.2) | 6.4.2, unchanged | LGPL-3.0-only, GPL-2.0-only, or GPL-3.0-only |
| PCRE2 and zlib | the copies in Qt | BSD, and zlib |
| [Emscripten](https://github.com/emscripten-core/emscripten) and its libraries | 3.1.6 (Ubuntu's) | MIT and others: `licenses/Emscripten.txt` |
