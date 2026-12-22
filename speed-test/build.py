"""Makes the speed test: one HTML file that makes three invented schools' timetables and times them, offline.

    python speed-test/build.py            writes speed-test/timetable-speed-test.html
"""

import base64
import gzip
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent / "engine"
sys.path.insert(0, str(HERE.parent / "tests"))
import make_school  # noqa: E402

TESTS = [
    ("Typical school", "20 classes, 30 teachers, 606 lessons, joined classes, and a short Friday", "typical.fet"),
    ("Strict rules", "The same school with a split class, and at most 4 free periods between lessons per teacher "
                     "per week", "strict.fet"),
    ("Very strict rules", "The same, but at most 3 free periods", "very-strict.fet"),
]


def packed(data):
    return base64.b64encode(gzip.compress(data, 9, mtime=0)).decode()


def build():
    script = "\n".join((ENGINE / name).read_text(encoding="utf-8") for name in ("built/fet-cl.js", "worker.js"))
    data = {
        "wasm": base64.b64encode((ENGINE / "built/fet-cl.wasm.gz").read_bytes()).decode(),
        "js": packed(script.encode()),
        "tests": [[name, about, packed(make_school.make_school(make_school.SCHOOLS[file]).encode())]
                  for name, about, file in TESTS],
    }
    page = (HERE / "page.html").read_text(encoding="utf-8")
    page = page.replace("__VERSION__", (ENGINE / "fet/VERSION").read_text(encoding="utf-8").strip())
    return page.replace("__DATA__", json.dumps(data))


if __name__ == "__main__":
    output = HERE / "timetable-speed-test.html"
    output.write_text(build(), encoding="utf-8")
    print(f"{output} ({output.stat().st_size / 1_000_000:.1f} MB)")
