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
        !school.classes.length ? "todo" : notReady ? "check" : "done")),
      h("div", { class: "part" }, h("p", { class: "note" }, t("start.next")),
        kept ? h("p", { class: "note" }, t("start.kept", { n: kept })) : null),
      h("div", { class: "part" }, h("label", { for: "school" }, t("start.nameLabel")),
        h("input", { type: "text", id: "school", autocomplete: "off", maxlength: 100, value: school.name,
          onchange: (event) => { const name = S.tidy(event.target.value); change(() => { school.name = name; }); } })),
      h("div", { class: "part" }, h("h2", null, t("start.files")),
        h("button", { class: "button", type: "button", id: "save", onclick: saveFile }, t("start.saveFile")),
        h("p", { class: "note" }, t("start.saveNote")),
        h("button", { class: "button", type: "button", id: "open", onclick: () => document.getElementById("file").click() }, t("start.openFile")),
        h("input", { type: "file", id: "file", class: "hidden", tabindex: -1, "aria-hidden": "true", onchange: openFile }),
        empty ? null : h("button", { class: "button remove", type: "button", id: "new", onclick: startAgain }, t("start.newSchool"))),
      h("p", { class: "part note" }, t("start.about"), " ", h("a", { href: SOURCE }, t("start.source"))),
    ];
  }

  function saveFile() {
    const name = (school.name || t("start.fileName")).replace(/[\\/:*?"<>|]+/g, " ").trim() || t("start.fileName");
    const url = URL.createObjectURL(new Blob([T.fet.write(school)], { type: "application/octet-stream" }));
    const link = h("a", { href: url, download: name + ".fet" });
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
      const use = () => change(() => { school = opened; });
      if (S.isEmpty(school)) use();
      else ask(t("start.openQuestion"), t("ask.replace")).then((yes) => { if (yes) use(); });
    };
    reader.readAsText(file);
  }

  function startAgain() {
    ask(t("start.newQuestion"), t("ask.remove")).then((yes) => { if (yes) change(() => { school = S.newSchool(); }); });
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
    courses.forEach((course, i) => { for (let k = S.periodsOf(course); k > 0; k -= 1) pieces.push(i % 2 ? "b" : ""); });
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
    const id = "course" + school.courses.indexOf(course), count = S.periodsOf(course), name = course.subject;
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
        () => change(() => { course.extra = !course.extra; }), t("class.extraLabel", { name })));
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

  // ---- Showing the page in the address

  const PAGES = { "": startPage, week: weekPage, subjects: subjectsPage, subject: subjectPage, teachers: teachersPage,
    teacher: teacherPage, classes: classesPage, class: classPage, join: joinPage, copy: copyPage };

  function draw() {
    const parts = location.hash.replace(/^#\/?/, "").split("/"), page = document.getElementById("page");
    const content = S.has(PAGES, parts[0]) ? PAGES[parts[0]](Number(parts[1])) : null;
    if (!content) { location.replace("#/"); return; }
    // The same page drawn again keeps its focus and its place; a new one starts at the top.
    const again = drawn === location.hash, focus = again && document.activeElement ? document.activeElement.id : "";
    const place = window.pageYOffset;
    page.textContent = "";
    page.appendChild(h("main", null, content));
    drawn = location.hash;
    window.scrollTo(0, again ? place : 0);
    const next = focus && document.getElementById(focus);
    if (next) next.focus({ preventScroll: true });
    document.title = page.querySelector("h1").textContent + " | " + t("app.name");
  }

  T.start = () => {
    load();
    window.addEventListener("hashchange", () => { adding = false; joining = null; copying = []; draw(); });
    window.addEventListener("pagehide", () => { if (timer) store(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden && timer) store(); });
    // Another tab changed the school: show that one, so neither writes over the other.
    window.addEventListener("storage", (event) => { if (event.key === KEY && !timer) { load(); draw(); } });
    draw();
  };
})(Timetables);
