// The rules this page adds for FET when it makes a timetable: a subject's lessons on different days, no double across a
// break, two periods in a row (each teacher's own wish), and no holes in a class's day.
//
// They're in the files people save too, so FET makes the same kind of timetable. When such a file is opened again, the
// same rules are worked out again and taken away, so they never pile up or count as FET rules this page doesn't know.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { make, all } = T.xml;
  const S = T.school;

  const rule = (name, inside, weight) =>
    make(name, [make("Weight_Percentage", weight === undefined ? 100 : weight)].concat(inside, [make("Active", "true"), make("Comments", "")]));
  const ids = (list) => [make("Number_of_Activities", list.length)].concat(list.map((id) => make("Activity_Id", id)));
  const idsOf = (course) => course.lessons.map((lesson) => lesson.id);

  // Lessons of one length may only start at these times: [[day, period]].
  function startTimes(length, slots, weight) {
    return rule("ConstraintActivitiesPreferredStartingTimes", [make("Teacher", ""), make("Students", ""), make("Subject", ""),
      make("Activity_Tag", ""), make("Duration", length), make("Number_of_Preferred_Starting_Times", slots.length)]
      .concat(slots.map((s) => make("Preferred_Starting_Time", [make("Day", s[0]), make("Hour", s[1])]))), weight);
  }

  // The times when a lesson this long fits without crossing a break, the end of the day, or the other shift.
  function startsWithoutBreak(school, length) {
    const slots = [];
    school.days.forEach((day) => school.periods.forEach((period, n) => {
      for (let k = 0; k < length; k += 1) {
        const at = school.periods[n + k];
        if (!at || at.shift !== period.shift || S.has(school.blocked, S.slot(day, at.name))) return;
        if (k < length - 1 && S.has(school.breaks, at.name)) return;
      }
      slots.push([day, period.name]);
    }));
    return slots;
  }

  // A teacher's courses in each class: [{ teacher, courses }], one entry for each teacher and class.
  function together(school) {
    const found = [];
    school.teachers.forEach((teacher) => {
      if (teacher.row === "either") return;
      const mine = school.courses.filter((course) => course.teachers.indexOf(teacher.name) >= 0), classes = {};
      mine.forEach((course) => course.classes.forEach((name) => { (classes[name] = classes[name] || []).push(course); }));
      Object.keys(classes).forEach((name) => found.push({ teacher, courses: classes[name] }));
    });
    return found;
  }

  // Our rules for FET: { time: [elements], space: [elements] }.
  function build(school) {
    const time = [], known = {};
    // A file from FET may already say which lessons go on different days.
    school.kept.time.forEach((e) => {
      if (e.name === "ConstraintMinDaysBetweenActivities") all(e, "Activity_Id").forEach((id) => { known[id.text] = true; });
    });
    const never = {};
    school.teachers.forEach((teacher) => { if (teacher.row === "never") never[teacher.name] = true; });
    school.courses.forEach((course) => {
      if (course.lessons.length < 2 || course.lessons.some((lesson) => S.has(known, String(lesson.id)))) return;
      // When it can't be helped (six lessons in five days), the two on one day are in a row, unless that isn't allowed.
      const row = !course.teachers.some((name) => S.has(never, name)) && !T.sentences.apart(school, course);
      const lessons = idsOf(course), days = school.days.length;
      // With far more lessons than days, each five (or so) go on different days, which spreads them all evenly.
      const size = lessons.length > 1.5 * days ? days : lessons.length;
      for (let n = 0; n < lessons.length; n += size) {
        const some = lessons.slice(n, n + size);
        if (some.length > 1) {
          time.push(rule("ConstraintMinDaysBetweenActivities", [make("Consecutive_If_Same_Day", row ? "true" : "false")]
            .concat(ids(some), [make("MinDays", 1)]), 95));
        }
      }
    });
    const lengths = {};
    school.courses.forEach((course) => course.lessons.forEach((lesson) => { lengths[lesson.length] = true; }));
    Object.keys(lengths).map(Number).filter((length) => length > 1).forEach((length) => {
      if (Object.keys(school.breaks).length) time.push(startTimes(length, startsWithoutBreak(school, length)));
    });

    const done = {};
    together(school).forEach((pair) => {
      if (pair.teacher.row === "never") {
        const lessons = pair.courses.reduce((list, course) => list.concat(idsOf(course)), []);
        const key = "never " + lessons.join();
        if (lessons.length < 2 || S.has(done, key)) return;
        done[key] = true;
        time.push(rule("ConstraintMinGapsBetweenActivities", ids(lessons).concat(make("MinGaps", 1))));
      } else {
        // The two subjects with the most lessons: each lesson of one beside a lesson of the other.
        const two = pair.courses.slice().sort((a, b) => b.lessons.length - a.lessons.length).slice(0, 2);
        if (two.length < 2) return;
        two[1].lessons.forEach((lesson, n) => {
          const key = "wanted " + two[0].lessons[n].id + " " + lesson.id;
          if (S.has(done, key)) return;
          done[key] = true;
          time.push(rule("ConstraintTwoActivitiesGrouped", [make("First_Activity_Id", two[0].lessons[n].id), make("Second_Activity_Id", lesson.id)], 60));
        });
      }
    });

    const theirs = T.sentences.build(school);
    // A class with empty periods has them at the end of the day.
    school.classes.forEach((item) => {
      if (T.who.stillEmpty(school, item) < 1) return;
      time.push(rule("ConstraintStudentsSetMaxGapsPerWeek", [make("Max_Gaps", 0), make("Students", item.name)]));
      time.push(rule("ConstraintStudentsSetEarlyMaxBeginningsAtSecondHour", [make("Max_Beginnings_At_Second_Hour", 0), make("Students", item.name)]));
    });
    return { time: time.concat(theirs.time), space: theirs.space };
  }

  // One rule as plain text, whatever program wrote it.
  function sign(element) {
    if (!element.children.length) {
      const text = element.text || "";
      return element.name + "=" + (text !== "" && !isNaN(text) ? Number(text) : text);
    }
    return element.name + "(" + element.children.map(sign).join(";") + ")";
  }

  // Takes away the rules of build() from the ones a file came with.
  function takeAway(school) {
    // Without the file's rules: build() leaves out what they already say.
    const ours = {}, built = build(Object.assign({}, school, { kept: Object.assign({}, school.kept, { time: [] }) }));
    built.time.concat(built.space).forEach((e) => { const key = sign(e); ours[key] = (ours[key] || 0) + 1; });
    const keep = (e) => {
      const key = sign(e);
      if (!ours[key]) return true;
      ours[key] -= 1;
      return false;
    };
    school.kept.time = school.kept.time.filter(keep);
    school.kept.space = school.kept.space.filter(keep);
  }

  T.rules = { build, takeAway, rule, ids };
})(Timetables);
