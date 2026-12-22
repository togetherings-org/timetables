// The rules people add, as sentences with blanks: what each one means for FET, and how often a timetable breaks it.
//
// school.rules = [{ kind, values: { subject: "Maths", group: "", ... }, weight }]. "" is every teacher or every class.
// weight: 100 (must be kept), or 95, 80, or 50 (kept if possible). The words are in lang/: "rule.<kind>", with a blank for
// each value. rules.js puts what build() gives in the file for FET.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { make, all, textOf } = T.xml;
  const S = T.school;

  // blanks: what each one starts with, or null for the first name in the list. must: it can't be "if possible".
  // daily: it still means something when every day is the same.
  const KINDS = {
    doubles: { blanks: { subject: null, count: "1", group: "" }, must: true },
    noDouble: { blanks: { subject: null, group: "" }, daily: true },
    follow: { blanks: { teacher: "", subject: null, second: null }, daily: true },
    inRow: { blanks: { teacher: "", most: "4" }, daily: true },
    perDay: { blanks: { teacher: "", most: "6" }, must: true, daily: true },
    weekDays: { blanks: { teacher: null, most: "3" }, must: true },
    gaps: { blanks: { teacher: "", most: "5" }, must: true },
    lastPeriod: { blanks: { teacher: "", most: "3" }, must: true },
    breakSide: { blanks: { subject: null, side: "before", group: "" }, daily: true },
    ends: { blanks: { subject: null, end: "last", group: "" }, daily: true },
    fixed: { blanks: { subject: null, day: null, period: null, group: "" }, must: true },
    room: { blanks: { subject: null, room: "" }, must: true, daily: true },
  };
  const NUMBERS = { doubles: [1, 5], inRow: [1, 10], perDay: [1, 12], weekDays: [1, 6], gaps: [0, 20], lastPeriod: [0, 6] };
  const WEIGHTS = [100, 95, 80, 50];

  const names = (list) => list.map((item) => item.name);

  // What a blank can hold: names, "" for everyone, or keys of words ("before").
  function options(school, kind, blank) {
    if (blank === "subject" || blank === "second") return names(school.subjects);
    if (blank === "teacher") return (KINDS[kind].blanks.teacher === null ? [] : [""]).concat(names(school.teachers));
    if (blank === "group") return [""].concat(names(school.classes));
    if (blank === "day") return school.days.slice();
    if (blank === "period") return names(school.periods);
    if (blank === "side") return ["before", "after"];
    if (blank === "end") return ["first", "last"];
    if (blank === "most" || blank === "count") {
      const range = NUMBERS[kind], list = [];
      for (let n = range[0]; n <= range[1]; n += 1) list.push(String(n));
      return list;
    }
    return null; // room: a name to type
  }

  // The kinds this school can use now.
  const kinds = (school) => Object.keys(KINDS).filter((kind) => kind !== "breakSide" || Object.keys(school.breaks).length);

  function start(school, kind) {
    const rule = { kind, values: {}, weight: 100 }, { blanks } = KINDS[kind];
    Object.keys(blanks).forEach((blank) => {
      const list = options(school, kind, blank);
      rule.values[blank] = blanks[blank] === null ? (list[blank === "second" ? 1 : 0] || list[0] || "") : blanks[blank];
    });
    return rule;
  }

  // Null, or why the rule can't be used.
  function problem(school, rule) {
    const { values } = rule;
    if (rule.kind === "room" && !S.tidy(values.room)) return "rules.noRoom";
    if (rule.kind === "follow" && values.subject === values.second) return "rules.sameSubject";
    if (Object.keys(values).some((blank) => { const list = options(school, rule.kind, blank); return list && list.indexOf(values[blank]) < 0; })) return "rules.blank";
    return null;
  }

  const same = (a, b) => a.kind === b.kind && Object.keys(a.values).every((blank) => a.values[blank] === b.values[blank]);

  // Rules from a file: only ones this version knows.
  function clean(school, list) {
    return list.filter((rule) => rule && S.has(KINDS, rule.kind) && rule.values && typeof rule.values === "object" &&
      WEIGHTS.indexOf(rule.weight) >= 0 && Object.keys(KINDS[rule.kind].blanks).every((blank) => typeof rule.values[blank] === "string") &&
      !problem(school, rule));
  }

  // ---- Which lessons a rule is about

  // The courses of a subject in a class, or in every class.
  function coursesFor(school, subject, group) {
    const item = school.classes.find((c) => c.name === group);
    return (item ? S.coursesOf(school, item) : school.courses).filter((course) => course.subject === subject);
  }

  const teachersFor = (school, name) => school.teachers.filter((teacher) => !name || teacher.name === name);

  // Every period that isn't blocked, by day and shift: [{ day, shift, periods: [names] }].
  function openWeek(school) {
    const found = [];
    school.days.forEach((day) => (school.twoShifts ? [0, 1] : [0]).forEach((shift) => {
      const periods = names(S.inShift(school, shift)).filter((name) => !S.has(school.blocked, S.slot(day, name)));
      if (periods.length) found.push({ day, shift, periods });
    }));
    return found;
  }

  // The slots a subject may use under a breakSide or ends rule: { slot: true }.
  function allowed(school, rule) {
    const slots = {};
    openWeek(school).forEach((part) => {
      const order = names(S.inShift(school, part.shift)), stop = order.findIndex((name) => S.has(school.breaks, name));
      part.periods.forEach((name, n) => {
        const ok = rule.kind === "ends" ? n !== (rule.values.end === "first" ? 0 : part.periods.length - 1)
          : stop < 0 || (rule.values.side === "before") === (order.indexOf(name) <= stop);
        if (ok) slots[S.slot(part.day, name)] = true;
      });
    });
    return slots;
  }

  // The lessons to put side by side: [[first lesson, second lesson]], for each class and teacher that has both subjects.
  function pairs(school, rule) {
    const found = [], known = {};
    school.classes.forEach((item) => {
      const courses = S.coursesOf(school, item);
      courses.filter((a) => a.subject === rule.values.subject).forEach((a) => courses.filter((b) => b.subject === rule.values.second).forEach((b) => {
        if (!a.teachers.some((name) => b.teachers.indexOf(name) >= 0 && (!rule.values.teacher || name === rule.values.teacher))) return;
        a.lessons.slice(0, b.lessons.length).forEach((lesson, n) => {
          const key = lesson.id + " " + b.lessons[n].id;
          if (!known[key]) { known[key] = true; found.push([lesson, b.lessons[n]]); }
        });
      }));
    });
    return found;
  }

  // The courses a fixed rule can hold for: ones whose shift has that period.
  function fixedCourses(school, rule) {
    const period = school.periods.find((p) => p.name === rule.values.period);
    return coursesFor(school, rule.values.subject, rule.values.group).filter((course) =>
      school.classes.some((item) => item.shift === period.shift && S.coursesOf(school, item).indexOf(course) >= 0));
  }

  // ---- Doubles are in the school itself: a double is one lesson of two periods.

  // How many doubles the rules want for a course, or null when none says. A rule for one class comes before one for all.
  function doublesFor(school, course) {
    let found = null, special = false;
    school.rules.forEach((rule) => {
      if ((rule.kind !== "doubles" && rule.kind !== "noDouble") || rule.values.subject !== course.subject) return;
      if (rule.values.group && coursesFor(school, course.subject, rule.values.group).indexOf(course) < 0) return;
      if (special && !rule.values.group) return;
      special = !!rule.values.group;
      found = rule.kind === "doubles" ? Number(rule.values.count) : 0;
    });
    return found;
  }

  // After any change: every course has the doubles its rules ask for, as far as its periods go.
  function applyDoubles(school) {
    if (school.sameEveryDay) return;
    school.courses.forEach((course) => {
      const wanted = doublesFor(school, course);
      if (wanted !== null) S.setDoubles(school, course, wanted);
    });
  }

  function add(school, rule) {
    school.rules = school.rules.filter((other) => !same(other, rule)).concat(rule);
  }

  function remove(school, rule) {
    const before = school.courses.filter((course) => doublesFor(school, course) !== null);
    school.rules = school.rules.filter((other) => other !== rule);
    before.forEach((course) => { if (doublesFor(school, course) === null) S.setDoubles(school, course, 0); });
  }

  // The rules that are used: with the same timetable every day, some mean nothing.
  const used = (school) => school.rules.filter((rule) => !school.sameEveryDay || KINDS[rule.kind].daily);

  // ---- For FET

  function build(school) {
    const time = [], space = [], make1 = T.rules.rule;
    const teacher = (rule, one, every, inside) => time.push(rule.values.teacher
      ? make1(one, [make("Teacher", rule.values.teacher)].concat(inside), rule.weight) : make1(every, inside, rule.weight));
    used(school).forEach((rule) => {
      const { kind, values, weight } = rule;
      if (kind === "noDouble") {
        coursesFor(school, values.subject, values.group).forEach((course) => {
          const ids = course.lessons.map((lesson) => lesson.id);
          if (ids.length > 1) time.push(make1("ConstraintMinGapsBetweenActivities", T.rules.ids(ids).concat(make("MinGaps", 1)), weight));
        });
      } else if (kind === "follow") {
        pairs(school, rule).forEach((pair) => time.push(make1("ConstraintTwoActivitiesGrouped",
          [make("First_Activity_Id", pair[0].id), make("Second_Activity_Id", pair[1].id)], weight)));
      } else if (kind === "inRow") {
        teacher(rule, "ConstraintTeacherMaxHoursContinuously", "ConstraintTeachersMaxHoursContinuously", [make("Maximum_Hours_Continuously", values.most)]);
      } else if (kind === "perDay") {
        teacher(rule, "ConstraintTeacherMaxHoursDaily", "ConstraintTeachersMaxHoursDaily", [make("Maximum_Hours_Daily", values.most)]);
      } else if (kind === "weekDays") {
        if (Number(values.most) < school.days.length) teacher(rule, "ConstraintTeacherMaxDaysPerWeek", "ConstraintTeachersMaxDaysPerWeek", [make("Max_Days_Per_Week", values.most)]);
      } else if (kind === "gaps") {
        teacher(rule, "ConstraintTeacherMaxGapsPerWeek", "ConstraintTeachersMaxGapsPerWeek", [make("Max_Gaps", values.most)]);
      } else if (kind === "lastPeriod") {
        const sets = openWeek(school).map((part) => make("Selected_Set_of_Time_Slots", [make("Number_of_Selected_Time_Slots", 1),
          make("Selected_Time_Slot", [make("Day", part.day), make("Hour", part.periods[part.periods.length - 1])])]));
        if (Number(values.most) < sets.length) {
          teacher(rule, "ConstraintTeacherOccupiesMaxSetsOfTimeSlotsFromSelection", "ConstraintTeachersOccupyMaxSetsOfTimeSlotsFromSelection",
            [make("Maximum_Number_of_Occupied_Sets", values.most), make("Number_of_Selected_Sets_of_Time_Slots", sets.length)].concat(sets));
        }
      } else if (kind === "breakSide" || kind === "ends") {
        const slots = Object.keys(allowed(school, rule)).map((key) => key.split("\n"));
        // One for each course: FET's own "Students" would leave out courses that a class shares with others.
        coursesFor(school, values.subject, values.group).forEach((course) => course.lessons.forEach((lesson) => time.push(
          make1("ConstraintActivityPreferredTimeSlots", [make("Activity_Id", lesson.id), make("Number_of_Preferred_Time_Slots", slots.length)]
            .concat(slots.map((s) => make("Preferred_Time_Slot", [make("Day", s[0]), make("Hour", s[1])]))), weight))));
      } else if (kind === "fixed") {
        fixedCourses(school, rule).forEach((course) => time.push(make1("ConstraintActivityPreferredStartingTime",
          [make("Activity_Id", fixedLesson(school, rule, course).id), make("Day", values.day), make("Hour", values.period), make("Permanently_Locked", "true")], weight)));
      } else if (kind === "room") {
        space.push(make1("ConstraintSubjectPreferredRoom", [make("Subject", values.subject), make("Room", S.tidy(values.room))], weight));
      }
    });
    return { time, space };
  }

  // Two fixed rules for one subject hold two different lessons.
  function fixedLesson(school, rule, course) {
    const mine = used(school).filter((r) => r.kind === "fixed" && r.values.subject === course.subject && fixedCourses(school, r).indexOf(course) >= 0);
    const singles = course.lessons.filter((lesson) => lesson.length === 1), list = singles.length ? singles : course.lessons;
    return list[mine.indexOf(rule) % list.length];
  }

  // The file's list of rooms, with the ones the rules name.
  function withRooms(school, list) {
    const known = all(list, "Room").map((room) => textOf(room, "Name"));
    const missing = school.rules.filter((rule) => rule.kind === "room").map((rule) => S.tidy(rule.values.room))
      .filter((name, n, names) => known.indexOf(name) < 0 && names.indexOf(name) === n);
    return make("Rooms_List", list.children.concat(missing.map((name) => make("Room", [make("Name", name), make("Building", ""),
      make("Capacity", 30000), make("Virtual", "false"), make("Comments", "")]))));
  }

  const rooms = (school) => all(withRooms(school, school.kept.other.Rooms_List || make("Rooms_List", [])), "Room").map((room) => textOf(room, "Name"));

  // The room a subject uses, or "".
  function roomOf(school, subject) {
    const rule = school.rules.find((r) => r.kind === "room" && r.values.subject === subject);
    return rule ? S.tidy(rule.values.room) : "";
  }

  // Whether a rule says this course is never two periods in a row.
  const apart = (school, course) => used(school).some((rule) => rule.kind === "noDouble" && coursesFor(school, rule.values.subject, rule.values.group).indexOf(course) >= 0);

  // ---- How many times the timetable breaks a rule

  function broken(school, rule) {
    const { kind, values } = rule, lessons = T.check.lessons(school).filter((l) => l.day !== null), of = (course) => lessons.filter((l) => l.course === course);
    const most = Number(values.most);
    // A teacher's day in one shift: which of its periods they have, in order.
    const days = (teacher) => {
      const week = T.check.teacherWeek(school, teacher);
      return openWeek(school).map((part) => ({ day: part.day, shift: part.shift, periods: part.periods,
        busy: names(S.inShift(school, part.shift)).map((name) => S.has(week, S.slot(part.day, name))) }));
    };
    const whole = (teacher) => school.days.map((day) => days(teacher).filter((d) => d.day === day));
    const count = (list, test) => list.reduce((sum, item) => sum + (test(item) ? 1 : 0), 0);
    if (kind === "inRow") {
      return teachersFor(school, values.teacher).reduce((sum, teacher) => sum + count(whole(teacher), (parts) => {
        let run = 0, longest = 0;
        parts.forEach((part) => part.busy.forEach((busy) => { run = busy ? run + 1 : 0; longest = Math.max(longest, run); }));
        return longest > most;
      }), 0);
    }
    if (kind === "perDay") {
      return teachersFor(school, values.teacher).reduce((sum, teacher) => sum + count(whole(teacher), (parts) =>
        parts.reduce((n, part) => n + part.busy.filter(Boolean).length, 0) > most), 0);
    }
    if (kind === "weekDays") return count(teachersFor(school, values.teacher), (teacher) => count(whole(teacher), (parts) => parts.some((part) => part.busy.some(Boolean))) > most);
    if (kind === "lastPeriod") {
      return count(teachersFor(school, values.teacher), (teacher) => {
        const week = T.check.teacherWeek(school, teacher);
        return count(openWeek(school), (part) => S.has(week, S.slot(part.day, part.periods[part.periods.length - 1]))) > most;
      });
    }
    if (kind === "gaps") return count(teachersFor(school, values.teacher), (teacher) => gapsOf(school, teacher) > most);
    if (kind === "breakSide" || kind === "ends") {
      const slots = allowed(school, rule);
      return coursesFor(school, values.subject, values.group).reduce((sum, course) => sum + count(of(course), (l) => l.slots.some((key) => key && !S.has(slots, key))), 0);
    }
    if (kind === "fixed") {
      return count(fixedCourses(school, rule), (course) => !of(course).some((l) => l.slots.indexOf(S.slot(values.day, values.period)) >= 0));
    }
    if (kind === "noDouble") {
      return coursesFor(school, values.subject, values.group).reduce((sum, course) => sum + count(of(course), (l) =>
        l.lesson.length > 1 || of(course).some((o) => o.day === l.day && o.period === l.period + l.lesson.length)), 0);
    }
    if (kind === "follow") {
      const place = {};
      lessons.forEach((l) => { place[l.lesson.id] = l; });
      return count(pairs(school, rule), (pair) => {
        const a = place[pair[0].id], b = place[pair[1].id];
        return a && b && !(a.day === b.day && (a.period + a.lesson.length === b.period || b.period + b.lesson.length === a.period));
      });
    }
    if (kind === "room") {
      const room = S.tidy(values.room), busy = {};
      lessons.forEach((l) => { if (roomOf(school, l.course.subject) === room) l.slots.forEach((key) => { busy[key] = (busy[key] || 0) + 1; }); });
      return count(Object.keys(busy), (key) => busy[key] > 1);
    }
    return 0;
  }

  // Free periods between a teacher's lessons in a week, the way FET counts them: not when they're away.
  function gapsOf(school, teacher) {
    const week = T.check.teacherWeek(school, teacher);
    return school.days.reduce((sum, day) => {
      const open = names(school.periods).filter((name) => !S.has(school.blocked, S.slot(day, name)) && !S.has(teacher.away, S.slot(day, name)));
      const busy = open.map((name) => S.has(week, S.slot(day, name))), from = busy.indexOf(true), to = busy.lastIndexOf(true);
      return sum + busy.slice(from < 0 ? 0 : from, to + 1).filter((b) => !b).length;
    }, 0);
  }

  T.sentences = { KINDS, WEIGHTS, kinds, options, start, problem, clean, add, remove, used, build, applyDoubles, withRooms, rooms, roomOf, apart, broken };
})(Timetables);
