"""Checks a finished timetable against its .fet file without using any of FET's code.

problems(fet, activities) gives a list of what's wrong, in plain words (empty when everything is right): lessons left
out, clashes for teachers, classes (with their groups), and rooms, blocked periods, teachers' and classes' unavailable
periods, and the limit on free periods between a teacher's lessons.
"""

import xml.etree.ElementTree as ET
from collections import Counter, defaultdict


def problems(fet, activities):
    school, result, wrong = ET.fromstring(fet), ET.fromstring(activities), []
    days = [d.findtext("Name") for d in school.iterfind("Days_List/Day")]
    periods = [h.findtext("Name") for h in school.iterfind("Hours_List/Hour")]
    placed = {a.findtext("Id"): (a.findtext("Day"), a.findtext("Hour")) for a in result.iterfind("Activity")}
    groups = {y.findtext("Name"): [g.findtext("Name") for g in y.iterfind("Group")]
              for y in school.iterfind("Students_List/Year")}
    rooms = {c.findtext("Subject"): c.findtext("Room")
             for c in school.iterfind("Space_Constraints_List/ConstraintSubjectPreferredRoom")}

    used, teacher_days = Counter(), defaultdict(set)
    for lesson in school.iterfind("Activities_List/Activity"):
        number, subject = lesson.findtext("Id"), lesson.findtext("Subject")
        day, period = placed.get(number, (None, None))
        if day not in days or period not in periods:
            wrong.append(f"lesson {number} has no place")
            continue
        busy = [("teacher", t.text) for t in lesson.iterfind("Teacher")]
        for students in lesson.iterfind("Students"):
            # A whole class is all its groups; a class without groups counts as one.
            busy += [("class", name) for name in groups.get(students.text) or [students.text]]
        if subject in rooms:
            busy.append(("room", rooms[subject]))
        start = periods.index(period)
        for at in range(start, start + int(lesson.findtext("Duration"))):
            if at >= len(periods):
                wrong.append(f"lesson {number} runs past the end of {day}")
                break
            used.update((who, day, at) for who in busy)
            for kind, name in busy:
                if kind == "teacher":
                    teacher_days[name, day].add(at)
    wrong += [f"{kind} {name} has {n} lessons at once on {day}, period {periods[at]}"
              for ((kind, name), day, at), n in used.items() if n > 1]

    rules = school.find("Time_Constraints_List")
    for blocked in rules.iterfind("ConstraintBreakTimes/Break_Time"):
        day, at = blocked.findtext("Day"), periods.index(blocked.findtext("Hour"))
        wrong += [f"{name} has a lesson in a blocked period: {day}, period {periods[at]}"
                  for ((_, name), d, a) in used if (d, a) == (day, at)]
    for away in rules.iterfind("ConstraintTeacherNotAvailableTimes"):
        name = away.findtext("Teacher")
        for time in away.iterfind("Not_Available_Time"):
            if periods.index(time.findtext("Hour")) in teacher_days[name, time.findtext("Day")]:
                wrong.append(f"{name} isn't available on {time.findtext('Day')}, period {time.findtext('Hour')}")
    for away in rules.iterfind("ConstraintStudentsSetNotAvailableTimes"):
        for name in groups.get(away.findtext("Students")) or [away.findtext("Students")]:
            for time in away.iterfind("Not_Available_Time"):
                if used[("class", name), time.findtext("Day"), periods.index(time.findtext("Hour"))]:
                    wrong.append(f"{name} isn't at school on {time.findtext('Day')}, period {time.findtext('Hour')}")
    limit = rules.findtext("ConstraintTeachersMaxGapsPerWeek/Max_Gaps")
    if limit is not None:
        gaps = Counter()
        for (name, _), at in teacher_days.items():
            if at:
                gaps[name] += max(at) - min(at) + 1 - len(at)
        wrong += [f"{name} has {n} free periods between lessons, more than {limit}"
                  for name, n in gaps.items() if n > int(limit)]
    return wrong
