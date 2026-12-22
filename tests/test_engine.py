"""The engine makes correct timetables, and FET's source is as its authors published it.

    python -m unittest discover -s tests

Set DESKTOP_FET to a desktop fet-cl of the same version to also check that both make exactly the same timetables.
"""

import gzip
import hashlib
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import check_timetable
import make_school

ROOT = Path(__file__).resolve().parent.parent
SEED = [f"--randomseeds{name}={value}" for name, value in
        {"10": 11, "11": 12, "12": 13, "20": 21, "21": 22, "22": 23}.items()]


def run_engine(fet, folder, *options):
    """The engine's reply, and the lessons' places if it made a timetable."""
    school, output = Path(folder, "school.fet"), Path(folder, "activities.xml")
    school.write_text(fet, encoding="utf-8")
    done = subprocess.run(["node", ROOT / "tests/run_engine.js", school, output, *options],
                          capture_output=True, text=True, timeout=900)
    if not done.stdout.strip():
        raise AssertionError(done.stderr[-2000:])
    return json.loads(done.stdout.splitlines()[-1]), output.read_text(encoding="utf-8") if output.exists() else ""


class EngineTest(unittest.TestCase):
    def test_makes_correct_timetables(self):
        for name, gaps in make_school.SCHOOLS.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as folder:
                fet = make_school.make_school(gaps)
                reply, activities = run_engine(fet, folder, "--timelimitseconds=600", *SEED)
                self.assertTrue(reply["ok"], reply)
                self.assertEqual(check_timetable.problems(fet, activities), [])
                print(f"{name}: {reply['runMs'] / 1000:.1f} s, {reply['memory'] // 1_000_000} MB")
                desktop = os.environ.get("DESKTOP_FET")
                if desktop:
                    out = Path(folder, "desktop")
                    subprocess.run([desktop, f"--inputfile={folder}/school.fet", f"--outputdir={out}",
                                    "--timelimitseconds=600", *SEED], check=True, capture_output=True)
                    places = lambda xml: xml[xml.index("<Activity>"):]
                    self.assertEqual(places(activities), places(
                        (out / "timetables/school/school_activities.xml").read_text(encoding="utf-8")))

    def test_says_when_there_is_no_timetable(self):
        fet = make_school.make_school()
        busy = "<Not_Available_Time><Day>Monday</Day><Hour>1</Hour></Not_Available_Time>"
        slots = "".join(busy.replace("Monday", d).replace(">1<", f">{p}<")
                        for d in make_school.DAYS for p in make_school.PERIODS)
        never = make_school.rule("ConstraintTeacherNotAvailableTimes", "<Teacher>Maths teacher 1</Teacher>"
                                 f"<Number_of_Not_Available_Times>40</Number_of_Not_Available_Times>{slots}")
        fet = fet.replace("</Time_Constraints_List>", never + "</Time_Constraints_List>")
        with tempfile.TemporaryDirectory() as folder:
            reply, activities = run_engine(fet, folder, "--timelimitseconds=20", *SEED)
        self.assertFalse(reply["ok"])
        self.assertEqual(activities, "")


def functions(wasm):
    """The size in bytes of every function in a WebAssembly file, and the number of inputs of every function type."""
    def number(at):  # an unsigned LEB128 number, and where the next thing starts
        value = shift = 0
        while True:
            byte = wasm[at]
            at += 1
            value |= (byte & 0x7F) << shift
            shift += 7
            if byte < 0x80:
                return value, at

    sizes, inputs, at = [], [], 8
    while at < len(wasm):
        section = wasm[at]
        length, at = number(at + 1)
        if section in (1, 10):  # types, and code
            count, start = number(at)
            for _ in range(count):
                if section == 1:
                    given, start = number(start + 1)
                    inputs.append(given)
                    returned, start = number(start + given)
                    start += returned
                else:
                    size, start = number(start)
                    sizes.append(size)
                    start += size
            assert start == at + length, "couldn't read the WebAssembly file"
        at += length
    return sizes, inputs


class MemoryTest(unittest.TestCase):
    """Browsers optimize one function at a time, and a giant one takes more memory than a phone has: with one of 2.8 MB,
    Chrome needed about 2 GB and closed the page on a phone. engine/build.sh splits FET's largest function."""

    def setUp(self):
        built = Path(os.environ.get("ENGINE_BUILT") or ROOT / "engine/built")
        self.sizes, self.inputs = functions(gzip.decompress((built / "fet-cl.wasm.gz").read_bytes()))

    def test_no_giant_functions(self):
        self.assertLess(max(self.sizes), 350_000)

    def test_inputs_are_well_under_the_browsers_limit(self):
        """Browsers refuse a function with more than 1,000 inputs, which splitting FET's largest function can make."""
        self.assertLess(max(self.inputs), 500)


class CheckerTest(unittest.TestCase):
    def test_finds_mistakes(self):
        """The checker itself: a timetable with every lesson on Friday, period 8, is wrong in every way it knows."""
        fet = make_school.make_school(4)
        number = fet.count("<Activity>")
        activities = "<A>" + "".join(f"<Activity><Id>{n}</Id><Day>Friday</Day><Hour>8</Hour></Activity>"
                                     for n in range(1, number)) + "</A>"
        found = "\n".join(check_timetable.problems(fet, activities))
        for words in ("has no place", "lessons at once", "runs past the end", "blocked period", "isn't available"):
            self.assertIn(words, found)


class SourceTest(unittest.TestCase):
    def test_fet_is_unchanged(self):
        folder = ROOT / "engine/fet"
        listed = dict(reversed(line.split("  ", 1)) for line in
                      (folder / "SHA256SUMS").read_text(encoding="utf-8").splitlines())
        found = {"./" + f.relative_to(folder).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest()
                 for f in folder.rglob("*") if f.is_file() and f.name != "SHA256SUMS"}
        self.assertEqual(found, listed)


if __name__ == "__main__":
    unittest.main()
