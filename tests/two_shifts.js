// Prints a .fet file made only with what the page does: two shifts, joined classes, a teacher who's away, and the classes
// shared out between the teachers, with extra periods that fill the week.
"use strict";
const T = require("./load_app.js");
const S = T.school;

const school = S.newSchool(), subjects = ["Maths", "English", "Science", "French", "Sports"];
subjects.forEach((name) => { S.addSubject(school, name); S.addTeacher(school, name + " teacher"); });
S.setTwoShifts(school, true);
["A", "B", "C", "D"].forEach((name, n) => { S.addClass(school, name); school.classes[n].shift = n < 2 ? 0 : 1; });
[["A", "B"], ["C", "D"]].forEach((pair) => {
  S.addCourse(school, "Sports", pair, 3);
  pair.forEach((name) => subjects.slice(0, 4).forEach((subject) => S.addCourse(school, subject, [name], 8).extra = true));
});
["7", "8", "Afternoon 7", "Afternoon 8"].forEach((period) => S.toggleSlot(school.blocked, "Friday", period));
["1", "2", "3", "Afternoon 1"].forEach((period) => S.toggleSlot(school.teachers[0].away, "Monday", period));
school.teachers.forEach((teacher, n) => { teacher.subjects = [subjects[n], subjects[(n + 1) % 5]]; teacher.most = 32; });
T.who.shareOut(school, true);
if (!T.who.status(school).ready) throw new Error("Not everything was shared out");
process.stdout.write(T.fet.write(school));
