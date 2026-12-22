"""Makes the invented schools the tests and the speed test use, as .fet files.

    python tests/make_school.py OUTPUT_FOLDER

Every name is invented. Never add a real school's file to this repository: it's public.

The school: 20 classes, 30 teachers, 5 days of 8 periods (the last 2 on Friday blocked), and 606 lessons, with every
class's week full. Some lessons join 2 or 3 classes. In the strict schools, the last class also divides into 2 groups
for French, and teachers have a limit on free periods between their lessons.
"""

import sys
from pathlib import Path

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
PERIODS = [str(n) for n in range(1, 9)]
BLOCKED = [("Friday", "7"), ("Friday", "8")]
JSS = [f"JSS {year}{letter}" for year in (1, 2, 3) for letter in "ABCD"]
SSS = [f"SSS {year}{letter}" for year in (1, 2) for letter in "ABCD"]
CLASSES = JSS + SSS

# Subject: lesson lengths a week in JSS, in SSS, and how many teachers it has.
SUBJECTS = {
    "Maths": ([2, 1, 1, 1], [2, 1, 1, 1], 4),
    "English": ([2, 1, 1, 1], [2, 1, 1, 1], 4),
    "Science": ([2, 1, 1], [2, 2, 1], 4),
    "Social Studies": ([1, 1, 1, 1, 1], [1, 1, 1], 3),
    "Language Arts": ([1, 1, 1], [1, 1, 1], 2),
    "French": ([1, 1, 1], [1, 1], 2),
    "Agriculture": ([2, 1], [2, 1], 2),
    "Home Economics": ([2], [2, 1], 2),
    "Business": ([1, 1], [1, 1], 2),
    "Computing": ([1], [2], 1),
    "RME": ([1, 1], [1, 1], 2),
    "Physical Education": ([2], [2], 1),
    "Creative Arts": ([1], [1], 1),
}
JOINED = {
    "Physical Education": [CLASSES[i:i + 2] for i in range(0, 20, 2)],
    "Creative Arts": [JSS[i:i + 3] for i in range(0, 12, 3)] + [[name] for name in SSS],
}
NOT_AVAILABLE = {
    "Science teacher 1": [("Friday", p) for p in PERIODS],
    "French teacher 1": [("Monday", p) for p in PERIODS[:4]],
    "RME teacher 1": [("Friday", p) for p in PERIODS[4:]],
    "Business teacher 2": [("Wednesday", p) for p in PERIODS[6:]],
}
# File name: the most free periods a teacher may have between lessons in a week (None: no limit, and no split class).
SCHOOLS = {"typical.fet": None, "strict.fet": 4, "very-strict.fet": 3}


def slot(tag, day, period):
    return f"<{tag}><Day>{day}</Day><Hour>{period}</Hour></{tag}>"


def rule(name, body, weight=100):
    return (f"<{name}><Weight_Percentage>{weight}</Weight_Percentage>{body}"
            f"<Active>true</Active><Comments></Comments></{name}>")


def make_school(most_gaps=None):
    teachers, load, lessons, spread, together = [], {}, [], [], []
    for subject, (jss, sss, count) in SUBJECTS.items():
        names = [f"{subject} teacher {n + 1}" for n in range(count)]
        teachers += names
        load.update(dict.fromkeys(names, 0))
        for classes in JOINED.get(subject, [[name] for name in CLASSES]):
            lengths = jss if classes[0] in JSS else sss
            teacher = min(names, key=load.get)
            load[teacher] += sum(lengths)
            first = len(lessons) + 1
            for length in lengths:
                lessons.append([teacher, subject, classes, length, sum(lengths), first if len(lengths) > 1 else 0])
            if len(lengths) > 1:
                spread.append(range(first, len(lessons) + 1))

    split = CLASSES[-1] if most_gaps is not None else None
    if split:  # group 1 has French while group 2 has Language Arts
        others = ["Language Arts teacher 1", "Language Arts teacher 2"]
        for number, lesson in enumerate(list(lessons), 1):
            if lesson[1] == "French" and lesson[2] == [split]:
                lesson[2] = [split + " group 1"]
                other = min(others, key=load.get)
                load[other] += lesson[3]
                lessons.append([other, "Language Arts", [split + " group 2"], lesson[3], lesson[3], 0])
                together.append((number, len(lessons)))

    time = [rule("ConstraintBasicCompulsoryTime", ""),
            rule("ConstraintBreakTimes", f"<Number_of_Break_Times>{len(BLOCKED)}</Number_of_Break_Times>"
                 + "".join(slot("Break_Time", *b) for b in BLOCKED)),
            rule("ConstraintTeachersMaxHoursDaily", "<Maximum_Hours_Daily>7</Maximum_Hours_Daily>")]
    for ids in spread:
        time.append(rule("ConstraintMinDaysBetweenActivities",
                         "<Consecutive_If_Same_Day>true</Consecutive_If_Same_Day>"
                         f"<Number_of_Activities>{len(ids)}</Number_of_Activities>"
                         + "".join(f"<Activity_Id>{i}</Activity_Id>" for i in ids) + "<MinDays>1</MinDays>", 95))
    for pair in together:
        time.append(rule("ConstraintActivitiesSameStartingTime", "<Number_of_Activities>2</Number_of_Activities>"
                         + "".join(f"<Activity_Id>{i}</Activity_Id>" for i in pair)))
    if most_gaps is not None:
        time.append(rule("ConstraintTeachersMaxGapsPerWeek", f"<Max_Gaps>{most_gaps}</Max_Gaps>"))
        time.append(rule("ConstraintTeachersMaxHoursContinuously",
                         "<Maximum_Hours_Continuously>6</Maximum_Hours_Continuously>"))
    for teacher, slots in NOT_AVAILABLE.items():
        time.append(rule("ConstraintTeacherNotAvailableTimes",
                         f"<Teacher>{teacher}</Teacher>"
                         f"<Number_of_Not_Available_Times>{len(slots)}</Number_of_Not_Available_Times>"
                         + "".join(slot("Not_Available_Time", *s) for s in slots)))

    def named(tag, names, extra="<Comments></Comments>"):
        return "\n".join(f"<{tag}><Name>{name}</Name>{extra}</{tag}>" for name in names)

    def year(name):
        groups = "".join(f"<Group><Name>{name} group {n}</Name><Number_of_Students>20</Number_of_Students>"
                         "<Comments></Comments></Group>" for n in (1, 2)) if name == split else ""
        return (f"<Year><Name>{name}</Name><Number_of_Students>40</Number_of_Students><Comments></Comments>"
                f"{groups}</Year>")

    activities = "\n".join(
        f"<Activity><Teacher>{teacher}</Teacher><Subject>{subject}</Subject>"
        + "".join(f"<Students>{name}</Students>" for name in classes)
        + f"<Duration>{length}</Duration><Total_Duration>{total}</Total_Duration><Id>{number}</Id>"
        f"<Activity_Group_Id>{first}</Activity_Group_Id><Active>true</Active><Comments></Comments></Activity>"
        for number, (teacher, subject, classes, length, total, first) in enumerate(lessons, 1))
    room = "Computer room"
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<fet version="7.14.0">
<Mode>Official</Mode>
<Institution_Name>Invented school</Institution_Name>
<Comments></Comments>
<Days_List><Number_of_Days>{len(DAYS)}</Number_of_Days>{named("Day", DAYS, "")}</Days_List>
<Hours_List><Number_of_Hours>{len(PERIODS)}</Number_of_Hours>{named("Hour", PERIODS, "")}</Hours_List>
<Subjects_List>{named("Subject", SUBJECTS)}</Subjects_List>
<Activity_Tags_List></Activity_Tags_List>
<Teachers_List>{named("Teacher", teachers, "<Target_Number_of_Hours>0</Target_Number_of_Hours>"
                      "<Qualified_Subjects></Qualified_Subjects><Comments></Comments>")}</Teachers_List>
<Students_List>{"".join(year(name) for name in CLASSES)}</Students_List>
<Activities_List>{activities}</Activities_List>
<Buildings_List></Buildings_List>
<Rooms_List><Room><Name>{room}</Name><Building></Building><Capacity>200</Capacity><Virtual>false</Virtual>\
<Comments></Comments></Room></Rooms_List>
<Time_Constraints_List>{"".join(time)}</Time_Constraints_List>
<Space_Constraints_List>{rule("ConstraintBasicCompulsorySpace", "")}\
{rule("ConstraintSubjectPreferredRoom", f"<Subject>Computing</Subject><Room>{room}</Room>")}</Space_Constraints_List>
</fet>
"""


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for file_name, gaps in SCHOOLS.items():
        (folder / file_name).write_text(make_school(gaps), encoding="utf-8")
