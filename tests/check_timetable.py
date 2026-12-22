"""Checks a finished timetable against its .fet file without using any of FET's code.

problems(fet, activities) gives a list of what's wrong, in plain words (empty when everything is right): lessons left
out, clashes for teachers, classes (with their groups), and rooms, blocked periods, teachers' and classes' unavailable
periods, and every rule the page can write that must be kept (weight 100).
"""

import re
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from itertools import count, takewhile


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
    wrong += broken_rules(school, days, periods, placed, teacher_days, used)
    return wrong


def broken_rules(school, days, periods, placed, teacher_days, used):
    rules, wrong = school.find("Time_Constraints_List"), []
    lessons = {a.findtext("Id"): a for a in school.iterfind("Activities_List/Activity") if a.findtext("Id") in placed}
    teachers = [t.findtext("Name") for t in school.iterfind("Teachers_List/Teacher")]
    off = {(b.findtext("Day"), periods.index(b.findtext("Hour"))) for b in rules.iterfind("ConstraintBreakTimes/Break_Time")}
    away = {(c.findtext("Teacher"), t.findtext("Day"), periods.index(t.findtext("Hour")))
            for c in rules.iterfind("ConstraintTeacherNotAvailableTimes") for t in c.iterfind("Not_Available_Time")}

    def span(number):  # the day, and the first and last period
        day, period = placed[number]
        first = periods.index(period)
        return day, first, first + int(lessons[number].findtext("Duration")) - 1

    def slots(rule, tag):
        return {(s.findtext("Day"), periods.index(s.findtext("Hour"))) for s in rule.iter(tag)}

    def gaps(name):
        total = 0
        for day in days:
            at = teacher_days.get((name, day)) or set()
            total += sum((day, p) not in off and (name, day, p) not in away and p not in at
                         for p in range(min(at), max(at))) if at else 0
        return total

    def longest(at):
        return max((sum(1 for _ in takewhile(lambda p: p in at, count(start))) for start in at), default=0)

    limits = {  # the rule's name without Teacher or Teachers: the element with the limit, and what a teacher has
        "MaxGapsPerWeek": ("Max_Gaps", gaps),
        "MaxDaysPerWeek": ("Max_Days_Per_Week", lambda name: sum(bool(teacher_days.get((name, d))) for d in days)),
        "MaxHoursDaily": ("Maximum_Hours_Daily", lambda name: max(len(teacher_days.get((name, d), ())) for d in days)),
        "MaxHoursContinuously": ("Maximum_Hours_Continuously",
                                 lambda name: max(longest(teacher_days.get((name, d), ())) for d in days)),
    }
    for rule in rules:
        if rule.tag in ("ConstraintBasicCompulsoryTime", "ConstraintBreakTimes") or float(rule.findtext("Weight_Percentage")) < 100:
            continue
        kind, ids = rule.tag.replace("Constraint", ""), [i.text for i in rule if i.tag.endswith("Activity_Id")]
        if any(i not in lessons for i in ids):
            continue  # a lesson with no place is already wrong
        who = [rule.findtext("Teacher")] if rule.find("Teacher") is not None else teachers
        plain = re.sub("^Teachers?", "", kind)
        if kind != plain and plain in limits:
            tag, has = limits[plain]
            wrong += [f"{name}: {kind} is {has(name)}, more than {rule.findtext(tag)}"
                      for name in who if has(name) > int(rule.findtext(tag))]
        elif kind.endswith("MaxSetsOfTimeSlotsFromSelection"):
            sets = [slots(s, "Selected_Time_Slot") for s in rule.iterfind("Selected_Set_of_Time_Slots")]
            for name in who:
                n = sum(any(p in teacher_days.get((name, d), ()) for d, p in one) for one in sets)
                if n > int(rule.findtext("Maximum_Number_of_Occupied_Sets")):
                    wrong.append(f"{name} has {n} of the chosen times")
        elif kind == "MinGapsBetweenActivities":
            spans = [span(i) for i in ids]
            wrong += [f"lessons {ids} are in a row on {a[0]}" for a in spans for b in spans
                      if a is not b and a[0] == b[0] and a[1] <= b[1] <= a[2] + int(rule.findtext("MinGaps"))]
        elif kind == "TwoActivitiesGrouped":
            a, b = span(rule.findtext("First_Activity_Id")), span(rule.findtext("Second_Activity_Id"))
            if a[0] != b[0] or (a[2] + 1 != b[1] and b[2] + 1 != a[1]):
                wrong.append(f"lessons {a} and {b} aren't one after the other")
        elif kind in ("ActivityPreferredTimeSlots", "ActivityPreferredStartingTimes", "ActivityPreferredStartingTime"):
            day, start, end = span(ids[0])
            ok = slots(rule, "Preferred_Time_Slot") or slots(rule, "Preferred_Starting_Time") or {
                (rule.findtext("Day"), periods.index(rule.findtext("Hour")))}
            if any((day, p) not in ok for p in range(start, (end if "Slots" in kind else start) + 1)):
                wrong.append(f"lesson {ids[0]} isn't at a time it may have")
        elif kind == "ActivitiesPreferredStartingTimes":
            ok, length = slots(rule, "Preferred_Starting_Time"), rule.findtext("Duration")
            wrong += [f"lesson {i} starts at a time it may not" for i, a in lessons.items()
                      if a.findtext("Duration") == length and span(i)[:2] not in ok]
        elif kind == "ActivitiesSameStartingTime":
            if len({placed[i] for i in ids}) > 1:
                wrong.append(f"lessons {ids} aren't at the same time")
        elif kind in ("StudentsSetMaxGapsPerWeek", "StudentsSetEarlyMaxBeginningsAtSecondHour"):
            name = rule.findtext("Students")
            shut = {(t.findtext("Day"), periods.index(t.findtext("Hour")))
                    for c in rules.iterfind("ConstraintStudentsSetNotAvailableTimes") if c.findtext("Students") == name
                    for t in c.iterfind("Not_Available_Time")} | off
            for day in days:
                has = [bool(used["class", name, day, p]) for p in range(len(periods)) if (day, p) not in shut]
                if has != sorted(has, reverse=True):
                    wrong.append(f"{name} has a hole on {day}")
        elif kind not in ("TeacherNotAvailableTimes", "StudentsSetNotAvailableTimes"):
            wrong.append(f"this checker doesn't know {rule.tag}")
    return wrong
