// The school and its .fet files: node --test tests/test_app.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const test = require("node:test");
const T = require("./load_app.js");
const S = T.school;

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
  for (const name of ["xml", "school", "fet", "ui", "pages"]) {
    const code = read(`js/${name}.js`);
    assert.doesNotMatch(code, /\?\.[a-zA-Z_([]|\?\?|\.replaceAll\(|\.flat\(|\.flatMap\(|\.at\(|Object\.fromEntries|\|\|=/, name);
    for (const found of code.matchAll(/"((?:app|save|start|open|count|list|week|grid|subjects?|teachers?|class|classes|join|copy|name|ask)\.[a-zA-Z]+)"/g)) used.add(found[1]);
  }
  assert.doesNotMatch(read("style.css"), /[;{\s]gap:|aspect-ratio:|inset:/);
  assert.deepStrictEqual([...used].filter((key) => !(key in words)), []);
});
