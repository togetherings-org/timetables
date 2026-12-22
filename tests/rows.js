// Invented schools for the tests. node tests/rows.js wanted | never: every teacher wants, or never has, two periods in a
// row with one class. same: the same timetable every day. count: how many such pairs a timetable (a file on stdin) has.
"use strict";
const T = require("./load_app.js");
const S = T.school, what = process.argv[2];

if (what === "count") {
  const school = T.fet.read(require("fs").readFileSync(0, "utf8"));
  let count = 0;
  school.teachers.forEach((teacher) => {
    const week = T.check.teacherWeek(school, teacher);
    school.days.forEach((day) => school.periods.slice(1).forEach((period, n) => {
      const before = week[S.slot(day, school.periods[n].name)], now = week[S.slot(day, period.name)];
      if (before && now && before[0].course.classes[0] === now[0].course.classes[0]) count += 1;
    }));
  });
  process.stdout.write(String(count));
} else {
  const school = S.newSchool(), same = what === "same";
  const subjects = ["Maths", "English", "Science", "Social Studies", "Arts", "French", "Agriculture", "RME"];
  subjects.forEach((name) => S.addSubject(school, name));
  for (let n = 0; n < 14; n += 1) {
    S.addTeacher(school, "Teacher " + n);
    Object.assign(school.teachers[n], { most: 30, row: same ? "either" : what, subjects: [n, n + 1, n + 4].map((k) => subjects[k % 8]) });
  }
  if (same) { school.sameEveryDay = true; S.toggleSlot(school.blocked, "Friday", "8"); }
  for (let n = 0; n < (same ? 2 : 8); n += 1) {
    S.addClass(school, "Class " + n);
    subjects.forEach((name, k) => { S.addCourse(school, name, ["Class " + n], same ? (k < 7 ? 5 : 4) : k < 4 ? 5 : 4).extra = !same; });
  }
  T.who.shareOut(school, true);
  process.stdout.write(T.fet.write(school));
}
