// An invented school with rules, as a .fet file: node tests/with_rules.js rules | wishes | same-rules
// rules: one of every kind, all of which must be kept. wishes: ones that can't all be kept, so they're "if possible".
// same-rules: the same timetable every day.
"use strict";
const { execFileSync } = require("child_process");
const T = require("./load_app.js");
const S = T.school, Q = T.sentences, what = process.argv[2];

const school = T.fet.read(execFileSync("node", [__dirname + "/rows.js", what === "same-rules" ? "same" : "either"], { encoding: "utf8" }));
const add = (kind, values, weight) => {
  const rule = Q.start(school, kind);
  Object.assign(rule.values, values);
  rule.weight = weight || 100;
  if (Q.problem(school, rule)) throw new Error(kind + ": " + Q.problem(school, rule));
  Q.add(school, rule);
};
// Two subjects of one teacher in one class.
const mine = school.courses.filter((c) => c.teachers[0] === school.courses[0].teachers[0]);
const pair = mine.reduce((found, a) => found || (mine.find((b) => b !== a && b.classes[0] === a.classes[0]) && [a, mine.find((b) => b !== a && b.classes[0] === a.classes[0])]), null);

if (what === "rules") {
  S.toggleSlot(school.blocked, "Friday", "8");
  // Without extra periods, all 8 classes' RME fits in one room.
  school.courses.forEach((c) => S.setExtra(school, c, c.subject !== "RME"));
  T.who.shareOut(school, true);
  add("doubles", { subject: "Maths", count: "1" });
  add("doubles", { subject: "English", count: "2", group: "Class 3" });
  add("noDouble", { subject: "French" });
  add("inRow", { most: "5" });
  add("perDay", { most: "7" });
  add("weekDays", { teacher: school.teachers[13].name, most: "4" });
  add("gaps", { most: "8" });
  add("lastPeriod", { most: "3" });
  add("breakSide", { subject: "Maths", side: "before", group: "Class 1" });
  add("ends", { subject: "Science", end: "last" });
  add("fixed", { subject: "RME", day: "Friday", period: "2", group: "Class 2" });
  add("fixed", { subject: "RME", day: "Monday", period: "3", group: "Class 2" });
  add("room", { subject: "RME", room: "Hall" });
  if (pair) add("follow", { teacher: pair[0].teachers[0], subject: pair[0].subject, second: pair[1].subject });
} else if (what === "wishes") {
  add("breakSide", { subject: "Maths", side: "before" }, 80);
  add("breakSide", { subject: "English", side: "before" }, 80);
  add("breakSide", { subject: "Science", side: "before" }, 80);
  add("breakSide", { subject: "Social Studies", side: "before" }, 50);
  add("breakSide", { subject: "Arts", side: "before" }, 50); // more than fits before the break
  add("noDouble", { subject: "French" }, 95);
  add("inRow", { most: "3" }, 50);
  add("follow", { subject: "Maths", second: "Science" }, 50);
} else {
  add("ends", { subject: "Maths", end: "last" });
  add("breakSide", { subject: "English", side: "before" });
  add("inRow", { most: "6" });
  add("weekDays", { teacher: school.teachers[0].name, most: "1" }); // means nothing here: not used
}
Q.applyDoubles(school);
process.stdout.write(T.fet.write(school));
