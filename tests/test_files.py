"""The engine accepts the page's .fet files, and its timetables keep to them. Needs Node.js."""

import subprocess
import tempfile
import unittest
from pathlib import Path

import check_timetable
import make_school
from test_engine import SEED, run_engine

TESTS = Path(__file__).resolve().parent
AGAIN = "const T = require('./load_app.js'); const fs = require('fs'); process.stdout.write(T.fet.write(T.fet.read(fs.readFileSync(0, 'utf8'))));"


def node(*arguments, text=None):
    done = subprocess.run(["node", *arguments], cwd=TESTS, input=text, capture_output=True, encoding="utf-8")
    if done.returncode:
        raise AssertionError(done.stderr[-2000:])
    return done.stdout


class FileTest(unittest.TestCase):
    def solve(self, fet, against):
        with tempfile.TemporaryDirectory() as folder:
            reply, activities = run_engine(fet, folder, "--timelimitseconds=300", *SEED)
        self.assertTrue(reply["ok"], reply)
        self.assertEqual(check_timetable.problems(against, activities), [])

    def test_opened_and_saved_schools_keep_every_rule(self):
        for name, gaps in make_school.SCHOOLS.items():
            with self.subTest(name):
                before = make_school.make_school(gaps)
                self.solve(node("-e", AGAIN, text=before), against=before)

    def test_a_school_made_on_the_page(self):
        fet = node("two_shifts.js")
        self.solve(fet, against=fet)


if __name__ == "__main__":
    unittest.main()
