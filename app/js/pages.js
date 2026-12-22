// The pages. Each is a function that returns the elements of a page; #/week, #/teacher/2... in the address choose one.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const S = T.school;
  const { h, t, names, ask, askRemove, top, choice, step, grid, addBox, nameBox } = T.ui;

  const KEY = "timetables:school"; // the school's .fet file, in the browser's storage
  const SOURCE = "https://github.com/togetherings-org/timetables";
  let school = S.newSchool(), saved = true, timer = null;
  let joining = null, adding = false, drawn = "";

  // ---- Keeping the school on this device

  function store() {
    clearTimeout(timer);
    timer = null;
    const before = saved;
    try { localStorage.setItem(KEY, T.fet.write(school)); saved = true; } catch (error) { saved = false; }
    if (saved !== before) draw();
  }

  function load() {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch (error) { saved = false; }
    if (!text) return;
    try { school = T.fet.read(text); } catch (error) {
      // Never write over something that can't be read: keep it beside the new one.
      try { localStorage.setItem(KEY + ":unreadable", text); } catch (e) { /* nothing more to do */ }
    }
  }

  // Every change to the school goes through here. what() returns nothing, or why it couldn't be done.
  function change(what) {
    const problem = what();
    if (problem) return problem;
    S.settle(school);
    if (T.engine.running()) { interrupted = true; T.engine.stop(); } // it was working on the school as it was
    result = null;
    clearTimeout(timer);
    timer = setTimeout(store, 400);
    draw();
    return null;
  }

  const go = (address) => { location.hash = address; };

  // ---- The start

  function startPage() {
    const empty = S.isEmpty(school);
    const noSubjects = school.teachers.filter((teacher) => !teacher.subjects.length).length;
    const notReady = school.classes.filter((item) => !S.fullness(school, item).ready).length;
    const row = (address, title, about, state) => h("li", null, h("a", { href: address, id: "to" + address.slice(2) },
      h("span", { class: "main" }, h("strong", null, title), h("span", { class: "note" }, about)),
      h("span", { class: "state " + state }, t("start." + state))));
    const sharing = T.who.status(school);
    const both = (a, b) => (b ? t("list.join", { a, b }) : a);
    const kept = school.kept.time.length + school.kept.space.length;
    return [
      h("header", { class: "banner" }, h("p", null, t("app.name")), h("h1", null, school.name || t("app.noName")),
        h("p", { class: saved ? "" : "bad" }, t(saved ? "save.saved" : "save.failed"))),
      h("ul", { class: "rows" },
        row("#/week", t("start.week"), both(t("count.days", { n: school.days.length }),
          t("count.periods", { n: S.inShift(school, 0).length })), empty ? "check" : "done"),
        row("#/subjects", t("start.subjects"), t("count.subjects", { n: school.subjects.length }),
          school.subjects.length ? "done" : "todo"),
        row("#/teachers", t("start.teachers"), both(t("count.teachers", { n: school.teachers.length }),
          noSubjects ? t("count.teachersCheck", { n: noSubjects }) : ""),
        !school.teachers.length ? "todo" : noSubjects ? "check" : "done"),
        row("#/classes", t("start.classes"), both(t("count.classes", { n: school.classes.length }),
          notReady ? t("count.classesCheck", { n: notReady }) : ""),
        !school.classes.length ? "todo" : notReady ? "check" : "done"),
        row("#/who", t("who.title"), school.courses.length ? whoCount() : t("who.about"), !sharing.started ? "todo" : sharing.ready ? "done" : "check"),
        row("#/timetable", t("table.title"), !school.timetable ? t("table.about") : madeOn(),
          !school.timetable ? "todo" : T.check.problems(school).length ? "check" : "done")),
      T.device.startPart(),
      h("div", { class: "part" }, h("p", { class: "note" }, t("start.next")),
        kept ? h("p", { class: "note" }, t("start.kept", { n: kept })) : null),
      h("div", { class: "part" }, h("label", { for: "school" }, t("start.nameLabel")),
        h("input", { type: "text", id: "school", autocomplete: "off", maxlength: 100, value: school.name,
          onchange: (event) => { const name = S.tidy(event.target.value); change(() => { school.name = name; }); } })),
      h("div", { class: "part" }, h("h2", null, t("start.files")),
        h("button", { class: "button", type: "button", id: "save", onclick: saveFile }, t("start.saveFile")),
        h("p", { class: "note" }, t("start.saveNote")),
        !empty && T.device.canSend() ? [h("button", { class: "button", type: "button", id: "send", onclick: () =>
          T.device.send(fileName(), T.fet.write(school, { rules: true })).then((sent) => { if (!sent) ask(t("share.failed")); }) }, t("share.school")),
        h("p", { class: "note" }, t("share.schoolNote"))] : null,
        h("button", { class: "button", type: "button", id: "open", onclick: () => document.getElementById("file").click() }, t("start.openFile")),
        h("input", { type: "file", id: "file", class: "hidden", tabindex: -1, "aria-hidden": "true", onchange: openFile }),
        empty ? null : h("button", { class: "button remove", type: "button", id: "new", onclick: startAgain }, t("start.newSchool"))),
      h("p", { class: "part note" }, t("start.about"), " ", h("a", { href: SOURCE }, t("start.source"))),
    ];
  }

  const fileName = () => (school.name || t("start.fileName")).replace(/[\\/:*?"<>|]+/g, " ").trim() || t("start.fileName");

  function saveFile() {
    const url = URL.createObjectURL(new Blob([T.fet.write(school, { rules: true })], { type: "application/octet-stream" }));
    const link = h("a", { href: url, download: fileName() + ".fet" });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function openFile(event) {
    const file = event.target.files[0], reader = new FileReader();
    event.target.value = "";
    if (!file) return;
    reader.onerror = () => ask(t("open.broken"));
    reader.onload = () => {
      let opened;
      try { opened = T.fet.read(reader.result); } catch (error) {
        ask(t(error.key || "open.broken"));
        return;
      }
      const use = () => { previous = null; change(() => { school = opened; }); };
      if (S.isEmpty(school)) use();
      else ask(t("start.openQuestion"), t("ask.replace")).then((yes) => { if (yes) use(); });
    };
    reader.readAsText(file);
  }

  function startAgain() {
    ask(t("start.newQuestion"), t("ask.remove")).then((yes) => { if (yes) { previous = null; change(() => { school = S.newSchool(); }); } });
  }

  // ---- The week

  function weekPage() {
    const two = school.twoShifts, shifts = two ? [0, 1] : [0];
    const days = S.WEEK.concat(school.days.filter((day) => S.WEEK.indexOf(day) < 0));
    const ownNames = school.days.some((day) => S.WEEK.indexOf(day) < 0); // "Day 1", from a FET file
    const removing = (kind, name, what) => {
      const kept = S.countKept(school, kind, [name]);
      if (!kept) change(what); else askRemove(t("teacher.removeQuestion", { name }), kept).then((yes) => { if (yes) change(what); });
    };
    return [top(t("week.title"), "#/"),
      h("section", { class: "part" }, h("h2", null, t("week.shifts")),
        h("div", { class: "choices" },
          choice("one", t("week.one"), !two, () => {
            if (two) ask(t("week.oneQuestion"), t("ask.change")).then((yes) => { if (yes) change(() => S.setTwoShifts(school, false)); });
          }),
          choice("two", t("week.two"), two, () => change(() => S.setTwoShifts(school, true)))),
        two ? h("p", { class: "note" }, t("week.shiftNote")) : null),
      ownNames ? null : h("section", { class: "part" }, h("h2", null, t("week.days")), h("div", { class: "chips" },
        days.map((day) => {
          const on = school.days.indexOf(day) >= 0;
          return choice("day-" + day, day.slice(0, 3), on, () => {
            if (!on) change(() => S.addDay(school, day));
            else if (school.days.length > 1) removing("Day", day, () => S.removeDay(school, day));
          }, day);
        }))),
      shifts.map((shift) => {
        const periods = S.inShift(school, shift), last = periods[periods.length - 1].name;
        return h("section", { class: "part" },
          h("h2", null, t(!two ? "week.periods" : shift ? "week.afternoonPeriods" : "week.morningPeriods")),
          step("count" + shift, t("week.perDay"), periods.length,
            periods.length > 1 ? () => removing("Hour", last, () => S.removePeriod(school, shift)) : null,
            periods.length < 16 ? () => change(() => S.addPeriod(school, shift)) : null),
          h("p", { class: "note" }, t("week.blockNote")),
          grid(school, shift, school.blocked, {}, t("grid.off"), (day, period) => change(() => S.toggleSlot(school.blocked, day, period))),
          h("strong", null, t("week.total", { n: S.weekLength(school, shift) })),
          h("h2", null, t("week.breaks")), h("p", { class: "note" }, t("week.breakNote")),
          h("div", { class: "chips" }, periods.slice(0, -1).map((period, n) =>
            choice("break" + shift + "-" + n, String(n + 1), S.has(school.breaks, period.name),
              () => change(() => S.toggleBreak(school, period.name)), t("week.afterPeriod", { n: n + 1 })))));
      }),
      h("section", { class: "part" }, h("h2", null, t("week.each")),
        h("div", { class: "choices" },
          choice("different", t("week.different"), !school.sameEveryDay, () => change(() => { school.sameEveryDay = false; })),
          choice("same", t("week.same"), school.sameEveryDay, () => change(() => { school.sameEveryDay = true; }))),
        h("p", { class: "note" }, t(school.sameEveryDay ? "week.sameNote" : "week.differentNote")))];
  }

  // ---- Lists of subjects, teachers, and classes

  function listPage(title, none, addWords, items, row, add) {
    return [top(title, "#/"),
      addBox("add", addWords, (name) => change(() => add(name))),
      items.length ? h("ul", { class: "rows" }, items.map(row)) : h("p", { class: "part note" }, none)];
  }

  const listRow = (address, title, about, state) => h("li", null, h("a", { href: address, id: "row" + address.slice(2) },
    h("span", { class: "main" }, h("strong", null, title), about ? h("span", { class: "note" }, about) : null),
    state ? h("span", { class: "state " + state }, t("start." + state)) : null));

  const subjectsPage = () => listPage(t("subjects.title"), t("subjects.none"), t("subjects.add"), school.subjects,
    (subject, n) => listRow("#/subject/" + n, subject.name), (name) => S.addSubject(school, name));

  function subjectPage(n) {
    const subject = school.subjects[n];
    if (!subject) return null;
    return [top(t("subject.title"), "#/subjects"),
      nameBox(subject.name, (name) => change(() => S.renameSubject(school, subject, name))),
      h("div", { class: "part" }, h("button", { class: "button remove", type: "button", id: "remove", onclick: () => {
        askRemove(t("subject.removeQuestion", { name: subject.name }), S.countKept(school, "Subject", [subject.name]))
          .then((yes) => { if (yes) { change(() => S.removeSubject(school, subject)); go("#/subjects"); } });
      } }, t("subject.remove")))];
  }

  const teachersPage = () => listPage(t("teachers.title"), t("teachers.none"), t("teachers.add"), school.teachers,
    (teacher, n) => listRow("#/teacher/" + n, teacher.name, teacher.subjects.join(", ") || t("teachers.noSubjects"),
      teacher.subjects.length ? "" : "check"), (name) => S.addTeacher(school, name));

  function teacherPage(n) {
    const teacher = school.teachers[n];
    if (!teacher) return null;
    // A teacher who works in both shifts can have more periods than one class.
    const all = (school.twoShifts ? [0, 1] : [0]).reduce((sum, shift) => sum + S.weekLength(school, shift), 0);
    const { most, fewest } = teacher;
    const set = (part, value) => () => change(() => { teacher[part] = value; });
    const known = school.subjects.map((subject) => subject.name);
    const subjects = known.concat(teacher.subjects.filter((name) => known.indexOf(name) < 0));
    return [top(t("teacher.title"), "#/teachers"),
      nameBox(teacher.name, (name) => change(() => S.renameTeacher(school, teacher, name))),
      h("section", { class: "part" }, h("h2", null, t("teacher.canTeach")),
        subjects.length ? h("div", { class: "chips" }, subjects.map((name, i) => {
          const at = teacher.subjects.indexOf(name);
          return choice("subject" + i, name, at >= 0, () => change(() => {
            if (at >= 0) teacher.subjects.splice(at, 1); else teacher.subjects.push(name);
          }));
        })) : [h("p", { class: "note" }, t("teacher.noSubjects")), h("a", { class: "button", href: "#/subjects" }, t("start.subjects"))]),
      h("section", { class: "part" }, h("h2", null, t("teacher.periods")),
        step("most", t("teacher.most"), most === null ? t("teacher.any") : most,
          most === null ? set("most", all) : most > Math.max(1, fewest) ? set("most", most - 1) : null,
          most === null ? null : set("most", most >= all ? null : most + 1), null,
          (n) => set("most", n === null || n > all ? null : Math.max(1, fewest, n))()),
        step("fewest", t("teacher.fewest"), fewest, fewest > 0 ? set("fewest", fewest - 1) : null,
          fewest < (most === null ? all : most) ? set("fewest", fewest + 1) : null, null,
          (n) => set("fewest", Math.min(n || 0, most === null ? all : most))())),
      h("section", { class: "part" }, h("h2", null, t("teacher.row")), h("p", { class: "note" }, t("teacher.rowNote")),
        h("div", { class: "choices" }, ["wanted", "either", "never"].map((row) =>
          choice(row, t("teacher." + row), teacher.row === row, set("row", row))))),
      h("section", { class: "part" }, h("h2", null, t("teacher.away", { name: teacher.name })),
        h("p", { class: "note" }, t("teacher.awayNote")),
        (school.twoShifts ? [0, 1] : [0]).map((shift) => [
          school.twoShifts ? h("strong", null, t(shift ? "week.afternoon" : "week.morning")) : null,
          grid(school, shift, teacher.away, school.blocked, t("grid.away"), (day, period) =>
            change(() => S.toggleSlot(teacher.away, day, period)))])),
      h("div", { class: "part" }, h("button", { class: "button remove", type: "button", id: "remove", onclick: () => {
        askRemove(t("teacher.removeQuestion", { name: teacher.name }), S.countKept(school, "Teacher", [teacher.name]))
          .then((yes) => { if (yes) { change(() => S.removeTeacher(school, teacher)); go("#/teachers"); } });
      } }, t("teacher.remove")))];
  }

  // ---- Classes

  // What a class still needs, in words.
  function fullnessWords(full, subjects) {
    if (full.over) return t("class.over", { n: full.over });
    if (!full.empty) return t("class.full");
    if (full.missing) {
      return t("class.empty", { n: full.empty }) + " " +
        (full.missing > subjects - full.extras ? t("class.addMore") : t("class.mark", { n: full.missing }));
    }
    return t("class.fill", { n: full.empty, extras: t("count.subjects", { n: full.extras }) });
  }

  const classesPage = () => listPage(t("classes.title"), t("classes.none"), t("classes.add"), school.classes, (item, n) => {
    const full = S.fullness(school, item);
    return listRow("#/class/" + n, item.name, t("class.set", { set: full.set, total: full.total }), full.ready ? "done" : "check");
  }, (name) => S.addClass(school, name));

  function classPage(n) {
    const item = school.classes[n];
    if (!item) return null;
    const full = S.fullness(school, item), courses = S.coursesOf(school, item), words = fullnessWords(full, courses.length);
    const left = school.subjects.filter((subject) => !courses.some((c) => c.subject === subject.name && c.classes.indexOf(item.name) >= 0));
    // The bar has a piece for each period: subjects in two blues, then extras, then empty ones.
    const pieces = [];
    courses.forEach((course, i) => { for (let k = S.ownPeriods(course); k > 0; k -= 1) pieces.push(i % 2 ? "b" : ""); });
    pieces.length = Math.min(pieces.length, full.set);
    for (let k = 0; k < full.over; k += 1) pieces[pieces.length - 1 - k] = "over";
    for (let k = 0; k < full.empty; k += 1) pieces.push(k < full.extras ? "extra" : "none");
    return [top(item.name, "#/classes"),
      h("div", { class: "fill" }, h("strong", null, t("class.set", { set: full.set, total: full.total })),
        h("div", { class: "bar", "aria-hidden": "true" }, pieces.slice(0, 120).map((piece) => h("i", { class: piece }))),
        h("p", { class: "problem" + (full.ready ? " good" : ""), role: "status" }, words)),
      courses.length ? h("div", { class: "subject head" }, h("span", null, t("class.subject")), h("span", null, t("class.periods")),
        h("span", null, t("class.extra"))) : null,
      courses.map((course) => courseRow(item, course)),
      h("div", { class: "part" },
        courses.length ? h("p", { class: "note" }, t("class.extraNote")) : null,
        adding || !courses.length ? [h("h2", null, t("class.addSubjects")),
          !school.subjects.length ? [h("p", { class: "note" }, t("teacher.noSubjects")), h("a", { class: "button", href: "#/subjects" }, t("start.subjects"))]
            : h("p", { class: "note" }, t(left.length ? "class.addNote" : "class.allAdded")),
          h("div", { class: "chips" }, left.map((subject) => choice("add-" + school.subjects.indexOf(subject), subject.name, false,
            () => { adding = true; change(() => { S.addCourse(school, subject.name, [item.name], 3); }); }))),
          courses.length ? h("button", { class: "button", type: "button", id: "added", onclick: () => { adding = false; draw(); } }, t("class.done")) : null]
          : h("button", { class: "button", type: "button", id: "adding", onclick: () => { adding = true; draw(); } }, t("class.addSubjects")),
        courses.length ? [h("a", { class: "button", href: "#/join/" + n }, t("class.join")),
          h("a", { class: "button", href: "#/copy/" + n }, t("class.copy"))] : null),
      school.twoShifts ? h("section", { class: "part" }, h("h2", null, t("class.shift")), h("div", { class: "choices" },
        [0, 1].map((shift) => choice("shift" + shift, t(shift ? "week.afternoon" : "week.morning"), item.shift === shift,
          () => change(() => { item.shift = shift; }))))) : null,
      nameBox(item.name, (name) => change(() => S.renameClass(school, item, name))),
      h("div", { class: "part" }, h("button", { class: "button remove", type: "button", id: "remove", onclick: () => {
        askRemove(t("class.removeQuestion", { name: item.name }), S.countKept(school, "Students", S.setsUnder(school, item.name)))
          .then((yes) => { if (yes) { change(() => S.removeClass(school, item)); go("#/classes"); } });
      } }, t("class.remove")))];
  }

  function courseRow(item, course) {
    const id = "course" + school.courses.indexOf(course), count = S.ownPeriods(course), name = course.subject;
    const others = course.classes.filter((other) => other !== item.name);
    const mine = others.length < course.classes.length;
    const fewer = () => {
      if (count > 1) { change(() => S.setPeriods(school, course, count - 1)); return; }
      const kept = S.countKept(school, "Activity_Id", course.lessons.map((lesson) => String(lesson.id)));
      askRemove(t("class.removeSubject", { subject: name, name: names(course.classes) }), kept)
        .then((yes) => { if (yes) change(() => S.removeCourse(school, course)); });
    };
    return h("div", { class: "subject" },
      h("div", { class: "name" }, name,
        others.length ? h("span", null, t(mine ? "class.with" : "class.only", { names: names(others) })) : null,
        course.teachers.length ? h("span", null, names(course.teachers)) : null),
      step(id, name, count, fewer, () => change(() => S.setPeriods(school, course, count + 1)), name),
      choice(id + "-extra", t(course.extra ? "class.yes" : "class.no"), course.extra,
        () => change(() => S.setExtra(school, course, !course.extra)), t("class.extraLabel", { name })));
  }

  function joinPage(n) {
    const item = school.classes[n];
    if (!item) return null;
    const courses = S.coursesOf(school, item).filter((course) => course.classes.indexOf(item.name) >= 0);
    if (courses.indexOf(joining) < 0) joining = courses.find((course) => course.classes.length > 1) || null;
    const others = school.classes.filter((other) => other !== item && other.shift === item.shift);
    const back = "#/class/" + n;
    return [top(t("join.title"), back), h("p", { class: "part note" }, t("join.note")),
      h("section", { class: "part" }, h("h2", null, t("join.subject")), h("div", { class: "chips" }, courses.map((course, i) =>
        choice("join-subject" + i, course.subject, course === joining, () => { joining = course; draw(); })))),
      joining ? h("section", { class: "part" }, h("h2", null, t("join.with", { name: item.name })),
        others.length ? h("div", { class: "chips" }, others.map((other, i) => {
          const on = joining.classes.indexOf(other.name) >= 0;
          return choice("join-class" + i, other.name, on, () => change(() => S.joinClasses(school, joining,
            on ? joining.classes.filter((name) => name !== other.name) : joining.classes.concat(other.name))));
        })) : h("p", { class: "note" }, t("join.none")),
        h("p", { class: "note" }, t("join.replaces"))) : null,
      h("div", { class: "part" }, h("a", { class: "button main", href: back }, t("join.done")))];
  }

  let copying = [];
  function copyPage(n) {
    const item = school.classes[n];
    if (!item) return null;
    const back = "#/class/" + n, others = school.classes.filter((other) => other !== item);
    copying = copying.filter((other) => others.indexOf(other) >= 0);
    return [top(t("copy.title", { name: item.name }), back), h("p", { class: "part note" }, t("copy.note")),
      h("div", { class: "part" }, h("div", { class: "chips" }, others.map((other, i) => {
        const on = copying.indexOf(other) >= 0;
        return choice("copy" + i, other.name, on, () => {
          copying = on ? copying.filter((c) => c !== other) : copying.concat(other);
          draw();
        });
      })), h("button", { class: "button main", type: "button", id: "copy", disabled: !copying.length, onclick: () => {
        const to = copying;
        copying = [];
        change(() => to.forEach((other) => S.copyCourses(school, item, other)));
        go(back);
      } }, t("copy.button")))];
  }

  // ---- Who teaches what

  let showAll = false, others = false, busy = false;
  const whoCount = () => t("who.count", { n: school.courses.filter((c) => c.teachers.length).length, all: school.courses.length });

  function share(keep) {
    busy = true;
    draw();
    // A moment for the button to change first: on a slow phone, this takes a few seconds.
    setTimeout(() => { busy = false; change(() => T.who.shareOut(school, keep)); }, 60);
  }

  const loadWords = (load) => (load.limit === null ? t("count.periods", { n: load.load }) : t("who.load", { n: load.load, most: load.limit })) +
    (load.over ? ", " + t("who.tooMany", { n: load.over }) : load.under ? ", " + t("who.tooFew", { n: load.under }) : "");

  function whoPage() {
    const now = T.who.status(school);
    const head = [top(t("who.title"), "#/")];
    if (!school.courses.length || !school.teachers.length) {
      return head.concat(h("div", { class: "part" }, h("p", null, t("who.first")),
        h("a", { class: "button", href: "#/teachers" }, t("start.teachers")), h("a", { class: "button", href: "#/classes" }, t("start.classes"))));
    }
    const missing = school.subjects.map((s) => s.name).filter((name) =>
      now.none.some((course) => course.subject === name) && !T.who.canTeach(school, name).length);
    const all = T.who.loads(school);
    const most = Math.max.apply(null, all.map((l) => Math.max(l.load, l.limit || 0)).concat(1));
    // The ones to look at first, then the busiest.
    const people = all.slice().sort((a, b) => b.over - a.over || b.under - a.under || b.load - a.load);
    const shown = showAll || people.length < 9 ? people : people.slice(0, 6);
    const tip = now.over.length ? T.who.suggest(school) : null;
    const left = now.none.length - now.none.filter((course) => missing.indexOf(course.subject) >= 0).length;
    const button = (id, words, main, tap) => h("button", { class: main ? "button main" : "button", type: "button", id, disabled: busy, onclick: tap }, words);
    return head.concat(
      h("div", { class: "fill" }, h("strong", null, whoCount()),
        now.ready ? h("p", { class: "problem good", role: "status" }, t("who.ready")) : null,
        missing.length ? h("p", { class: "problem" }, t("who.nobody", { names: names(missing) })) : null,
        now.started && now.waiting ? h("p", { class: "problem" }, t("who.waiting", { n: now.waiting })) : null),
      h("div", { class: "part" },
        !now.started ? h("p", { class: "note" }, t("who.note")) : null,
        !now.started || left || now.waiting ? button("rest", t(busy ? "who.busy" : now.started ? "who.rest" : "who.share"), true, () => share(true)) : null,
        now.started ? button("again", t(busy ? "who.busy" : "who.again"), false, () =>
          ask(t("who.againQuestion"), t("who.again"), null, true).then((yes) => { if (yes) share(false); })) : null),
      now.over.length ? h("div", { class: "part tip" }, tip ? [
        h("p", null, t("who.tip", { from: tip.from.name, n: tip.over, subject: tip.course.subject, name: names(tip.course.classes), to: tip.to.name })),
        button("move", t("who.move", { to: tip.to.name }), false, () => change(() => T.who.choose(tip.course, tip.to.name)))]
        : h("p", null, t("who.noTip", { names: names(now.over.map((l) => l.teacher.name)) }))) : null,
      h("section", { class: "part" }, h("h2", null, t("teacher.periods")),
        shown.map((l) => h("div", { class: "load" },
          h("strong", null, l.teacher.name), h("span", { class: l.over || l.under ? "bad" : "" }, loadWords(l)),
          h("div", { class: "track", "aria-hidden": "true" }, h("i", { class: l.over ? "over" : "", style: "width: " + 100 * l.load / most + "%" }),
            l.limit === null ? null : h("b", { style: "left: " + 100 * l.limit / most + "%" })))),
        all.some((l) => l.limit !== null) ? h("p", { class: "note" }, t("who.line")) : null,
        shown.length < people.length ? h("button", { class: "button", type: "button", id: "all", onclick: () => { showAll = true; draw(); } },
          t("who.more", { n: people.length - shown.length })) : null),
      h("ul", { class: "rows" }, school.classes.map((item, n) => {
        const courses = S.coursesOf(school, item), done = courses.filter((c) => c.teachers.length).length;
        return listRow("#/whoclass/" + n, item.name, t("who.count", { n: done, all: courses.length }),
          !courses.length || done < courses.length ? "todo" : T.who.stillEmpty(school, item) ? "check" : "done");
      })));
  }

  function whoClassPage(n) {
    const item = school.classes[n];
    if (!item) return null;
    return [top(item.name, "#/who"), h("p", { class: "part note" }, t("who.lockNote")),
      S.coursesOf(school, item).map((course) => {
        const at = school.courses.indexOf(course), away = course.classes.filter((name) => name !== item.name);
        const who = course.teachers.length ? names(course.teachers) : t("who.choose");
        return h("div", { class: "who" }, h("div", { class: "name" }, course.subject,
          h("span", null, t("count.periods", { n: S.ownPeriods(course) }) + (course.added ? " " + t("who.extra") : "")),
          away.length ? h("span", null, t(away.length < course.classes.length ? "class.with" : "class.only", { names: names(away) })) : null),
        h("a", { class: "choice" + (course.teachers.length ? "" : " empty"), id: "who" + at, href: "#/pick/" + at + "/" + n,
          "aria-label": t("who.label", { subject: course.subject, who }) }, who),
        course.teachers.length ? choice("lock" + at, t(course.locked ? "who.locked" : "who.lock"), course.locked,
          () => change(() => { course.locked = !course.locked; }), t("who.lockLabel", { subject: course.subject })) : h("span"));
      })];
  }

  function pickPage(at, n) {
    const course = school.courses[at], item = school.classes[n];
    if (!course || !item) return null;
    const back = "#/whoclass/" + n, all = T.who.loads(school).sort((a, b) => a.load - b.load);
    const pick = (name) => () => { change(() => T.who.choose(course, name)); go(back); };
    const row = (l) => h("button", { class: "person", type: "button", id: "pick" + school.teachers.indexOf(l.teacher),
      "aria-pressed": course.teachers.indexOf(l.teacher.name) >= 0 ? "true" : "false", onclick: pick(l.teacher.name) },
    h("strong", null, l.teacher.name), h("span", null, loadWords(l)));
    const can = all.filter((l) => l.teacher.subjects.indexOf(course.subject) >= 0), rest = all.filter((l) => can.indexOf(l) < 0);
    return [top(t("who.pick", { subject: course.subject, name: names(course.classes) }), back),
      h("section", { class: "part" }, h("h2", null, t("who.can", { subject: course.subject })),
        can.length ? can.map(row) : h("p", { class: "note" }, t("who.nobodyCan"))),
      rest.length ? h("section", { class: "part" }, others ? [h("h2", null, t("who.others")), rest.map(row)]
        : h("button", { class: "button", type: "button", id: "others", onclick: () => { others = true; draw(); } }, t("who.showOthers"))) : null,
      course.teachers.length ? h("div", { class: "part" },
        h("button", { class: "button remove", type: "button", id: "nobody", onclick: pick("") }, t("who.clear"))) : null];
  }

  // ---- The timetable

  // progress: while the engine runs; result: why the last run made nothing; previous: the timetable before this one.
  let progress = null, result = null, previous = null, interrupted = false, dayShown = "";

  function madeOn() {
    const parts = school.timetable.made.split("-").map(Number);
    if (parts.length < 3) return t("table.fromFile");
    return t("table.made", { date: new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) });
  }

  // A problem or a note as a sentence. Lists of classes and teachers become words.
  function sentence(item) {
    const values = Object.assign({}, item.values);
    if (Array.isArray(values.name)) values.name = names(values.name);
    if (values.sizes) values.sizes = values.sizes.join(" or ");
    return t(item.key, values);
  }

  async function makeTimetable() {
    if (T.engine.running()) return;
    clearTimeout(timer); // the school is safe before the hard work starts
    store();
    const mine = school, job = T.solve.prepare(school), began = Date.now();
    result = null;
    interrupted = false;
    progress = { placed: 0, lessons: job.lessons, seconds: 0 };
    const show = () => {
      if (!progress) return;
      progress.seconds = Math.round((Date.now() - began) / 1000);
      const part = document.getElementById("progress");
      if (part) part.parentNode.replaceChild(progressPart(), part);
    };
    const clock = setInterval(show, 1000);
    draw();
    const reply = await T.engine.run(job.fet, (placed) => { if (progress) progress.placed = placed; });
    clearInterval(clock);
    progress = null;
    if (reply.ok && school === mine && !interrupted) {
      const before = school.timetable;
      change(() => T.solve.use(school, job.finish(T.solve.places(reply.activities))));
      previous = before;
    } else if (interrupted) {
      result = { key: "make.changed" };
    } else if (!reply.stopped) {
      const known = {};
      if (!school.sameEveryDay) school.courses.forEach((course) => course.lessons.forEach((lesson) => { known[lesson.id] = course; }));
      const trouble = (reply.trouble || []).map((id) => known[id]).filter((course, n, list) => course && list.indexOf(course) === n);
      result = { key: reply.key || (reply.error ? "make.failed" : "make." + reply.reason), trouble: trouble.slice(0, 3), log: reply.reason === "refused" ? reply.log : "" };
    }
    draw();
  }

  function progressPart() {
    const { placed, lessons, seconds } = progress, share = Math.min(100, 100 * placed / Math.max(1, lessons));
    return h("div", { id: "progress" }, h("strong", { role: "status" }, t(placed ? "make.placed" : "make.starting", { n: placed, all: lessons })),
      h("div", { class: "track", "aria-hidden": "true" }, h("i", { style: "width: " + share + "%" })),
      h("p", { class: "note" }, t("make.seconds", { n: seconds })));
  }

  const makeButton = (words, main) => h("button", { class: main ? "button main" : "button", type: "button", id: "make", onclick: makeTimetable }, words);

  function resultPart() {
    if (!result) return null;
    const few = result.key === "make.time" || result.key === "make.impossible";
    return h("div", { class: "part tip", role: "status" }, h("strong", null, t(result.key, { n: T.engine.minutes })),
      result.trouble && result.trouble.length ? [h("p", null, t("make.trouble")), h("ul", null, result.trouble.map((course) =>
        h("li", null, t(course.teachers.length ? "make.lessonWith" : "make.lesson", { subject: course.subject, name: names(course.classes), teacher: names(course.teachers) }))))] : null,
      result.log ? h("p", { class: "note" }, result.log) : null,
      few ? h("p", null, t("make.room")) : result.key === "make.failed" ? h("p", null, t("make.elsewhere")) : null);
  }

  function timetablePage() {
    const head = [top(t("table.title"), "#/")], table = school.timetable;
    if (progress) {
      return head.concat(h("div", { class: "part" }, progressPart(), h("p", null, t("make.keepOpen")),
        h("button", { class: "button", type: "button", id: "stop", onclick: () => T.engine.stop() }, t("make.stop"))));
    }
    const first = T.solve.before(school), waiting = T.who.status(school).waiting;
    const problems = table ? T.check.problems(school) : [], notes = table ? T.check.notes(school) : [];
    const listed = (items, words) => h("ul", { class: "found" }, items.slice(0, 8).map((item) => h("li", null, sentence(item))),
      items.length > 8 ? h("li", null, t(words, { n: items.length - 8 })) : null);
    const fix = first.length ? [h("div", { class: "part tip" }, h("strong", null, t("make.first"))),
      h("ul", { class: "rows" }, first.slice(0, 8).map((item, n) => h("li", null, h("a", { href: item.page, id: "fix" + n },
        h("span", { class: "main" }, sentence(item)), h("span", { class: "state check" }, t("start.check"))))))] : null;
    if (!table) {
      return head.concat(resultPart(), fix, first.length ? null : h("div", { class: "part" }, h("p", { class: "note" }, t("make.note")),
        waiting ? h("p", { class: "note" }, t("make.waiting", { n: waiting })) : null, makeButton(t(result ? "make.again" : "make.make"), true)));
    }
    return head.concat(
      h("div", { class: "fill" }, h("strong", null, madeOn()),
        h("p", { class: "problem" + (problems.length ? "" : " good"), role: "status" }, t(problems.length ? "table.wrong" : "table.good"))),
      resultPart(),
      problems.length ? h("div", { class: "part tip" }, listed(problems, "table.more")) : null,
      fix,
      h("div", { class: "part" },
        h("a", { class: "button", href: "#/print/classes" }, t("print.classes")), h("a", { class: "button", href: "#/print/teachers" }, t("print.teachers")),
        first.length ? null : makeButton(t(problems.length ? "make.again" : "make.different"), problems.length > 0),
        previous ? h("button", { class: "button", type: "button", id: "previous", onclick: () => {
          const now = school.timetable, back = previous;
          change(() => { school.timetable = back; });
          previous = now;
          draw();
        } }, t("make.previous")) : null),
      h("h2", { class: "listed" }, t("start.classes")),
      h("ul", { class: "rows" }, school.classes.map((item, n) => listRow("#/week-of/class/" + n, item.name))),
      h("h2", { class: "listed" }, t("start.teachers")),
      h("ul", { class: "rows" }, school.teachers.map((teacher, n) => listRow("#/week-of/teacher/" + n, teacher.name))),
      notes.length ? h("section", { class: "part" }, h("h2", null, t("table.notes")), listed(notes, "table.more")) : null);
  }

  // One period of one day, in words: [{ main, about }].
  function inSlot(week, key, who, teacher) {
    return (week[key] || []).map((entry) => {
      const { course } = entry;
      if (teacher) return { main: names(course.classes), about: course.subject };
      const others = course.classes.filter((name) => name !== who.name), whole = others.length < course.classes.length;
      return { main: course.subject, about: [names(course.teachers), others.length ? t(whole ? "class.with" : "class.only", { names: names(others) }) : ""].filter(Boolean).join(", ") };
    });
  }

  // Why nothing is there.
  const nothing = (key, who, teacher) => (S.has(school.blocked, key) ? t("grid.off") : teacher && S.has(who.away, key) ? t("grid.away") : t(teacher ? "table.free" : "table.none"));

  // The periods to show: the class's shift, or for a teacher, the shifts they have lessons in.
  function periodsFor(who, teacher, week) {
    if (!teacher) return S.inShift(school, who.shift);
    const busy = school.periods.filter((p) => school.days.some((day) => S.has(week, S.slot(day, p.name)))).map((p) => p.shift);
    return school.periods.filter((p) => busy.indexOf(p.shift) >= 0 || (!busy.length && !p.shift));
  }

  function weekTable(who, teacher) {
    const week = teacher ? T.check.teacherWeek(school, who) : T.check.classWeek(school, who), periods = periodsFor(who, teacher, week);
    return h("table", { class: "week" }, h("caption", null, who.name),
      h("thead", null, h("tr", null, h("td"), school.days.map((day) => h("th", { scope: "col" }, day)))),
      h("tbody", null, periods.map((period, n) => [h("tr", null, h("th", { scope: "row" }, period.name), school.days.map((day) => {
        const key = S.slot(day, period.name), there = inSlot(week, key, who, teacher);
        return h("td", { class: there.length > 1 ? "two" : there.length ? "" : "nothing" }, there.length
          ? there.map((entry) => h("div", null, h("strong", null, entry.main), h("span", null, entry.about))) : nothing(key, who, teacher));
      })), S.has(school.breaks, period.name) && n < periods.length - 1 ? h("tr", { class: "pause" }, h("td", { colspan: school.days.length + 1 }, t("grid.break"))) : null])));
  }

  function weekOfPage(kind, n) {
    const teacher = kind === "teacher", who = (teacher ? school.teachers : school.classes)[Number(n)];
    if (!who || !school.timetable) return null;
    const week = teacher ? T.check.teacherWeek(school, who) : T.check.classWeek(school, who), periods = periodsFor(who, teacher, week);
    const today = S.WEEK[(new Date().getDay() + 6) % 7];
    const day = school.days.indexOf(dayShown) >= 0 ? dayShown : school.days.indexOf(today) >= 0 ? today : school.days[0];
    return [top(who.name, "#/timetable"),
      h("div", { class: "part one-day" }, h("div", { class: "days" }, school.days.map((name) =>
        choice("day-" + name, name.length > 4 ? name.slice(0, 3) : name, name === day, () => { dayShown = name; draw(); }, name))),
      h("ol", { class: "day-list" }, periods.map((period, n) => {
        const key = S.slot(day, period.name), there = inSlot(week, key, who, teacher);
        return [h("li", { class: there.length ? "" : "nothing" }, h("span", { class: "number" }, period.name.length < 4 ? period.name : String(n + 1)),
          h("div", null, there.length ? there.map((entry) => [h("strong", null, entry.main), h("span", null, entry.about)]) : nothing(key, who, teacher))),
        S.has(school.breaks, period.name) && n < periods.length - 1 ? h("li", { class: "pause" }, t("grid.break")) : null];
      }))),
      h("div", { class: "sheet" }, weekTable(who, teacher)),
      h("div", { class: "part" }, h("button", { class: "button", type: "button", id: "print", onclick: () => window.print() }, t("print.print")))];
  }

  function printPage(kind) {
    const teacher = kind === "teachers";
    if (!school.timetable) return null;
    return [top(t(teacher ? "print.teachers" : "print.classes"), "#/timetable"),
      h("div", { class: "part" }, h("p", { class: "note" }, t("print.note")),
        h("button", { class: "button main", type: "button", id: "print", onclick: () => window.print() }, t("print.print"))),
      (teacher ? school.teachers : school.classes).map((who) => h("div", { class: "sheet shown" }, weekTable(who, teacher)))];
  }

  // ---- Sharing this page

  function sharePage() {
    const link = T.device.LINK, code = T.device.CODE;
    return [top(t("share.title"), "#/"),
      h("section", { class: "part" }, h("h2", null, t("share.online")), h("p", { class: "note" }, t("share.codeNote")),
        h("svg", { class: "code", viewBox: "0 0 " + code.size + " " + code.size, role: "img", "aria-label": t("share.code"), "shape-rendering": "crispEdges" },
          h("path", { d: code.path, stroke: "#000" })),
        h("p", { class: "link" }, link.replace("https://", "")),
        T.device.canShareLink() ? h("button", { class: "button main", type: "button", id: "share-link", onclick: () => T.device.shareLink() }, t("share.link"))
          : h("button", { class: "button main", type: "button", id: "copy-link", onclick: () => T.device.copyLink().then((done) =>
            ask(t(done ? "share.copied" : "share.failed"))) }, t("share.copy"))),
      h("section", { class: "part" }, h("h2", null, t("share.schoolTitle")), h("p", { class: "note" }, t("share.schoolHow")))];
  }

  // ---- Showing the page in the address

  const PAGES = { "": startPage, week: weekPage, subjects: subjectsPage, subject: subjectPage, teachers: teachersPage,
    teacher: teacherPage, classes: classesPage, class: classPage, join: joinPage, copy: copyPage,
    who: whoPage, whoclass: whoClassPage, pick: pickPage, share: sharePage,
    timetable: timetablePage, "week-of": weekOfPage, print: printPage };

  function draw() {
    const parts = location.hash.replace(/^#\/?/, "").split("/"), page = document.getElementById("page");
    const content = S.has(PAGES, parts[0]) ? PAGES[parts[0]](isNaN(parts[1]) ? parts[1] : Number(parts[1]), Number(parts[2])) : null;
    if (!content) { location.replace("#/"); return; }
    // The same page drawn again keeps its focus and its place; a new one starts at the top.
    const again = drawn === location.hash, focus = again && document.activeElement ? document.activeElement.id : "";
    const place = window.pageYOffset;
    page.textContent = "";
    page.appendChild(h("main", null, content));
    drawn = location.hash;
    if (pressed) pressed.lost = true;
    window.scrollTo(0, again ? place : 0);
    const next = focus && document.getElementById(focus);
    if (next) next.focus({ preventScroll: true });
    document.title = page.querySelector("h1").textContent + " | " + t("app.name");
  }

  // Tapping a button right after typing: leaving the box draws the page again, and the button under the finger is a new
  // one that never gets the tap. So it's passed on.
  let pressed = null;
  function passOnTaps() {
    document.addEventListener("mousedown", (event) => {
      const control = event.target.closest ? event.target.closest("#page button, #page a") : null;
      pressed = control && { id: control.id, href: control.getAttribute("href"), lost: false };
    }, true);
    document.addEventListener("mouseup", () => {
      const was = pressed;
      pressed = null;
      if (!was || !was.lost) return;
      const again = was.id ? document.getElementById(was.id)
        : Array.prototype.find.call(document.querySelectorAll("#page a"), (link) => link.getAttribute("href") === was.href);
      if (again) again.click();
    }, true);
  }

  T.start = () => {
    load();
    if (T.engine.crashed()) result = { key: "make.failed" };
    passOnTaps();
    window.addEventListener("hashchange", () => { adding = false; joining = null; copying = []; others = false; draw(); });
    window.addEventListener("pagehide", () => { if (timer) store(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden && timer) store(); });
    // Another tab changed the school: show that one, so neither writes over the other.
    window.addEventListener("storage", (event) => { if (event.key === KEY && !timer) { load(); draw(); } });
    draw();
    T.device.start(() => { if (timer) store(); });
  };
})(Timetables);
