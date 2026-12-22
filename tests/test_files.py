"""The engine accepts the page's .fet files, and its timetables keep to them. Needs Node.js."""

import json
import random
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import check_timetable
import make_school
from test_engine import SEED, run_engine

TESTS = Path(__file__).resolve().parent
MAKE = """const T = require('./load_app.js'), { makeTimetable } = require('./make_timetable.js');
const school = T.fet.read(require('fs').readFileSync(0, 'utf8')), reply = makeTimetable(school);
process.stdout.write(JSON.stringify({ ok: reply.ok, log: reply.log, fet: T.fet.write(school, { rules: true }), activities: reply.activities,
  problems: reply.ok ? T.check.problems(school).map((p) => [p.key, p.values]) : [], places: school.timetable && school.timetable.at }));"""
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
        self.make(fet)

    def make(self, fet):
        """A timetable made the way the page does it. Both checkers agree that it's right."""
        made = json.loads(node("-e", MAKE, text=fet))
        self.assertTrue(made["ok"], made["log"])
        self.assertEqual(made["problems"], [])
        if "Every day" not in made["activities"]:
            self.assertEqual(check_timetable.problems(made["fet"], made["activities"]), [])
        return made

    def test_the_page_makes_timetables(self):
        for name, gaps in make_school.SCHOOLS.items():
            with self.subTest(name):
                self.make(make_school.make_school(gaps))

    def test_two_periods_in_a_row(self):
        """Teachers who never want two in a row don't get them, and teachers who want them get many more."""
        adjacent = {}
        for row in ("wanted", "never"):
            made = self.make(node("rows.js", row))
            adjacent[row] = int(node("rows.js", "count", text=made["fet"]))
        self.assertEqual(adjacent["never"], 0)
        self.assertGreater(adjacent["wanted"], 25)

    def test_every_kind_of_rule(self):
        for name in ("rules", "wishes", "same-rules"):
            with self.subTest(name):
                made = self.make(node("with_rules.js", name))
                if name == "rules":
                    self.assertGreater(made["fet"].count("<Duration>2</Duration>"), 8)
                    self.notices(made)

    def notices(self, made):
        """The checker finds every kind of broken rule when the lessons change places at random."""
        result = ET.fromstring(made["activities"])
        lessons, places = list(result.iterfind("Activity")), []
        for lesson in lessons:
            places.append((lesson.findtext("Day"), lesson.findtext("Hour")))
        random.Random(5).shuffle(places)
        for lesson, (day, hour) in zip(lessons, places):
            lesson.find("Day").text, lesson.find("Hour").text = day, hour
        found = "\n".join(check_timetable.problems(made["fet"], ET.tostring(result, encoding="unicode")))
        for words in ("MaxGapsPerWeek is", "MaxDaysPerWeek is", "MaxHoursContinuously is", "of the chosen times", "are in a row",
                      "one after the other", "at a time it may have", "starts at a time it may not", "room Hall has"):
            self.assertIn(words, found)

    def test_the_same_every_day(self):
        """With the last period off on Friday."""
        made = self.make(node("rows.js", "same"))
        lessons = {}
        for lesson in ET.fromstring(made["fet"]).iterfind("Activities_List/Activity"):
            day, period = made["places"][lesson.findtext("Id")].split("\n")
            lessons.setdefault((lesson.findtext("Students"), period), {})[day] = lesson.findtext("Subject")
        self.assertEqual(len(lessons), 2 * 8)
        for (_, period), week in lessons.items():
            self.assertEqual(len(week), 4 if period == "8" else 5)
            self.assertEqual(len(set(week.values())), 1)


if __name__ == "__main__":
    unittest.main()
