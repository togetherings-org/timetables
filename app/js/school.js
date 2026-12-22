// The school: what people enter, and every change they can make to it. No page and no file format here.
//
// school = {
//   name, comments, version (of the file it came from),
//   days: ["Monday", ...],
//   periods: [{ name, shift: 0 or 1 }], in order; shift 1 only when twoShifts,
//   twoShifts, sameEveryDay,
//   breaks: { period name: true } for each period with a break after it,
//   blocked: { slot: true }, for everyone,
//   subjects: [{ name, rest }],
//   teachers: [{ name, subjects: [names], most: number or null (no limit), fewest, row: "wanted" | "either" | "never",
//                away: { slot: true }, rest }],
//   classes: [{ name, shift, within: the year it's part of, or null }],
//   years: FET's own tree of years, groups, and subgroups,
//   courses: [{ subject, classes: [names], teachers: [names], lessons: [{ id, length, group, rest }],
//               extra: it can take one more period, added: it has one now (its last lesson),
//               locked: sharing out again leaves its teacher alone }],
//   rules: the ones people added: see sentences.js,
//   timetable: null, or { made: the date, at: { lesson id: the slot it starts in } },
//   kept: { time, space, activities: [elements], other: { tag: element } }: what this tool doesn't know, kept as it was
// }
// "rest" is the elements of a FET entry that this tool doesn't use. A course is one subject for one class, or for
// several classes together. Its own periods (ownPeriods) don't count the added one. A slot is a day and a period: slot("Monday", "1").
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { walk, make } = T.xml;

  const slot = (day, period) => day + "\n" + period;
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const tidy = (name) => String(name).replace(/\s+/g, " ").trim();
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  function newSchool() {
    return {
      name: "", comments: "", version: "", days: WEEK.slice(0, 5),
      periods: ["1", "2", "3", "4", "5", "6", "7", "8"].map((name) => ({ name, shift: 0 })),
      twoShifts: false, sameEveryDay: false, breaks: { 4: true }, blocked: {},
      subjects: [], teachers: [], classes: [], years: [], courses: [], rules: [], timetable: null,
      kept: { time: [], space: [], activities: [], other: {} },
    };
  }

  const isEmpty = (school) => !school.subjects.length && !school.teachers.length && !school.classes.length &&
    !school.name && !school.courses.length;

  // ---- FET's rules that this tool keeps without knowing them

  // The kind of name an element of a rule holds, or null: <First_Teacher>, <Students_Name>, <Preferred_Day>...
  function kindOf(tag) {
    if (/^(Max|Min|Number|Maximum|Minimum)/.test(tag)) return null;
    const found = /(?:^|_)(Teacher|Students|Subject|Day|Hour|Activity_Id)(?:_Name)?$/.exec(tag);
    return found ? found[1] : null;
  }

  function mentions(element, kind, names) {
    let found = false;
    walk(element, (e) => { if (!e.children.length && kindOf(e.name) === kind && names.indexOf(e.text) >= 0) found = true; });
    return found;
  }

  const keptLists = (school) => [school.kept.time, school.kept.space, school.kept.activities];

  // The blanks of people's own rules (sentences.js) that hold each kind of name.
  const BLANKS = { subject: "Subject", second: "Subject", teacher: "Teacher", group: "Students", day: "Day", period: "Hour" };
  const about = (rule, kind, names) => Object.keys(rule.values).some((blank) => BLANKS[blank] === kind && names.indexOf(rule.values[blank]) >= 0);

  // How many rules are about any of these names, so people can be told before they go.
  function countKept(school, kind, names) {
    return keptLists(school).reduce((sum, list) => sum + list.filter((e) => mentions(e, kind, names)).length, 0) +
      school.rules.filter((rule) => about(rule, kind, names)).length;
  }

  function dropKept(school, kind, names) {
    ["time", "space", "activities"].forEach((list) => {
      school.kept[list] = school.kept[list].filter((e) => !mentions(e, kind, names));
    });
    school.rules = school.rules.filter((rule) => !about(rule, kind, names));
  }

  function renameKept(school, kind, before, after) {
    const change = (element) => walk(element, (e) => {
      if (!e.children.length && kindOf(e.name) === kind && e.text === before) e.text = after;
    });
    keptLists(school).forEach((list) => list.forEach(change));
    Object.keys(school.kept.other).forEach((tag) => change(school.kept.other[tag]));
    school.rules.forEach((rule) => Object.keys(rule.values).forEach((blank) => {
      if (BLANKS[blank] === kind && rule.values[blank] === before) rule.values[blank] = after;
    }));
  }

  // ---- Names. Each returns null, or why the name can't be used: "blank" or "taken".

  function checkName(names, name, except) {
    if (!tidy(name)) return "blank";
    return names.some((other) => other !== except && same(other, tidy(name))) ? "taken" : null;
  }

  function allSets(school) {
    const names = [];
    school.years.forEach((year) => walk(year, (e) => {
      if (e.name === "Year" || e.name === "Group" || e.name === "Subgroup") names.push(T.xml.textOf(e, "Name"));
    }));
    return names;
  }

  const nameList = (list) => list.map((item) => item.name);

  function rename(list, before, after) {
    const at = list.indexOf(before);
    if (at >= 0) list[at] = after;
  }

  // ---- The week

  const inShift = (school, shift) => school.periods.filter((p) => p.shift === shift);

  // How many periods a class of this shift has in a week.
  function weekLength(school, shift) {
    return inShift(school, shift).reduce((sum, p) =>
      sum + school.days.filter((day) => !has(school.blocked, slot(day, p.name))).length, 0);
  }

  function toggleSlot(slots, day, period) {
    const key = slot(day, period);
    if (has(slots, key)) delete slots[key]; else slots[key] = true;
  }

  function dropSlots(school, gone) {
    const clean = (slots) => Object.keys(slots).forEach((key) => {
      const parts = key.split("\n");
      if (gone(parts[0], parts[1])) delete slots[key];
    });
    clean(school.blocked);
    school.teachers.forEach((teacher) => clean(teacher.away));
  }

  function addDay(school, day) {
    if (school.days.indexOf(day) >= 0) return;
    const place = (name) => WEEK.indexOf(name);
    const at = school.days.findIndex((other) => place(other) > place(day));
    school.days.splice(at < 0 ? school.days.length : at, 0, day);
  }

  function removeDay(school, day) {
    if (school.days.length < 2) return;
    school.days = school.days.filter((other) => other !== day);
    dropSlots(school, (d) => d === day);
    dropKept(school, "Day", [day]);
  }

  function addPeriod(school, shift) {
    const names = nameList(school.periods), count = inShift(school, shift).length;
    const word = shift ? "Afternoon " : "";
    let number = count + 1;
    while (checkName(names, word + number)) number += 1;
    const after = shift ? school.periods.length : count;
    school.periods.splice(after, 0, { name: word + number, shift });
  }

  function removePeriod(school, shift) {
    const list = inShift(school, shift);
    if (list.length < 2) return;
    dropPeriods(school, [list[list.length - 1].name]);
    const left = inShift(school, shift);
    delete school.breaks[left[left.length - 1].name]; // a break after the last period isn't a break
  }

  function dropPeriods(school, names) {
    school.periods = school.periods.filter((p) => names.indexOf(p.name) < 0);
    names.forEach((name) => delete school.breaks[name]);
    dropSlots(school, (day, period) => names.indexOf(period) >= 0);
    dropKept(school, "Hour", names);
  }

  function toggleBreak(school, period) {
    if (has(school.breaks, period)) delete school.breaks[period]; else school.breaks[period] = true;
  }

  function setTwoShifts(school, two) {
    if (two === school.twoShifts) return;
    if (two) {
      const count = school.periods.length, breaks = school.periods.map((p) => has(school.breaks, p.name));
      school.twoShifts = true;
      for (let n = 0; n < count; n += 1) addPeriod(school, 1);
      inShift(school, 1).forEach((p, n) => { if (breaks[n]) school.breaks[p.name] = true; });
    } else {
      dropPeriods(school, nameList(inShift(school, 1)));
      school.classes.forEach((c) => { c.shift = 0; });
      school.twoShifts = false;
    }
  }

  // ---- Subjects

  function addSubject(school, name) {
    const problem = checkName(nameList(school.subjects), name);
    if (!problem) school.subjects.push({ name: tidy(name), rest: [] });
    return problem;
  }

  function renameSubject(school, subject, name) {
    const problem = checkName(nameList(school.subjects), name, subject.name);
    if (problem) return problem;
    const before = subject.name, after = tidy(name);
    subject.name = after;
    school.teachers.forEach((teacher) => rename(teacher.subjects, before, after));
    school.courses.forEach((course) => { if (course.subject === before) course.subject = after; });
    renameKept(school, "Subject", before, after);
    return null;
  }

  function removeSubject(school, subject) {
    school.subjects = school.subjects.filter((other) => other !== subject);
    school.teachers.forEach((t) => { t.subjects = t.subjects.filter((name) => name !== subject.name); });
    school.courses.filter((course) => course.subject === subject.name).forEach((course) => removeCourse(school, course));
    dropKept(school, "Subject", [subject.name]);
  }

  // ---- Teachers

  function addTeacher(school, name) {
    const problem = checkName(nameList(school.teachers), name);
    if (!problem) {
      school.teachers.push({ name: tidy(name), subjects: [], most: null, fewest: 0, row: "either", away: {}, rest: [] });
    }
    return problem;
  }

  function renameTeacher(school, teacher, name) {
    const problem = checkName(nameList(school.teachers), name, teacher.name);
    if (problem) return problem;
    const before = teacher.name, after = tidy(name);
    teacher.name = after;
    school.courses.forEach((course) => rename(course.teachers, before, after));
    renameKept(school, "Teacher", before, after);
    return null;
  }

  function removeTeacher(school, teacher) {
    school.teachers = school.teachers.filter((other) => other !== teacher);
    school.courses.forEach((c) => {
      if (c.teachers.indexOf(teacher.name) < 0) return;
      c.teachers = c.teachers.filter((name) => name !== teacher.name);
      if (!c.teachers.length) c.locked = false;
    });
    dropKept(school, "Teacher", [teacher.name]);
  }

  // ---- Classes

  // Every set of students that is part of this one, itself included.
  function setsUnder(school, name) {
    const names = {};
    school.years.forEach((year) => walk(year, (e) => {
      if (T.xml.textOf(e, "Name") === name) walk(e, (inner) => { if (inner.name !== "Name" && T.xml.textOf(inner, "Name")) names[T.xml.textOf(inner, "Name")] = true; });
    }));
    names[name] = true;
    return Object.keys(names);
  }

  function addClass(school, name) {
    const problem = checkName(allSets(school), name);
    if (problem) return problem;
    school.years.push(make("Year", [make("Name", tidy(name)), make("Number_of_Students", 0), make("Comments", "")]));
    school.classes.push({ name: tidy(name), shift: 0, within: null });
    return null;
  }

  function renameClass(school, item, name) {
    const problem = checkName(allSets(school), name, item.name);
    if (problem) return problem;
    const before = item.name, after = tidy(name);
    school.years.forEach((year) => walk(year, (e) => { if (e.name === "Name" && e.text === before) e.text = after; }));
    item.name = after;
    school.courses.forEach((course) => rename(course.classes, before, after));
    renameKept(school, "Students", before, after);
    return null;
  }

  function removeClass(school, item) {
    const gone = setsUnder(school, item.name);
    school.courses.slice().forEach((course) => {
      const left = course.classes.filter((name) => gone.indexOf(name) < 0);
      if (!left.length) removeCourse(school, course); else course.classes = left;
    });
    const prune = (element) => {
      element.children = element.children.filter((child) => T.xml.textOf(child, "Name") !== item.name);
      element.children.forEach(prune);
    };
    const top = make("Top", school.years);
    prune(top);
    school.years = top.children;
    school.classes = school.classes.filter((other) => other !== item);
    dropKept(school, "Students", gone);
  }

  // ---- What each class learns

  const periodsOf = (course) => course.lessons.reduce((sum, lesson) => sum + lesson.length, 0);
  const ownPeriods = (course) => periodsOf(course) - (course.added ? 1 : 0);

  function nextId(school) {
    let most = 0;
    school.courses.forEach((course) => course.lessons.forEach((lesson) => { most = Math.max(most, lesson.id); }));
    school.kept.activities.forEach((e) => { most = Math.max(most, Number(T.xml.textOf(e, "Id")) || 0); });
    return most + 1;
  }

  function addLesson(school, course, length) {
    const last = course.lessons[course.lessons.length - 1], id = nextId(school);
    const group = last ? last.group || last.id : 0;
    if (last && !last.group) last.group = last.id;
    course.lessons.push({ id, length, group, rest: last ? last.rest.map((e) => make(e.name, e.text)) : [] });
  }

  function addCourse(school, subject, classes, periods) {
    const course = { subject, classes: classes.slice(), teachers: [], extra: false, added: false, locked: false, lessons: [] };
    school.courses.push(course);
    setPeriods(school, course, periods);
    return course;
  }

  function dropLesson(school, course, lesson) {
    course.lessons = course.lessons.filter((other) => other !== lesson);
    if (school.timetable) delete school.timetable.at[lesson.id]; // a new lesson may get the same id
    dropKept(school, "Activity_Id", [String(lesson.id)]);
  }

  function removeCourse(school, course) {
    course.lessons.slice().forEach((lesson) => dropLesson(school, course, lesson));
    school.courses = school.courses.filter((other) => other !== course);
  }

  // Changes a course's own periods. It adds or takes away singles, and only shortens doubles when there are none left. The
  // added period stays as it is: the last lesson.
  function setPeriods(school, course, periods) {
    const own = () => (course.added ? course.lessons.slice(0, -1) : course.lessons);
    while (ownPeriods(course) < periods) {
      addLesson(school, course, 1);
      if (course.added) course.lessons.splice(-2, 2, course.lessons[course.lessons.length - 1], course.lessons[course.lessons.length - 2]);
    }
    while (ownPeriods(course) > Math.max(1, periods)) {
      const list = own(), singles = list.filter((lesson) => lesson.length === 1);
      if (singles.length) dropLesson(school, course, singles[singles.length - 1]);
      else list[list.length - 1].length -= 1;
    }
  }

  // Gives a course this many doubles, as far as its own periods go. Longer lessons, from a FET file, stay.
  function setDoubles(school, course, wanted) {
    const own = () => (course.added ? course.lessons.slice(0, -1) : course.lessons);
    const singles = () => own().filter((lesson) => lesson.length === 1), doubles = () => own().filter((lesson) => lesson.length === 2);
    while (doubles().length < wanted && singles().length > 1) {
      const list = singles();
      dropLesson(school, course, list[list.length - 1]);
      list[0].length = 2;
    }
    while (doubles().length > wanted) {
      const list = doubles(), periods = ownPeriods(course);
      list[list.length - 1].length = 1;
      setPeriods(school, course, periods);
    }
  }

  // Every double as single periods.
  function splitDoubles(school) {
    school.courses.forEach((course) => {
      const own = ownPeriods(course), added = course.added;
      if (!course.lessons.some((lesson) => lesson.length > 1)) return;
      setAdded(school, course, false);
      course.lessons.filter((lesson) => lesson.length > 1).forEach((lesson) => { lesson.length = 1; });
      setPeriods(school, course, own);
      setAdded(school, course, added);
    });
  }

  // Gives a course its extra period, or takes it back.
  function setAdded(school, course, added) {
    if (added === course.added) return;
    if (added) addLesson(school, course, 1);
    else dropLesson(school, course, course.lessons[course.lessons.length - 1]);
    course.added = added;
  }

  function setExtra(school, course, extra) {
    course.extra = extra;
    if (!extra) setAdded(school, course, false);
  }

  // After any change: takes back extra periods that no longer fit in a class's week.
  function settle(school) {
    school.classes.forEach((item) => {
      const added = coursesOf(school, item).filter((course) => course.added);
      if (!added.length) return;
      let room = weekLength(school, item.shift) - periodsSet(school, item);
      added.forEach((course) => { if (room > 0) room -= 1; else setAdded(school, course, false); });
    });
  }

  // The sets of students each set is part of, itself included: { "group 1": { "JSS 1A": true, ... } }.
  function containers(school) {
    const map = {};
    const visit = (element, above) => {
      const name = T.xml.textOf(element, "Name");
      if (!name) return;
      map[name] = map[name] || {};
      above.concat(name).forEach((other) => { map[name][other] = true; });
      element.children.forEach((child) => visit(child, above.concat(name)));
    };
    school.years.forEach((year) => visit(year, []));
    return map;
  }

  // The courses of a class: its own, its whole year's, and its groups'.
  function coursesOf(school, item) {
    const names = setsUnder(school, item.name).concat(item.within ? [item.within] : []);
    return school.courses.filter((course) => course.classes.some((name) => names.indexOf(name) >= 0));
  }

  // The periods a class's courses take, without the added ones. When a class divides into groups, the groups are busy at the same time, so
  // it's the fullest one's.
  function periodsSet(school, item) {
    const map = containers(school), under = setsUnder(school, item.name);
    const leaves = under.filter((name) => !under.some((other) => other !== name && map[other] && map[other][name]));
    return leaves.reduce((most, leaf) => {
      const above = map[leaf] || {};
      const sum = school.courses.reduce((total, course) =>
        total + (course.classes.some((name) => name === leaf || above[name]) ? ownPeriods(course) : 0), 0);
      return Math.max(most, sum);
    }, 0);
  }

  // How full a class's week is. extras: how many of its subjects can take one more period.
  function fullness(school, item) {
    const total = weekLength(school, item.shift), set = periodsSet(school, item);
    const extras = coursesOf(school, item).filter((course) => course.extra).length;
    const empty = total - set;
    return { total, set, empty, extras, missing: Math.max(0, empty - extras), over: Math.max(0, -empty),
      ready: empty >= 0 && extras >= empty };
  }

  const courseFor = (school, name, subject) =>
    school.courses.find((course) => course.subject === subject && course.classes.indexOf(name) >= 0);

  // Which classes take this course together. A class that joins loses its own course in the subject; one that leaves
  // gets its own again, with the same number of periods.
  function joinClasses(school, course, names) {
    names.filter((name) => course.classes.indexOf(name) < 0).forEach((name) => {
      const own = courseFor(school, name, course.subject);
      if (!own) return;
      if (own.classes.length > 1) own.classes = own.classes.filter((other) => other !== name);
      else removeCourse(school, own);
    });
    const leaving = course.classes.filter((name) => names.indexOf(name) < 0);
    course.classes = names.slice();
    leaving.forEach((name) => {
      const own = addCourse(school, course.subject, [name], ownPeriods(course));
      own.extra = course.extra;
    });
  }

  // Gives another class the same subjects and periods. Joined courses stay as they are, in both classes.
  function copyCourses(school, from, to) {
    school.courses.filter((c) => c.classes.length === 1 && c.classes[0] === to.name)
      .forEach((course) => removeCourse(school, course));
    school.courses.filter((c) => c.classes.length === 1 && c.classes[0] === from.name).forEach((course) => {
      if (courseFor(school, to.name, course.subject)) return;
      const copy = addCourse(school, course.subject, [to.name], ownPeriods(course));
      copy.extra = course.extra;
    });
  }

  T.school = {
    WEEK, slot, has, tidy, newSchool, isEmpty, countKept, setsUnder, inShift, weekLength, toggleSlot, addDay, removeDay,
    addPeriod, removePeriod, toggleBreak, setTwoShifts, addSubject, renameSubject, removeSubject, addTeacher,
    renameTeacher, removeTeacher, addClass, renameClass, removeClass, periodsOf, ownPeriods, addCourse, removeCourse, setPeriods,
    setAdded, setExtra, settle, setDoubles, splitDoubles,
    coursesOf, periodsSet, fullness, courseFor, joinClasses, copyCourses, containers,
  };
})(Timetables);
