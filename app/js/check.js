// Looks at a timetable without FET: what each class and teacher has in every period, and what's wrong with it, for example
// after someone changes the school. school.timetable is { made: "2026-12-22", at: { lesson id: slot } }.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const S = T.school;

  // Every lesson with its place: [{ course, lesson, day, period (its place in school.periods), slots }]. slots has one key
  // for each period of the lesson, or null for one after the end of the day. day is null when the lesson has no place.
  function lessons(school) {
    const at = school.timetable ? school.timetable.at : {}, order = {}, list = [];
    school.periods.forEach((period, n) => { order[period.name] = n; });
    school.courses.forEach((course) => course.lessons.forEach((lesson) => {
      const place = S.has(at, lesson.id) ? at[lesson.id].split("\n") : null;
      if (!place || school.days.indexOf(place[0]) < 0 || !S.has(order, place[1])) {
        list.push({ course, lesson, day: null, period: -1, slots: [] });
        return;
      }
      const first = order[place[1]], shift = school.periods[first].shift, slots = [];
      for (let k = 0; k < lesson.length; k += 1) {
        const period = school.periods[first + k];
        slots.push(period && period.shift === shift ? S.slot(place[0], period.name) : null);
      }
      list.push({ course, lesson, day: place[0], period: first, slots });
    }));
    return list;
  }

  // What a class has in each period: { slot: [{ course, lesson, part (1 for the second half of a double...) }] }.
  function classWeek(school, item) {
    const courses = S.coursesOf(school, item), week = {};
    lessons(school).forEach((l) => {
      if (courses.indexOf(l.course) >= 0) l.slots.forEach((key, part) => { if (key) (week[key] = week[key] || []).push({ course: l.course, lesson: l.lesson, part }); });
    });
    return week;
  }

  function teacherWeek(school, teacher) {
    const week = {};
    lessons(school).forEach((l) => {
      if (l.course.teachers.indexOf(teacher.name) >= 0) l.slots.forEach((key, part) => { if (key) (week[key] = week[key] || []).push({ course: l.course, lesson: l.lesson, part }); });
    });
    return week;
  }

  // The smallest sets of students in each set: a class with two groups is busy when either is.
  function smallest(school) {
    const map = S.containers(school), found = {};
    const names = Object.keys(map);
    const leaves = names.filter((name) => !names.some((other) => other !== name && S.has(map[other], name)));
    leaves.forEach((leaf) => Object.keys(map[leaf]).forEach((name) => { (found[name] = found[name] || []).push(leaf); }));
    return found;
  }

  // What's wrong: [{ key (in lang/), values }]. Empty when the timetable can be used as it is.
  function problems(school) {
    const found = [], add = (key, values) => found.push({ key, values }), all = lessons(school);
    const of = (course) => ({ subject: course.subject, name: course.classes });
    const words = (key) => { const parts = key.split("\n"); return { day: parts[0], period: parts[1] }; };
    const missing = [];
    all.forEach((l) => {
      if (l.day !== null) return;
      const known = missing.find((m) => m.course === l.course);
      if (known) known.n += l.lesson.length; else missing.push({ course: l.course, n: l.lesson.length });
    });
    missing.forEach((m) => add("check.missing", Object.assign({ n: m.n }, of(m.course))));

    const away = {}, shifts = {}, leaves = smallest(school), busy = {};
    school.teachers.forEach((teacher) => { away[teacher.name] = teacher.away; });
    school.classes.forEach((item) => (leaves[item.name] || []).forEach((leaf) => { shifts[leaf] = item.shift; }));
    const shiftOf = {};
    school.periods.forEach((period) => { shiftOf[period.name] = period.shift; });
    all.forEach((l) => l.slots.forEach((key) => {
      if (!key) { add("check.end", Object.assign({ day: l.day }, of(l.course))); return; }
      const where = words(key);
      if (S.has(school.blocked, key)) add("check.blocked", Object.assign(where, of(l.course)));
      l.course.teachers.forEach((name) => {
        if (S.has(away, name) && S.has(away[name], key)) add("check.away", Object.assign({ teacher: name }, where, of(l.course)));
        const who = "teacher\n" + name + "\n" + key;
        (busy[who] = busy[who] || []).push(l.course);
      });
      const sets = {};
      l.course.classes.forEach((name) => (leaves[name] || [name]).forEach((leaf) => { sets[leaf] = true; }));
      Object.keys(sets).forEach((leaf) => {
        const who = "class\n" + leaf + "\n" + key;
        (busy[who] = busy[who] || []).push(l.course);
      });
      if (school.twoShifts && Object.keys(sets).some((leaf) => S.has(shifts, leaf) && shifts[leaf] !== shiftOf[where.period])) {
        add("check.shift", Object.assign(where, of(l.course)));
      }
    }));
    Object.keys(busy).forEach((who) => {
      if (busy[who].length < 2) return;
      const parts = who.split("\n");
      add("check.clash", { who: parts[1], n: busy[who].length, day: parts[2], period: parts[3] });
    });
    T.sentences.used(school).forEach((rule) => {
      const n = rule.weight === 100 ? T.sentences.broken(school, rule) : 0;
      if (n) add("check.rule", { rule, n });
    });
    school.teachers.filter((teacher) => teacher.row === "never").forEach((teacher) => {
      const n = inRow(school, teacher);
      if (n) add("check.row", { teacher: teacher.name, n });
    });
    return found;
  }

  // How often a teacher has two lessons in a row with one class.
  function inRow(school, teacher) {
    const mine = lessons(school).filter((l) => l.day !== null && l.course.teachers.indexOf(teacher.name) >= 0);
    return mine.filter((a) => mine.some((b) => b.day === a.day && b.period === a.period + a.lesson.length &&
      b.course.classes.some((name) => a.course.classes.indexOf(name) >= 0))).length;
  }

  // Things that are allowed, but worth knowing: [{ key, values }]. Nothing about what can't be helped, like six lessons in
  // five days.
  function notes(school) {
    const found = [], days = {};
    lessons(school).forEach((l) => {
      if (l.day === null || l.course.lessons.length > school.days.length) return;
      const key = school.courses.indexOf(l.course) + "\n" + l.day;
      (days[key] = days[key] || []).push(l);
    });
    Object.keys(days).forEach((key) => {
      const list = days[key].sort((a, b) => a.period - b.period);
      if (list.length > 1) {
        const apart = list.some((l, n) => n > 0 && l.period !== list[n - 1].period + list[n - 1].lesson.length);
        if (apart) found.push({ key: "check.twice", values: { subject: list[0].course.subject, name: list[0].course.classes, day: list[0].day } });
      }
    });
    T.sentences.used(school).forEach((rule) => {
      const n = rule.weight < 100 ? T.sentences.broken(school, rule) : 0;
      if (n) found.unshift({ key: "check.wish", values: { rule, n } });
    });
    return found;
  }

  T.check = { lessons, classWeek, teacherWeek, problems, notes };
})(Timetables);
