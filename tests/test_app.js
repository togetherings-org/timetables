// The school and its .fet files: node --test tests/test_app.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const test = require("node:test");
const T = require("./load_app.js");
const S = T.school, W = T.who;

const again = (school) => T.fet.read(T.fet.write(school));
const plain = (value) => JSON.parse(JSON.stringify(value));

function sample() {
  const school = S.newSchool();
  school.name = "Test & <school>";
  ["Maths", "English", "Sports"].forEach((name) => S.addSubject(school, name));
  ["Mr Kamara", "Ms Sesay"].forEach((name) => S.addTeacher(school, name));
  ["JSS 1A", "JSS 1B", "JSS 2A"].forEach((name) => S.addClass(school, name));
  const [a, b] = school.classes;
  S.addCourse(school, "Maths", [a.name], 5).extra = true;
  S.addCourse(school, "Maths", [b.name], 4);
  S.addCourse(school, "Sports", [a.name, b.name], 2);
  return school;
}
const find = (school, name, subject) => S.courseFor(school, name, subject);

test("the school's own comments stay, and damaged settings are left out", () => {
  const school = sample();
  school.comments = "First line\nSecond line";
  assert.strictEqual(again(school).comments, school.comments);
  const damaged = T.fet.read(T.fet.write(school).replace('"breaks":', '"breaks"'));
  assert.strictEqual(damaged.comments, school.comments);
  assert.strictEqual(damaged.courses.length, school.courses.length);
});

test("a school comes back from its file exactly", () => {
  const school = sample(), teacher = school.teachers[0];
  Object.assign(teacher, { subjects: ["Maths", "Sports"], most: 26, fewest: 18, row: "never" });
  S.toggleSlot(teacher.away, "Monday", "1");
  S.toggleSlot(school.blocked, "Friday", "8");
  S.toggleBreak(school, "6");
  school.sameEveryDay = true;
  const back = again(school);
  assert.deepStrictEqual(plain(back.teachers.map((t) => ({ ...t, rest: 0 }))), plain(school.teachers.map((t) => ({ ...t, rest: 0 }))));
  for (const part of ["name", "days", "periods", "blocked", "breaks", "sameEveryDay", "classes"]) {
    assert.deepStrictEqual(plain(back[part]), plain(school[part]), part);
  }
  assert.strictEqual(find(back, "JSS 1A", "Maths").extra, true);
  assert.strictEqual(find(back, "JSS 1B", "Maths").extra, false);
  assert.strictEqual(T.fet.write(back), T.fet.write(school));
});

test("how full a class's week is", () => {
  const school = sample(), [a] = school.classes;
  assert.deepStrictEqual(plain(S.fullness(school, a)), { total: 40, set: 7, empty: 33, extras: 1, missing: 32, over: 0, ready: false });
  S.setPeriods(school, find(school, a.name, "Maths"), 37);
  assert.strictEqual(S.fullness(school, a).ready, true); // 39 set, and Maths can take the empty one
  S.setPeriods(school, find(school, a.name, "Maths"), 40);
  assert.strictEqual(S.fullness(school, a).over, 2);
});

test("joining and leaving classes", () => {
  const school = sample(), course = find(school, "JSS 1A", "Maths");
  S.joinClasses(school, course, ["JSS 1A", "JSS 1B"]);
  assert.strictEqual(find(school, "JSS 1B", "Maths"), course);
  assert.strictEqual(school.courses.filter((c) => c.subject === "Maths").length, 1);
  S.joinClasses(school, course, ["JSS 1A"]);
  assert.strictEqual(S.periodsOf(find(school, "JSS 1B", "Maths")), 5);
  assert.notStrictEqual(find(school, "JSS 1B", "Maths"), course);
});

test("copying a class keeps joined ones", () => {
  const school = sample(), [a, b, c] = school.classes;
  S.addCourse(school, "English", [b.name], 6);
  S.copyCourses(school, a, b);
  assert.strictEqual(S.periodsOf(find(school, b.name, "Maths")), 5);
  assert.strictEqual(find(school, b.name, "English"), undefined);
  assert.strictEqual(S.periodsSet(school, b), 7);
  S.copyCourses(school, a, c);
  assert.strictEqual(find(school, c.name, "Sports"), undefined); // it's joined, so it isn't copied
});

test("names must be new, and not blank", () => {
  const school = sample();
  assert.strictEqual(S.addTeacher(school, "  mr  kamara "), "taken");
  assert.strictEqual(S.addSubject(school, "   "), "blank");
  assert.strictEqual(S.renameClass(school, school.classes[0], "JSS 1B"), "taken");
  assert.strictEqual(S.renameClass(school, school.classes[0], "jss 1a"), null);
});

test("two shifts, and back to one", () => {
  const school = sample(), [a, , c] = school.classes;
  S.setTwoShifts(school, true);
  c.shift = 1;
  S.toggleSlot(school.blocked, "Friday", "Afternoon 8");
  S.toggleSlot(school.teachers[0].away, "Monday", "Afternoon 1");
  assert.strictEqual(S.weekLength(school, 0), 40);
  assert.strictEqual(S.weekLength(school, 1), 39);
  const back = again(school);
  assert.strictEqual(back.twoShifts, true);
  assert.deepStrictEqual(plain(back.classes.map((x) => x.shift)), [0, 0, 1]);
  assert.strictEqual(back.kept.time.length, 0); // the shifts' rules are made again, not kept as well
  assert.strictEqual(T.fet.write(back), T.fet.write(school));
  S.setTwoShifts(back, false);
  assert.strictEqual(back.periods.length, 8);
  assert.deepStrictEqual(plain([back.blocked, back.teachers[0].away]), [{}, {}]);
  assert.ok(a);
});

test("days and periods that go take their marks with them", () => {
  const school = sample();
  S.addDay(school, "Saturday");
  S.toggleSlot(school.blocked, "Saturday", "1");
  S.toggleSlot(school.blocked, "Monday", "8");
  S.removeDay(school, "Saturday");
  S.addDay(school, "Sunday");
  S.addDay(school, "Saturday");
  assert.deepStrictEqual(plain(school.days.slice(4)), ["Friday", "Saturday", "Sunday"]);
  S.removePeriod(school, 0);
  assert.deepStrictEqual(plain(school.blocked), {});
});

const RULES = `<ConstraintSubjectPreferredRoom><Weight_Percentage>100</Weight_Percentage><Subject>Maths</Subject><Room>Lab</Room>
  <Active>true</Active><Comments>keep &lt;me&gt;</Comments></ConstraintSubjectPreferredRoom>`;
const TIME = `<ConstraintTeacherMaxHoursDaily><Weight_Percentage>95</Weight_Percentage><Maximum_Hours_Daily>6</Maximum_Hours_Daily>
  <Teacher_Name>Mr Kamara</Teacher_Name><Active>true</Active><Comments></Comments></ConstraintTeacherMaxHoursDaily>
  <ConstraintMinDaysBetweenActivities><Weight_Percentage>95</Weight_Percentage><Number_of_Activities>2</Number_of_Activities>
  <Activity_Id>1</Activity_Id><Activity_Id>5</Activity_Id><MinDays>1</MinDays><Active>true</Active><Comments></Comments></ConstraintMinDaysBetweenActivities>`;

function withRules() {
  return T.fet.read(T.fet.write(sample()).replace("<Space_Constraints_List>", "<Space_Constraints_List>" + RULES)
    .replace("<Time_Constraints_List>", "<Time_Constraints_List>" + TIME)
    .replace("</fet>", "<Something_New><Teacher>Mr Kamara</Teacher></Something_New></fet>"));
}

test("FET rules this tool doesn't know stay, and follow new names", () => {
  const school = withRules();
  S.renameTeacher(school, school.teachers[0], "Mr A. Kamara");
  S.renameSubject(school, school.subjects[0], "Mathematics");
  const file = T.fet.write(school);
  assert.match(file, /<Teacher_Name>Mr A\. Kamara<\/Teacher_Name>/);
  assert.match(file, /<Subject>Mathematics<\/Subject>\s*<Room>Lab<\/Room>/);
  assert.match(file, /keep &lt;me&gt;/);
  assert.match(file, /<Something_New>\s*<Teacher>Mr A\. Kamara/);
  assert.doesNotMatch(file, />Mr Kamara</);
});

test("FET rules about something that's gone go too, and are counted first", () => {
  const school = withRules();
  assert.strictEqual(S.countKept(school, "Teacher", ["Mr Kamara"]), 1);
  S.removeTeacher(school, school.teachers[0]);
  assert.strictEqual(school.kept.time.length, 1);
  S.setPeriods(school, find(school, "JSS 1A", "Maths"), 4); // takes away lesson 5
  assert.strictEqual(school.kept.time.length, 0);
  assert.strictEqual(school.kept.space.length, 1);
});

test("taking periods away leaves doubles for last", () => {
  const school = sample(), course = find(school, "JSS 1A", "Maths");
  course.lessons[0].length = 2; // a double and 4 singles
  S.setPeriods(school, course, 2);
  assert.deepStrictEqual(plain(course.lessons.map((lesson) => lesson.length)), [2]);
  S.setPeriods(school, course, 1);
  assert.deepStrictEqual(plain(course.lessons.map((lesson) => lesson.length)), [1]);
});

const year = (name, groups) => `<Year><Name>${name}</Name><Number_of_Students>0</Number_of_Students>` +
  groups.map((g) => `<Group><Name>${g}</Name><Number_of_Students>0</Number_of_Students></Group>`).join("") + "</Year>";
const lessons = (list) => list.map(([students, length], n) => `<Activity><Subject>Maths</Subject><Students>${students}</Students>
  <Duration>${length}</Duration><Total_Duration>${length}</Total_Duration><Id>${n + 1}</Id><Activity_Group_Id>0</Activity_Group_Id>
  <Active>true</Active><Comments></Comments></Activity>`).join("");
const file = (years, activities) => T.fet.read(T.fet.write(S.newSchool())
  .replace("<Students_List></Students_List>", `<Students_List>${years}</Students_List>`)
  .replace("<Activities_List></Activities_List>", `<Activities_List>${activities}</Activities_List>`));

test("a class that divides into groups is as full as its fullest group", () => {
  const school = file(year("SSS 2", ["Science", "Arts"]), lessons([["SSS 2", 10], ["Science", 3], ["Arts", 2]]));
  assert.deepStrictEqual(plain(school.classes.map((c) => c.name)), ["SSS 2"]);
  assert.strictEqual(S.periodsSet(school, school.classes[0]), 13);
  assert.strictEqual(S.coursesOf(school, school.classes[0]).length, 3);
});

test("the classes can also be a year's groups", () => {
  const school = file(year("JSS 1", ["JSS 1A", "JSS 1B"]), lessons([["JSS 1", 2], ["JSS 1A", 30], ["JSS 1B", 29]]));
  assert.deepStrictEqual(plain(school.classes.map((c) => c.name)), ["JSS 1A", "JSS 1B"]);
  assert.strictEqual(S.periodsSet(school, school.classes[0]), 32);
  S.removeClass(school, school.classes[0]);
  assert.strictEqual(S.periodsSet(school, school.classes[0]), 31);
  assert.doesNotMatch(T.fet.write(school), /JSS 1A/);
});

// Classes with every subject, and teachers who can each teach two of them.
function staffed(most) {
  const school = S.newSchool(), subjects = ["Maths", "English", "Science", "French"];
  subjects.forEach((name) => S.addSubject(school, name));
  for (let n = 0; n < 8; n += 1) {
    S.addTeacher(school, "Teacher " + n);
    Object.assign(school.teachers[n], { subjects: [subjects[n % 4], subjects[(n + 1) % 4]], most });
  }
  ["1A", "1B", "2A", "2B"].forEach((name) => {
    S.addClass(school, name);
    subjects.forEach((subject) => { S.addCourse(school, subject, [name], 9).extra = true; });
  });
  S.toggleSlot(school.blocked, "Friday", "8"); // 39 periods: 36 set, and 3 to fill
  return school;
}

test("sharing out gives every course a teacher who can teach it, fills the week, and is even", () => {
  const school = staffed(26);
  assert.strictEqual(W.status(school).started, false);
  W.shareOut(school, true);
  const now = W.status(school);
  assert.strictEqual(now.ready, true);
  school.courses.forEach((c) => assert.ok(school.teachers.find((t) => t.name === c.teachers[0]).subjects.includes(c.subject)));
  school.classes.forEach((item) => {
    assert.strictEqual(S.coursesOf(school, item).reduce((sum, c) => sum + S.periodsOf(c), 0), 39);
    assert.strictEqual(S.periodsSet(school, item), 36);
  });
  const loads = W.loads(school).map((l) => l.load); // 156 periods for 8 teachers, in courses of 9 and 10
  assert.ok(Math.max(...loads) <= 20 && Math.min(...loads) >= 18, loads.join());
  // It all comes back from the file, and the same school gets the same answer.
  assert.strictEqual(T.fet.write(again(school)), T.fet.write(school));
  assert.strictEqual(again(school).courses.filter((c) => c.added).length, 12);
  const other = staffed(26);
  W.shareOut(other, true);
  assert.strictEqual(T.fet.write(other), T.fet.write(school));
});

test("sharing out goes over the most periods only when it has to, and never more than it has to", () => {
  const school = S.newSchool();
  ["Maths", "French"].forEach((name) => S.addSubject(school, name));
  ["A", "B", "C"].forEach((name, n) => { S.addTeacher(school, name); Object.assign(school.teachers[n], { subjects: [n < 2 ? "Maths" : "French"], most: 20 }); });
  for (let n = 0; n < 7; n += 1) { S.addClass(school, "C" + n); S.addCourse(school, "Maths", ["C" + n], 6); }
  W.shareOut(school, false); // 42 periods for two people with 40
  const loads = W.loads(school);
  assert.deepStrictEqual(plain(loads.map((l) => l.load)).sort(), [0, 18, 24]);
  assert.strictEqual(W.suggest(school), null); // C can't teach Maths
  school.teachers[2].subjects.push("Maths");
  const tip = W.suggest(school);
  assert.strictEqual(tip.to.name, "C");
  W.choose(tip.course, tip.to.name);
  assert.strictEqual(W.status(school).over.length, 0);
});

test("locked courses, and ones that nobody else can teach, keep their teacher", () => {
  const school = staffed(26), course = school.courses[0];
  W.choose(course, "Teacher 2"); // who isn't marked for Maths
  W.shareOut(school, false);
  assert.deepStrictEqual(plain(course.teachers), ["Teacher 2"]);
  course.locked = false;
  W.shareOut(school, true);
  assert.deepStrictEqual(plain(course.teachers), ["Teacher 2"]);
  W.shareOut(school, false);
  assert.notDeepStrictEqual(plain(course.teachers), ["Teacher 2"]);
  const before = course.teachers[0];
  school.teachers.forEach((t) => { t.subjects = []; });
  W.shareOut(school, false);
  assert.deepStrictEqual(plain(course.teachers), [before]);
});

test("a teacher isn't given more than the periods they're at school in a shift", () => {
  const school = staffed(null);
  const [first] = school.teachers;
  school.days.slice(0, 4).forEach((day) => school.periods.forEach((p) => S.toggleSlot(first.away, day, p.name)));
  W.shareOut(school, false);
  assert.strictEqual(W.loads(school)[0].load, 0); // 7 periods left, and every course has 9
  assert.strictEqual(W.status(school).ready, true);
});

test("extra periods go when the week has no room for them, or the subject isn't extra any more", () => {
  const school = staffed(26), [item] = school.classes;
  W.shareOut(school, true);
  const added = () => S.coursesOf(school, item).filter((c) => c.added);
  S.setPeriods(school, added()[0], 10);
  S.settle(school);
  assert.strictEqual(added().length, 2);
  assert.strictEqual(S.ownPeriods(added()[0]) + 1, S.periodsOf(added()[0]));
  S.setExtra(school, added()[0], false);
  assert.strictEqual(added().length, 1);
  assert.strictEqual(W.status(school).waiting, 1);
});

test("a file that says nothing about what teachers can teach: it's what they teach now", () => {
  const school = staffed(26);
  W.shareOut(school, true);
  school.teachers.forEach((t) => { t.subjects = []; });
  const back = again(school);
  assert.ok(back.teachers.every((t) => t.subjects.length && t.subjects.length < 3));
  assert.strictEqual(W.status(back).none.length, 0);
});

// Puts every lesson of a school in the first place that's free for its class and teacher.
function anywhere(school) {
  const at = {}, busy = new Set();
  school.timetable = { made: "2026-12-22", at };
  school.courses.forEach((course) => course.lessons.forEach((lesson) => {
    for (const day of school.days) {
      for (const period of school.periods) {
        const key = S.slot(day, period.name), who = course.classes.concat(course.teachers).map((name) => name + key);
        if (S.has(school.blocked, key) || who.some((w) => busy.has(w))) continue;
        who.forEach((w) => busy.add(w));
        at[lesson.id] = key;
        return;
      }
    }
  }));
}

test("the checker finds what's wrong with a timetable, and nothing else", () => {
  const school = staffed(26);
  school.courses.forEach((course, n) => { S.setPeriods(school, course, 2); course.teachers = ["Teacher " + n % 8]; });
  anywhere(school);
  assert.deepStrictEqual(plain(T.check.problems(school)), []);
  const keys = () => plain(T.check.problems(school).map((p) => p.key)).sort();
  const [first, second] = school.courses, at = school.timetable.at, was = at[first.lessons[0].id];
  at[first.lessons[0].id] = at[second.lessons[0].id]; // the same class
  assert.ok(keys().length > 0 && keys().every((key) => key === "check.clash"));
  at[first.lessons[0].id] = S.slot("Friday", "8"); // blocked
  assert.deepStrictEqual(keys(), ["check.blocked"]);
  at[first.lessons[0].id] = was;
  S.toggleSlot(school.teachers[0].away, ...was.split("\n"));
  assert.ok(keys().includes("check.away"));
  school.teachers[0].away = {};
  S.addTeacher(school, "New");
  S.setPeriods(school, first, 3); // a new lesson has no place, and never an old lesson's
  assert.deepStrictEqual(plain(T.check.problems(school)), [{ key: "check.missing", values: { n: 1, subject: "Maths", name: ["1A"] } }]);
  S.setPeriods(school, first, 2);
  first.lessons[1].length = 2;
  at[first.lessons[1].id] = S.slot("Monday", "8");
  assert.ok(keys().includes("check.end"));
});

test("a timetable and the everyday rules come back from a file, and never pile up", () => {
  const school = staffed(26);
  school.teachers.forEach((teacher, n) => { teacher.row = ["wanted", "never", "either"][n % 3]; });
  W.shareOut(school, true);
  anywhere(school);
  school.courses[3].lessons[0].length = 2;
  const file = T.fet.write(school, { rules: true }), back = T.fet.read(file);
  for (const name of ["MinDaysBetweenActivities", "MinGapsBetweenActivities", "ActivitiesPreferredStartingTimes"]) assert.match(file, new RegExp("<Constraint" + name + ">"));
  assert.strictEqual(back.kept.time.length, 0);
  assert.strictEqual(T.fet.write(back, { rules: true }), file);
  assert.deepStrictEqual(plain(back.timetable), plain(school.timetable));
  assert.doesNotMatch(T.fet.write(school), /MinDaysBetweenActivities/); // the browser's copy stays small
});

test("a file FET saved with its timetable opens with it", () => {
  const school = sample();
  school.courses.forEach((course) => { course.teachers = ["Mr Kamara"]; });
  const place = (locked) => school.courses.flatMap((course) => course.lessons).map((lesson, n) =>
    `<ConstraintActivityPreferredStartingTime><Weight_Percentage>100</Weight_Percentage><Activity_Id>${lesson.id}</Activity_Id><Day>${school.days[n % 5]}</Day><Hour>${1 + n % 8}</Hour><Permanently_Locked>${locked}</Permanently_Locked><Active>true</Active><Comments></Comments></ConstraintActivityPreferredStartingTime>`).join("");
  const mixed = T.fet.read(T.fet.write(school).replace("</Time_Constraints_List>", place(false).replace(">false<", ">true<") + "</Time_Constraints_List>"));
  assert.strictEqual(Object.keys(mixed.timetable.at).length, 11); // one was a rule, and stays one
  assert.strictEqual(mixed.kept.time.length, 1);
  const open = (locked) => T.fet.read(T.fet.write(school).replace("</Time_Constraints_List>", place(locked) + "</Time_Constraints_List>"));
  assert.strictEqual(Object.keys(open(false).timetable.at).length, 11);
  assert.strictEqual(open(false).kept.time.length, 0);
  assert.strictEqual(open(true).timetable, null); // locked times are rules
  assert.strictEqual(open(true).kept.time.length, 11);
});

test("what has to be put right before making a timetable", () => {
  const school = staffed(26), keys = () => plain(T.solve.before(school).map((p) => p.key));
  assert.deepStrictEqual(keys(), ["make.noTeacher"]);
  W.shareOut(school, true);
  assert.deepStrictEqual(keys(), []);
  school.days.slice(0, 4).forEach((day) => school.periods.forEach((p) => S.toggleSlot(school.teachers[0].away, day, p.name)));
  assert.deepStrictEqual(keys(), ["make.busy"]);
  school.teachers[0].away = {};
  addRule(school, "room", { subject: "Maths", room: "Lab" }); // 4 classes with 9 or 10 each
  school.courses.filter((c) => c.subject === "Maths").forEach((c) => S.setAdded(school, c, false));
  assert.deepStrictEqual(keys(), []); // 36 of 39
  school.courses.filter((c) => c.subject === "Maths").forEach((c) => S.setAdded(school, c, true));
  assert.deepStrictEqual(keys(), ["make.room"]); // 40 of 39
  school.rules = [];
  school.sameEveryDay = true;
  assert.deepStrictEqual(keys(), []); // 9 and 10 both divide
  S.setPeriods(school, school.courses[0], 5);
  S.setAdded(school, school.courses[0], true); // 6 don't
  assert.deepStrictEqual(keys(), ["make.uneven"]);
  // 39 periods: 7 that are open for 5 days, and 1 for 4.
  assert.deepStrictEqual(plain([5, 9, 10, 6].map((n) => { S.setPeriods(school, school.courses[0], n); S.setAdded(school, school.courses[0], false); return T.solve.parts(school, school.courses[0]); })),
    [[5], [4, 5], [5, 5], null]);
});

const Q = T.sentences;
function addRule(school, kind, values, weight) {
  const rule = Q.start(school, kind);
  Object.assign(rule.values, values);
  rule.weight = weight || 100;
  assert.strictEqual(Q.problem(school, rule), null);
  Q.add(school, rule);
  Q.applyDoubles(school);
  return rule;
}
const doubles = (course) => course.lessons.filter((lesson) => lesson.length === 2).length;

test("double periods follow the rules, and one class can differ", () => {
  const school = staffed(26), of = (name) => S.courseFor(school, name, "Maths");
  W.shareOut(school, true);
  const all = addRule(school, "doubles", { subject: "Maths", count: "2" });
  addRule(school, "noDouble", { subject: "Maths", group: "2B" });
  assert.deepStrictEqual(plain(["1A", "1B", "2B"].map((name) => doubles(of(name)))), [2, 2, 0]);
  school.classes.forEach((item) => assert.strictEqual(S.ownPeriods(of(item.name)), 9)); // the same periods as before
  S.setPeriods(school, of("1A"), 3);
  Q.applyDoubles(school);
  assert.strictEqual(doubles(of("1A")), 1); // as many as fit
  assert.strictEqual(S.ownPeriods(of("1A")), 3);
  Q.remove(school, all);
  assert.strictEqual(doubles(of("1B")), 0);
  assert.strictEqual(S.ownPeriods(of("1B")), 9);
});

test("rules come back from a file, change names, and go with what they're about", () => {
  const school = staffed(26);
  W.shareOut(school, true);
  addRule(school, "follow", { teacher: "Teacher 1", subject: "English", second: "Science" }, 80);
  addRule(school, "room", { subject: "Science", room: "Lab & store" });
  addRule(school, "fixed", { subject: "French", day: "Friday", period: "7", group: "2A" });
  addRule(school, "ends", { subject: "Maths", end: "last" }, 95);
  addRule(school, "ends", { subject: "Maths", end: "last" }, 95); // the same rule twice is one rule
  assert.strictEqual(school.rules.length, 4);
  const file = T.fet.write(school, { rules: true }), back = T.fet.read(file);
  assert.deepStrictEqual(plain(back.rules), plain(school.rules));
  assert.strictEqual(back.kept.time.length + back.kept.space.length, 0);
  assert.strictEqual(T.fet.write(back, { rules: true }), file);
  assert.deepStrictEqual(plain(Q.rooms(back)), ["Lab & store"]);
  S.renameSubject(school, school.subjects[2], "Basic science");
  S.renameTeacher(school, school.teachers[1], "Ms Sesay");
  assert.deepStrictEqual(plain(school.rules[0].values), { teacher: "Ms Sesay", subject: "English", second: "Basic science" });
  assert.strictEqual(S.countKept(school, "Subject", ["Basic science"]), 2);
  S.removeSubject(school, school.subjects[2]);
  S.removePeriod(school, 0); // period 8: no rule is about it
  S.removePeriod(school, 0); // period 7
  assert.deepStrictEqual(plain(school.rules.map((rule) => rule.kind)), ["ends"]);
});

test("the checker says when a timetable breaks a rule", () => {
  const school = staffed(26);
  school.courses.forEach((course, n) => { S.setPeriods(school, course, 1); course.teachers = ["Teacher " + n % 8]; });
  const [maths, english] = school.courses, at = {};
  school.timetable = { made: "", at };
  school.courses.forEach((course, n) => { at[course.lessons[0].id] = S.slot(school.days[n % 5], String(1 + (n % 7))); });
  const broken = (kind, values, places) => {
    school.rules = [];
    const was = Object.assign({}, at);
    Object.assign(at, places);
    const n = Q.broken(school, addRule(school, kind, values));
    Object.assign(at, was);
    return n;
  };
  const m = maths.lessons[0].id, e = english.lessons[0].id;
  assert.strictEqual(broken("ends", { subject: "Maths", end: "first", group: "1A" }, { [m]: S.slot("Monday", "1") }), 1);
  assert.strictEqual(broken("ends", { subject: "Maths", end: "last", group: "1A" }, { [m]: S.slot("Friday", "7") }), 1); // 8 is off
  assert.strictEqual(broken("ends", { subject: "Maths", end: "last", group: "1A" }, { [m]: S.slot("Monday", "7") }), 0);
  assert.strictEqual(broken("breakSide", { subject: "Maths", side: "before", group: "1A" }, { [m]: S.slot("Monday", "5") }), 1);
  assert.strictEqual(broken("breakSide", { subject: "Maths", side: "before", group: "1A" }, { [m]: S.slot("Monday", "4") }), 0);
  assert.strictEqual(broken("fixed", { subject: "Maths", day: "Monday", period: "3", group: "1A" }, { [m]: S.slot("Monday", "4") }), 1);
  maths.teachers = english.teachers = ["Teacher 0"];
  const two = (a, b) => ({ [m]: S.slot("Monday", a), [e]: S.slot("Monday", b) });
  assert.strictEqual(broken("follow", { subject: "Maths", second: "English" }, two("1", "3")), 1);
  assert.strictEqual(broken("follow", { subject: "Maths", second: "English" }, two("3", "2")), 0);
  assert.strictEqual(broken("inRow", { teacher: "Teacher 0", most: "1" }, two("6", "7")), 1);
  assert.strictEqual(broken("perDay", { teacher: "Teacher 0", most: "1" }, two("1", "7")), 1);
  assert.strictEqual(broken("weekDays", { teacher: "Teacher 0", most: "1" }, two("1", "7")), 1); // and a third lesson
  assert.strictEqual(broken("gaps", { teacher: "Teacher 0", most: "4" }, two("1", "7")), 1);
  assert.strictEqual(broken("gaps", { teacher: "Teacher 0", most: "5" }, two("1", "7")), 0);
  assert.strictEqual(broken("room", { subject: "Maths", room: "Lab" }, {}), 0);
});

test("files that can't be opened say why", () => {
  const why = (text) => { try { T.fet.read(text); } catch (error) { return error.key; } return "opened"; };
  assert.strictEqual(why("hello"), "open.broken");
  assert.strictEqual(why("<html></html>"), "open.notFet");
  assert.strictEqual(why(T.fet.write(sample()).slice(0, 900)), "open.broken");
  assert.strictEqual(why(T.fet.write(sample()).replace("Official", "Terms")), "open.mode");
});

test("the page's code works in browsers from 2019, and every word exists", () => {
  const app = path.join(__dirname, "..", "app"), read = (name) => fs.readFileSync(path.join(app, name), "utf8");
  const words = JSON.parse(read("lang/en.json")), used = new Set();
  for (const name of ["xml", "school", "fet", "who", "sentences", "rules", "check", "solve", "ui", "engine", "device", "pages"]) {
    const code = read(`js/${name}.js`);
    assert.doesNotMatch(code, /\?\.[a-zA-Z_([]|\?\?|\.replaceAll\(|\.flat\(|\.flatMap\(|\.at\(|Object\.fromEntries|\|\|=/, name);
    for (const found of code.matchAll(/"((?:app|save|start|open|count|list|week|grid|subjects?|teachers?|class|classes|join|copy|name|ask|who|device|share|table|make|check|print|rules)\.[a-zA-Z]+)"/g)) used.add(found[1]);
  }
  assert.doesNotMatch(read("style.css"), /[;{\s]gap:|aspect-ratio:|inset:/);
  assert.deepStrictEqual([...used].filter((key) => !(key in words)), []);
});
