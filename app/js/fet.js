// Reads and writes FET's files (.fet). docs: engine/README.md, and https://lalescu.ro/liviu/fet/
//
// The few things FET has no place for (a teacher's fewest periods, which subjects can take an extra period, breaks, and
// shifts) go on one line at the end of the school's comments. FET shows the comments but doesn't read them, and keeps
// them when it saves the file again. (It warns people about elements it doesn't know, so an element of our own won't do.)
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { parse, write, make, all, first, textOf } = T.xml;
  const { slot, has } = T.school;

  const MARK = "Settings of the Timetables page (please keep this line): ";
  const VERSION = "7.14.0";
  const KNOWN = ["Mode", "Institution_Name", "Comments", "Days_List", "Hours_List", "Subjects_List", "Teachers_List",
    "Students_List", "Activities_List", "Time_Constraints_List", "Space_Constraints_List"];
  const ROWS = ["wanted", "either", "never"];

  // An Error whose message is a key in lang/: "open.notFet"...
  function problem(key) {
    const error = new Error(key);
    error.key = key;
    return error;
  }

  const rest = (element, used) => element.children.filter((child) => used.indexOf(child.name) < 0);
  const whole = (text) => { const n = parseInt(text, 10); return n > 0 ? n : 0; };

  function read(text) {
    let root;
    try { root = parse(text.replace(/^\uFEFF/, "")); } catch (error) { throw problem("open.broken"); }
    if (root.name !== "fet") throw problem("open.notFet");
    const mode = textOf(root, "Mode");
    if (mode && mode !== "Official") throw problem("open.mode");

    const school = T.school.newSchool();
    const names = (list, item) => {
      const found = first(root, list);
      // Files from old versions of FET have the names without an element around each.
      return all(found, item).map((e) => textOf(e, "Name")).concat(all(found, "Name").map((e) => e.text));
    };
    school.version = (/version="([^"]*)"/.exec(root.attributes) || [])[1] || "";
    school.name = textOf(root, "Institution_Name");
    const comments = textOf(root, "Comments"), mark = comments.lastIndexOf(MARK);
    school.comments = mark < 0 ? comments : comments.slice(0, mark).replace(/\n$/, "");
    school.days = names("Days_List", "Day");
    school.periods = names("Hours_List", "Hour").map((name) => ({ name, shift: 0 }));
    if (!school.days.length || !school.periods.length) throw problem("open.broken");
    school.breaks = {};
    // Long names and codes of days and periods.
    school.dayParts = {};
    all(first(root, "Days_List"), "Day").forEach((e) => { school.dayParts[textOf(e, "Name")] = rest(e, ["Name"]); });
    school.periodParts = {};
    all(first(root, "Hours_List"), "Hour").forEach((e) => { school.periodParts[textOf(e, "Name")] = rest(e, ["Name"]); });

    school.subjects = all(first(root, "Subjects_List"), "Subject")
      .map((e) => ({ name: textOf(e, "Name"), rest: rest(e, ["Name"]) }));
    school.teachers = all(first(root, "Teachers_List"), "Teacher").map((e) => ({
      name: textOf(e, "Name"),
      subjects: all(first(e, "Qualified_Subjects"), "Qualified_Subject").map((s) => s.text),
      most: whole(textOf(e, "Target_Number_of_Hours")) || null,
      fewest: 0, row: "either", away: {},
      rest: rest(e, ["Name", "Qualified_Subjects", "Target_Number_of_Hours"]),
    }));
    const studentsList = first(root, "Students_List");
    school.years = all(studentsList, "Year");

    readLessons(school, first(root, "Activities_List"));
    readRules(school, root);
    readFetTimetable(school);
    root.children.filter((e) => KNOWN.indexOf(e.name) < 0).forEach((e) => { school.kept.other[e.name] = e; });
    school.classes = findClasses(school);
    if (mark >= 0) {
      let ours = null;
      try { ours = JSON.parse(comments.slice(mark + MARK.length)); } catch (error) { /* changed by hand: do without it */ }
      if (ours && typeof ours === "object") readOurs(school, ours);
      if (ours && ours.rules === true) T.rules.takeAway(school);
    }
    // Most FET files don't say what each teacher can teach. Then it's what they teach now.
    if (!school.teachers.some((teacher) => teacher.subjects.length)) {
      school.teachers.forEach((teacher) => school.courses.forEach((course) => {
        if (course.teachers.indexOf(teacher.name) >= 0 && teacher.subjects.indexOf(course.subject) < 0) teacher.subjects.push(course.subject);
      }));
    }
    return school;
  }

  function readLessons(school, list) {
    const courses = {};
    all(list, "Activity").forEach((e) => {
      const classes = all(e, "Students").map((s) => s.text), subject = textOf(e, "Subject");
      if (!classes.length || textOf(e, "Active") === "false") { school.kept.activities.push(e); return; }
      const teachers = all(e, "Teacher").map((t) => t.text);
      const key = JSON.stringify([subject, classes, teachers]);
      if (!has(courses, key)) {
        courses[key] = { subject, classes, teachers, extra: false, added: false, locked: false, lessons: [] };
        school.courses.push(courses[key]);
      }
      courses[key].lessons.push({
        id: whole(textOf(e, "Id")), length: whole(textOf(e, "Duration")) || 1, group: whole(textOf(e, "Activity_Group_Id")),
        rest: rest(e, ["Teacher", "Subject", "Students", "Duration", "Total_Duration", "Id", "Activity_Group_Id", "Active"]),
      });
    });
  }

  const always = (e) => Number(textOf(e, "Weight_Percentage")) === 100 && textOf(e, "Active") !== "false" && !textOf(e, "Comments");
  const slotsOf = (e, tag) => all(e, tag).map((s) => slot(textOf(s, "Day"), textOf(s, "Hour")));

  function readRules(school, root) {
    const teachers = {};
    school.teachers.forEach((teacher) => { teachers[teacher.name] = teacher; });
    (first(root, "Time_Constraints_List") || { children: [] }).children.forEach((e) => {
      if (e.name === "ConstraintBasicCompulsoryTime") return;
      if (e.name === "ConstraintBreakTimes" && always(e)) {
        slotsOf(e, "Break_Time").forEach((key) => { school.blocked[key] = true; });
      } else if (e.name === "ConstraintTeacherNotAvailableTimes" && always(e) && has(teachers, textOf(e, "Teacher"))) {
        slotsOf(e, "Not_Available_Time").forEach((key) => { teachers[textOf(e, "Teacher")].away[key] = true; });
      } else {
        school.kept.time.push(e);
      }
    });
    (first(root, "Space_Constraints_List") || { children: [] }).children.forEach((e) => {
      if (e.name !== "ConstraintBasicCompulsorySpace") school.kept.space.push(e);
    });
  }

  // A file FET saved with its timetable gives every lesson a time, and only the ones that were rules before are locked.
  // The others are a timetable, not rules.
  function readFetTimetable(school) {
    const isPlace = (e) => (e.name === "ConstraintActivityPreferredStartingTime" || e.name === "ConstraintActivityPreferredRoom") &&
      always(e) && textOf(e, "Permanently_Locked") === "false";
    const at = {};
    if (!school.kept.time.some(isPlace)) return;
    school.kept.time.filter((e) => e.name === "ConstraintActivityPreferredStartingTime" && always(e)).forEach((e) => { at[textOf(e, "Activity_Id")] = slot(textOf(e, "Day"), textOf(e, "Hour")); });
    const lessons = school.courses.reduce((list, course) => list.concat(course.lessons), []);
    if (!lessons.length || !lessons.every((lesson) => has(at, lesson.id))) return;
    school.timetable = { made: "", at };
    school.kept.time = school.kept.time.filter((e) => !isPlace(e));
    school.kept.space = school.kept.space.filter((e) => !isPlace(e));
  }

  // FET has years, divided into groups. Some schools' classes are the years, and the groups are halves of a class; in
  // others, a year is JSS 1 and its groups are the classes. When the groups have most of the lessons, they're the classes.
  function findClasses(school) {
    const map = T.school.containers(school), count = {};
    school.courses.forEach((course) => course.classes.forEach((name) => {
      count[name] = (count[name] || 0) + T.school.periodsOf(course);
    }));
    const classes = [];
    school.years.forEach((year) => {
      const name = textOf(year, "Name"), groups = all(year, "Group").map((g) => textOf(g, "Name"));
      const under = (group) => Object.keys(count).filter((set) => has(map, set) && has(map[set], group))
        .reduce((sum, set) => sum + count[set], 0);
      const most = groups.reduce((n, group) => Math.max(n, under(group)), 0);
      if (groups.length && most > (count[name] || 0)) {
        groups.forEach((group) => {
          if (!classes.some((c) => c.name === group)) classes.push({ name: group, shift: 0, within: name });
        });
      } else {
        classes.push({ name, shift: 0, within: null });
      }
    });
    return classes;
  }

  // The times of a timetable, by the names of days and periods, which may have changed places in FET since.
  // ours.timetable = { made: "2026-12-22", days: [], periods: [], at: [lesson id, place in the week, ...] }
  //
  // ours = { same: true, rules: true (the file has the rules of rules.js), breaks: [periods], second: { periods: [], classes: [] },
  //          sentences: [[kind, values, weight]] (people's own rules: see sentences.js),
  //          teachers: { name: [most (0: no limit), fewest, row] }, and by each course's first lesson, extra: [], added: [], locked: [] }
  function readOurs(school, ours) {
    const list = (value) => (Array.isArray(value) ? value : []);
    const periods = school.periods.map((p) => p.name);
    school.sameEveryDay = ours.same === true;
    list(ours.breaks).forEach((name) => { if (periods.indexOf(name) >= 0) school.breaks[name] = true; });
    const rules = list(ours.sentences).map((r) => (Array.isArray(r) ? { kind: r[0], values: r[1], weight: r[2] } : null));
    const second = ours.second || {}, hours = list(second.periods);
    const later = school.periods.filter((p) => hours.indexOf(p.name) >= 0);
    if (later.length && later.length < school.periods.length) {
      later.forEach((p) => { p.shift = 1; });
      school.periods = school.periods.filter((p) => !p.shift).concat(later);
      school.twoShifts = true;
      school.classes.forEach((c) => { if (list(second.classes).indexOf(c.name) >= 0) c.shift = 1; });
      // The rules that keep each class to its shift are made again when the file is saved.
      school.kept.time = school.kept.time.filter((e) => !(e.name === "ConstraintStudentsSetNotAvailableTimes" &&
        always(e) && school.classes.some((c) => c.name === textOf(e, "Students") && isShiftRule(school, c, e))));
    }
    school.rules = T.sentences.clean(school, rules);
    const table = ours.timetable;
    if (table && Array.isArray(table.at)) {
      const days = list(table.days), hours = list(table.periods), at = {}, known = {};
      school.courses.forEach((course) => course.lessons.forEach((lesson) => { known[lesson.id] = true; }));
      for (let n = 0; n + 1 < table.at.length; n += 2) {
        const place = table.at[n + 1], day = days[Math.floor(place / hours.length)], hour = hours[place % hours.length];
        if (has(known, table.at[n]) && school.days.indexOf(day) >= 0 && periods.indexOf(hour) >= 0) at[table.at[n]] = slot(day, hour);
      }
      school.timetable = { made: typeof table.made === "string" ? table.made : "", at };
    }
    const teachers = ours.teachers || {};
    school.teachers.forEach((teacher) => {
      if (!has(teachers, teacher.name)) return;
      const settings = list(teachers[teacher.name]);
      teacher.most = whole(settings[0]) || null;
      teacher.fewest = whole(settings[1]);
      teacher.row = ROWS.indexOf(settings[2]) >= 0 ? settings[2] : "either";
    });
    ["extra", "added", "locked"].forEach((mark) => {
      const ids = list(ours[mark]);
      school.courses.forEach((course) => { course[mark] = course.lessons.some((lesson) => ids.indexOf(lesson.id) >= 0); });
    });
    school.courses.forEach((course) => {
      const last = course.lessons[course.lessons.length - 1];
      if (course.lessons.length < 2 || last.length !== 1) course.added = false; // changed in FET since
    });
  }

  const otherShift = (school, item) => {
    const slots = [];
    school.days.forEach((day) => T.school.inShift(school, item.shift ? 0 : 1).forEach((p) => slots.push([day, p.name])));
    return slots;
  };

  function isShiftRule(school, item, e) {
    const expected = otherShift(school, item).map((s) => slot(s[0], s[1])).sort();
    return JSON.stringify(slotsOf(e, "Not_Available_Time").sort()) === JSON.stringify(expected);
  }

  // ---- Writing

  const slotElement = (tag, day, period) => make(tag, [make("Day", day), make("Hour", period)]);

  function rule(name, inside) {
    return make(name, [make("Weight_Percentage", 100)].concat(inside, [make("Active", "true"), make("Comments", "")]));
  }

  // Slots in the order of the week, so the same school always gives the same file.
  function inOrder(school, slots) {
    const found = [];
    school.days.forEach((day) => school.periods.forEach((p) => {
      if (has(slots, slot(day, p.name))) found.push([day, p.name]);
    }));
    return found;
  }

  function notAvailable(name, tag, who, slots) {
    return rule(name, [make(tag, who), make("Number_of_Not_Available_Times", slots.length)]
      .concat(slots.map((s) => slotElement("Not_Available_Time", s[0], s[1]))));
  }

  // options: rules: with the rules of rules.js, for the engine and for files people save; plain: nothing of our own at
  // all. The copy in the browser's storage has no rules: they'd only be worked out again.
  function writeSchool(school, options) {
    const { rules, plain } = options || {}, added = rules ? T.rules.build(school) : { time: [], space: [] };
    const dayParts = school.dayParts || {}, periodParts = school.periodParts || {};
    const list = (tag, items) => make(tag, items);
    const time = [rule("ConstraintBasicCompulsoryTime", [])];
    const blocked = inOrder(school, school.blocked);
    if (blocked.length) {
      time.push(rule("ConstraintBreakTimes", [make("Number_of_Break_Times", blocked.length)]
        .concat(blocked.map((s) => slotElement("Break_Time", s[0], s[1])))));
    }
    school.teachers.forEach((teacher) => {
      const away = inOrder(school, teacher.away);
      if (away.length) time.push(notAvailable("ConstraintTeacherNotAvailableTimes", "Teacher", teacher.name, away));
    });
    if (school.twoShifts) {
      school.classes.forEach((c) => time.push(
        notAvailable("ConstraintStudentsSetNotAvailableTimes", "Students", c.name, otherShift(school, c))));
    }

    const top = [
      make("Mode", "Official"), make("Institution_Name", school.name), make("Comments", plain ? "" :
        (school.comments ? school.comments + "\n" : "") + MARK + JSON.stringify(ours(school, rules))),
      list("Days_List", [make("Number_of_Days", school.days.length)]
        .concat(school.days.map((name) => make("Day", [make("Name", name)].concat(dayParts[name] || []))))),
      list("Hours_List", [make("Number_of_Hours", school.periods.length)]
        .concat(school.periods.map((p) => make("Hour", [make("Name", p.name)].concat(periodParts[p.name] || []))))),
      list("Subjects_List", school.subjects.map((s) =>
        make("Subject", [make("Name", s.name)].concat(s.rest.length ? s.rest : [make("Comments", "")])))),
    ];
    const other = Object.assign({}, school.kept.other);
    const take = (tag) => { const found = other[tag] || make(tag, []); delete other[tag]; return found; };
    top.push(take("Activity_Tags_List"));
    top.push(list("Teachers_List", school.teachers.map((t) => make("Teacher", [
      make("Name", t.name), make("Target_Number_of_Hours", t.most || 0),
      make("Qualified_Subjects", t.subjects.map((name) => make("Qualified_Subject", name))),
    ].concat(t.rest.length ? t.rest : [make("Comments", "")])))));
    top.push(list("Students_List", school.years));
    top.push(list("Activities_List", writeLessons(school)));
    top.push(take("Buildings_List"));
    const rooms = take("Rooms_List");
    top.push(rules ? T.sentences.withRooms(school, rooms) : rooms);
    top.push(list("Time_Constraints_List", time.concat(school.kept.time, added.time)));
    top.push(list("Space_Constraints_List", [rule("ConstraintBasicCompulsorySpace", [])].concat(school.kept.space, added.space)));
    Object.keys(other).forEach((tag) => top.push(other[tag]));
    return '<?xml version="1.0" encoding="UTF-8"?>\n\n' + write(make("fet", top, 'version="' + (school.version || VERSION) + '"'));
  }

  function writeLessons(school) {
    const totals = {}, sizes = {}, elements = school.kept.activities.map((e) => ({ id: whole(textOf(e, "Id")), e }));
    // A subject's lessons in one class are one "split activity" in FET: they share a group and a total.
    school.courses.forEach((course) => course.lessons.forEach((lesson) => {
      totals[lesson.group] = (totals[lesson.group] || 0) + lesson.length;
      sizes[lesson.group] = (sizes[lesson.group] || 0) + 1;
    }));
    school.kept.activities.forEach((e) => {
      const group = whole(textOf(e, "Activity_Group_Id"));
      if (group && has(sizes, group)) { totals[group] += whole(textOf(e, "Duration")); sizes[group] += 1; }
    });
    school.courses.forEach((course) => course.lessons.forEach((lesson) => {
      const grouped = lesson.group && sizes[lesson.group] > 1;
      elements.push({ id: lesson.id, e: make("Activity", course.teachers.map((name) => make("Teacher", name)).concat(
        [make("Subject", course.subject)],
        lesson.rest.filter((r) => r.name === "Activity_Tag"),
        course.classes.map((name) => make("Students", name)),
        [make("Duration", lesson.length), make("Total_Duration", grouped ? totals[lesson.group] : lesson.length),
          make("Id", lesson.id), make("Activity_Group_Id", grouped ? lesson.group : 0)],
        lesson.rest.filter((r) => r.name === "Number_Of_Students"),
        [make("Active", "true")],
        lesson.rest.some((r) => r.name === "Comments") ? lesson.rest.filter((r) => r.name === "Comments") : [make("Comments", "")]
      )) });
    }));
    return elements.sort((a, b) => a.id - b.id).map((item) => item.e);
  }

  function ours(school, rules) {
    const settings = { breaks: school.periods.filter((p) => has(school.breaks, p.name)).map((p) => p.name) };
    if (school.sameEveryDay) settings.same = true;
    if (rules) settings.rules = true;
    if (school.rules.length) settings.sentences = school.rules.map((r) => [r.kind, r.values, r.weight]);
    if (school.timetable) {
      const days = school.days, hours = school.periods.map((p) => p.name), at = [];
      Object.keys(school.timetable.at).forEach((id) => {
        const place = school.timetable.at[id].split("\n"), day = days.indexOf(place[0]), hour = hours.indexOf(place[1]);
        if (day >= 0 && hour >= 0) at.push(Number(id), day * hours.length + hour);
      });
      settings.timetable = { made: school.timetable.made, days, periods: hours, at };
    }
    if (school.twoShifts) {
      settings.second = { periods: school.periods.filter((p) => p.shift).map((p) => p.name),
        classes: school.classes.filter((c) => c.shift).map((c) => c.name) };
    }
    settings.teachers = {};
    school.teachers.forEach((t) => {
      if (t.most || t.fewest || t.row !== "either") settings.teachers[t.name] = [t.most || 0, t.fewest, t.row];
    });
    ["extra", "added", "locked"].forEach((mark) => {
      settings[mark] = school.courses.filter((c) => c[mark] && c.lessons.length).map((c) => c.lessons[0].id);
    });
    return settings;
  }

  T.fet = { read, write: writeSchool };
})(Timetables);
