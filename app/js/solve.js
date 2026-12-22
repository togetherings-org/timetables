// Making a timetable: getting a school ready for the engine, and putting the engine's answer in the school. No page, and
// no engine here: see engine.js.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const S = T.school;

  // What has to be put right first: [{ key, values, page }]. The engine can't make a timetable with any of these.
  function before(school) {
    const found = [], add = (key, values, page) => found.push({ key, values, page });
    if (!school.courses.length) { add("make.empty", {}, "#/classes"); return found; }
    const none = school.courses.filter((course) => !course.teachers.length).length;
    if (none) add("make.noTeacher", { n: none }, "#/who");
    school.classes.forEach((item, n) => {
      const over = S.fullness(school, item).over;
      if (over) add("make.full", { name: [item.name], n: over }, "#/class/" + n);
    });
    // More periods than they're at school, whatever their own most is.
    T.who.loads(school).forEach((load, n) => {
      const over = T.who.tooBusy(school, load.teacher);
      if (over) add("make.busy", { name: [load.teacher.name], n: over }, "#/teacher/" + n);
    });
    // A room that more lessons need than it has periods.
    const rooms = {};
    T.sentences.used(school).filter((rule) => rule.kind === "room" && rule.weight === 100).forEach((rule) => {
      const name = S.tidy(rule.values.room);
      rooms[name] = (rooms[name] || 0) + school.courses.filter((c) => c.subject === rule.values.subject).reduce((sum, c) => sum + S.periodsOf(c), 0);
    });
    const open = S.weekLength(school, 0) + (school.twoShifts ? S.weekLength(school, 1) : 0);
    Object.keys(rooms).forEach((name) => { if (rooms[name] > open) add("make.room", { room: name, n: rooms[name], all: open }, "#/rules"); });
    if (school.sameEveryDay && !found.length) {
      school.courses.forEach((course) => {
        if (parts(school, course)) return;
        const n = school.classes.findIndex((item) => S.coursesOf(school, item).indexOf(course) >= 0);
        add("make.uneven", { subject: course.subject, name: course.classes, n: S.periodsOf(course), sizes: sizesOf(openDays(school, shiftOf(school, course))) }, "#/class/" + Math.max(0, n));
      });
    }
    return found;
  }

  // ---- The same timetable every day. FET gets a school with a single day, where a lesson stands for the same period on
  // every day of the week.

  // On how many days each period of a shift is open: { "1": 5, "8": 4 }.
  function openDays(school, shift) {
    const open = {};
    S.inShift(school, shift).forEach((period) => {
      open[period.name] = school.days.filter((day) => !S.has(school.blocked, S.slot(day, period.name))).length;
    });
    return open;
  }

  const sizesOf = (open) => Object.keys(open).map((name) => open[name]).filter((n, i, list) => n > 0 && list.indexOf(n) === i).sort((a, b) => b - a);

  const shiftOf = (school, course) => {
    const item = school.classes.find((c) => S.coursesOf(school, c).indexOf(course) >= 0);
    return item ? item.shift : 0;
  };

  // Divides a course's periods into whole weeks of one period: 9 is [5, 4] when a period is off on Friday. null: it
  // doesn't divide.
  function parts(school, course) {
    const open = openDays(school, shiftOf(school, course)), total = S.periodsOf(course);
    const sizes = sizesOf(open);
    const best = [[]];
    for (let n = 1; n <= total; n += 1) {
      best[n] = null;
      sizes.forEach((size) => {
        const less = size <= n ? best[n - size] : null;
        if (less && (!best[n] || less.length + 1 < best[n].length)) best[n] = less.concat(size);
      });
    }
    return best[total];
  }

  function oneDay(school) {
    const DAY = "Every day", { make } = T.xml, one = S.newSchool();
    Object.assign(one, { name: school.name, days: [DAY], periods: school.periods, twoShifts: school.twoShifts, breaks: school.breaks,
      subjects: school.subjects, years: school.years, classes: school.classes });
    one.kept.other = school.kept.other;
    one.kept.space = school.kept.space.filter((e) => !T.xml.first(e, "Activity_Id"));
    const isOpen = (day, name) => !S.has(school.blocked, S.slot(day, name));
    school.periods.forEach((period) => {
      if (!school.days.some((day) => isOpen(day, period.name))) one.blocked[S.slot(DAY, period.name)] = true;
    });
    one.teachers = school.teachers.map((teacher) => {
      const away = {};
      school.periods.forEach((period) => {
        if (school.days.some((day) => isOpen(day, period.name) && S.has(teacher.away, S.slot(day, period.name)))) away[S.slot(DAY, period.name)] = true;
      });
      return Object.assign({}, teacher, { away, rest: [] });
    });
    const from = [], limits = [];
    let id = 0;
    school.courses.forEach((course) => {
      const open = openDays(school, shiftOf(school, course));
      const lessons = parts(school, course).map((size) => {
        id += 1;
        from[id] = course;
        const slots = Object.keys(open).filter((name) => open[name] === size);
        if (slots.length < Object.keys(open).length) {
          limits.push(T.rules.rule("ConstraintActivityPreferredStartingTimes", [make("Activity_Id", id), make("Number_of_Preferred_Starting_Times", slots.length)]
            .concat(slots.map((name) => make("Preferred_Starting_Time", [make("Day", DAY), make("Hour", name)])))));
        }
        return { id, length: 1, group: 0, rest: [] };
      });
      one.courses.push(Object.assign({}, course, { lessons, extra: false, added: false, locked: false }));
    });
    one.kept.time = limits;
    one.rules = T.sentences.used(school);
    const finish = (at) => {
      const places = {}, next = {};
      Object.keys(at).map(Number).sort((a, b) => a - b).forEach((number) => {
        const course = from[number], n = school.courses.indexOf(course), period = at[number].split("\n")[1];
        school.days.filter((day) => isOpen(day, period)).forEach((day) => {
          next[n] = next[n] || 0;
          places[course.lessons[next[n]].id] = S.slot(day, period);
          next[n] += 1;
        });
      });
      return places;
    };
    return { fet: T.fet.write(one, { plain: true, rules: true }), lessons: id, finish };
  }

  // ---- For the engine

  // { fet: the file for the engine, lessons: how many it places, finish(places) }: finish gives the places of the
  // school's own lessons.
  function prepare(school) {
    if (school.sameEveryDay) {
      S.splitDoubles(school); // a double would need the period after it on every day
      return oneDay(school);
    }
    return { fet: T.fet.write(school, { rules: true }), lessons: school.courses.reduce((sum, c) => sum + c.lessons.length, 0), finish: (at) => at };
  }

  // The engine's answer (FET's XML) as { lesson id: slot }.
  function places(activities) {
    const { parse, all, textOf } = T.xml, at = {};
    all(parse(activities), "Activity").forEach((e) => {
      const day = textOf(e, "Day"), hour = textOf(e, "Hour");
      if (day && hour) at[textOf(e, "Id")] = S.slot(day, hour);
    });
    return at;
  }

  const today = () => { const d = new Date(), two = (n) => (n < 10 ? "0" : "") + n; return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()); };

  function use(school, at) {
    const known = {};
    school.courses.forEach((course) => course.lessons.forEach((lesson) => { if (S.has(at, lesson.id)) known[lesson.id] = at[lesson.id]; }));
    school.timetable = { made: today(), at: known };
  }

  T.solve = { before, prepare, places, use, parts };
})(Timetables);
