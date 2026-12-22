// Who teaches what: sharing the courses between the teachers, and giving out the extra periods that fill each class's
// week. No page here.
//
// It starts with a quick guess, then makes many small changes and keeps the ones that help. The same school always gets
// the same answer. What it wants, most important first: a teacher who can teach the subject for every course; nobody over
// their most periods, or with more than the periods they're at school; nobody under their fewest; an even share of the
// work; and, for teachers who want two periods in a row with one class, more than one subject in the same class.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const S = T.school;

  // The shift of a course's classes.
  function shifts(school) {
    const map = {};
    school.classes.forEach((item) => {
      S.setsUnder(school, item.name).concat(item.within || []).forEach((name) => { map[name] = item.shift; });
    });
    return (course) => map[course.classes[0]] || 0;
  }

  // The periods a teacher is at school, in each shift.
  function atSchool(school, teacher) {
    return [0, 1].map((shift) => S.inShift(school, shift).reduce((sum, period) => sum + school.days.filter((day) => {
      const key = S.slot(day, period.name);
      return !S.has(school.blocked, key) && !S.has(teacher.away, key);
    }).length, 0));
  }

  // Each teacher's periods: { load, limit (null: none), over, under }, in the order of school.teachers.
  function loads(school) {
    const shiftOf = shifts(school), found = {};
    school.teachers.forEach((teacher) => { found[teacher.name] = [0, 0]; });
    school.courses.forEach((course) => course.teachers.forEach((name) => {
      if (S.has(found, name)) found[name][shiftOf(course)] += S.periodsOf(course);
    }));
    return school.teachers.map((teacher) => {
      const load = found[teacher.name], here = atSchool(school, teacher), total = load[0] + load[1];
      const all = here[0] + here[1];
      const limit = teacher.most === null ? (total > all ? all : null) : Math.min(teacher.most, all);
      const over = Math.max(limit === null ? 0 : total - limit, load[0] - here[0], load[1] - here[1], 0);
      return { teacher, load: total, limit, over, under: Math.max(0, teacher.fewest - total) };
    });
  }

  // The periods a teacher has beyond the ones they're at school, whatever their own most is.
  function tooBusy(school, teacher) {
    const shiftOf = shifts(school), here = atSchool(school, teacher), load = [0, 0];
    school.courses.forEach((course) => { if (course.teachers.indexOf(teacher.name) >= 0) load[shiftOf(course)] += S.periodsOf(course); });
    return Math.max(0, load[0] - here[0], load[1] - here[1]);
  }

  const canTeach = (school, subject) => school.teachers.filter((teacher) => teacher.subjects.indexOf(subject) >= 0);

  // What still needs doing. waiting: periods with neither a course nor an extra.
  function status(school) {
    const none = school.courses.filter((course) => !course.teachers.length);
    const waiting = school.classes.reduce((sum, item) => sum + stillEmpty(school, item), 0);
    const all = loads(school);
    return { none, waiting, over: all.filter((l) => l.over), under: all.filter((l) => l.under),
      started: none.length < school.courses.length,
      ready: school.courses.length > 0 && !none.length && !waiting && !all.some((l) => l.over) };
  }

  function stillEmpty(school, item) {
    const added = S.coursesOf(school, item).filter((course) => course.added).length;
    return Math.max(0, S.fullness(school, item).empty - added);
  }

  // Small, repeatable random numbers.
  function dice(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let n = Math.imul(state ^ (state >>> 15), 1 | state);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Shares out the courses. keep: leave every course that has a teacher as it is; otherwise, only locked ones stay.
  function shareOut(school, keep) {
    school.courses.forEach((course) => S.setAdded(school, course, false));
    const shiftOf = shifts(school), random = dice(7);
    const limits = school.teachers.filter((t) => t.most !== null).map((t) => t.most);
    const usual = limits.length ? limits.reduce((a, b) => a + b, 0) / limits.length : 0;
    const people = school.teachers.map((teacher) => {
      const here = atSchool(school, teacher), all = here[0] + here[1];
      return { teacher, here, most: teacher.most === null ? all : Math.min(teacher.most, all),
        size: Math.max(1, teacher.most === null ? Math.min(all, usual || all) : Math.min(teacher.most, all)),
        load: [0, 0], classes: {} };
    });
    const place = {};
    school.teachers.forEach((teacher, n) => { place[teacher.name] = n; });

    // One item for each course: who can take it, and who has it (-1: nobody).
    const items = school.courses.map((course) => {
      const can = canTeach(school, course.subject).map((teacher) => place[teacher.name]);
      const fixed = course.locked || course.teachers.length > 1 || ((keep || !can.length) && course.teachers.length > 0);
      return { course, fixed, can, who: fixed && course.teachers.length ? place[course.teachers[0]] : -1,
        size: S.periodsOf(course), shift: shiftOf(course), key: course.classes.join("\n"), inside: [], added: false };
    });

    const cost = (p) => {
      const load = p.load[0] + p.load[1];
      return 1000 * (Math.max(0, load - p.most) + Math.max(0, p.load[0] - p.here[0]) + Math.max(0, p.load[1] - p.here[1])) +
        100 * Math.max(0, p.teacher.fewest - load) + 10 * load * load / p.size;
    };
    // Adds (sign 1) or takes away (-1) a course, and gives the change in cost.
    const put = (item, who, sign) => {
      if (who < 0 || who === undefined) return 0;
      const p = people[who], before = cost(p), count = p.classes[item.key] || 0;
      p.load[item.shift] += sign * (item.size + (item.added ? 1 : 0));
      p.classes[item.key] = count + sign;
      const together = p.teacher.row === "wanted" ? 15 * (Math.max(0, count - 1) - Math.max(0, count + sign - 1)) : 0;
      return cost(p) - before + together;
    };
    items.forEach((item) => {
      if (item.fixed) item.course.teachers.forEach((name) => put(item, place[name], 1));
    });

    // A first guess: the courses with the least choice first, each to whoever it costs least.
    const free = items.filter((item) => !item.fixed && item.can.length);
    free.slice().sort((a, b) => a.can.length - b.can.length || b.size - a.size).forEach((item) => {
      let best = -1, least = Infinity;
      item.can.forEach((who) => {
        const change = put(item, who, 1);
        put(item, who, -1);
        if (change < least) { least = change; best = who; }
      });
      item.who = best;
      put(item, best, 1);
    });

    // The extra periods: enough for each class's empty ones, first to the least busy teachers.
    const need = {};
    school.classes.forEach((c) => {
      need[c.name] = Math.max(0, S.fullness(school, c).empty);
      const courses = S.coursesOf(school, c);
      items.forEach((item) => { if (courses.indexOf(item.course) >= 0) item.inside.push(c.name); });
    });
    const holders = (item) => (item.fixed ? item.course.teachers.map((name) => place[name]) : [item.who]);
    const flip = (item, added) => {
      let change = 0;
      holders(item).forEach((who) => { change += put(item, who, -1); });
      item.added = added;
      holders(item).forEach((who) => { change += put(item, who, 1); });
      return change;
    };
    const extras = items.filter((item) => item.course.extra && item.inside.length);
    for (;;) {
      let best = null, least = Infinity;
      extras.forEach((item) => {
        if (item.added || item.inside.some((name) => need[name] < 1)) return;
        // Joined courses first: they fill a period in several classes at once.
        const change = flip(item, true) - 5000 * item.inside.length;
        flip(item, false);
        if (change < least) { least = change; best = item; }
      });
      if (!best) break;
      flip(best, true);
      best.inside.forEach((name) => { need[name] -= 1; });
    }

    // Small changes: another teacher for a course, two courses that change teachers, or an extra period that moves to
    // another subject in the same class. Now and then a worse one is kept too, less and less often, to get out of corners.
    const tries = Math.min(60000, 4000 + free.length * 200);
    const alike = {}; // the extras of the same classes, which can change places
    extras.forEach((item) => { item.where = item.inside.join("\n"); (alike[item.where] = alike[item.where] || []).push(item); });
    const swaps = extras.filter((item) => alike[item.where].length > 1);
    for (let n = 0; n < tries && (free.length || swaps.length); n += 1) {
      const heat = 200 * Math.pow(1 - n / tries, 2) + 0.01;
      const accept = (change) => change <= 0 || random() < Math.exp(-change / heat);
      const kind = random();
      if (free.length && (kind < 0.8 || !swaps.length)) {
        const item = free[Math.floor(random() * free.length)], from = item.who;
        const to = item.can[Math.floor(random() * item.can.length)];
        if (to === from) continue;
        // Half of the time, the other teacher gives one of their courses back.
        const back = random() < 0.5 ? free.filter((o) => o.who === to && o.can.indexOf(from) >= 0) : [];
        const other = back.length ? back[Math.floor(random() * back.length)] : null;
        let change = put(item, from, -1) + put(item, to, 1);
        if (other) change += put(other, to, -1) + put(other, from, 1);
        if (accept(change)) {
          item.who = to;
          if (other) other.who = from;
        } else {
          if (other) { put(other, from, -1); put(other, to, 1); }
          put(item, to, -1);
          put(item, from, 1);
        }
      } else {
        const item = swaps[Math.floor(random() * swaps.length)];
        const others = alike[item.where].filter((o) => o.added !== item.added);
        if (!others.length) continue;
        const other = others[Math.floor(random() * others.length)];
        if (!accept(flip(item, !item.added) + flip(other, !other.added))) { flip(item, !item.added); flip(other, !other.added); }
      }
    }

    items.forEach((item) => {
      if (!item.fixed) item.course.teachers = item.who < 0 ? [] : [people[item.who].teacher.name];
      S.setAdded(school, item.course, item.added);
    });
  }

  // For someone with too many periods: the course to move, and who could take it. null when nobody can.
  function suggest(school) {
    const all = loads(school), shiftOf = shifts(school);
    let best = null;
    all.filter((l) => l.over).forEach((from) => {
      school.courses.filter((c) => !c.locked && c.teachers.length === 1 && c.teachers[0] === from.teacher.name).forEach((course) => {
        const size = S.periodsOf(course), shift = shiftOf(course);
        all.forEach((to) => {
          if (to === from || to.teacher.subjects.indexOf(course.subject) < 0) return;
          const here = atSchool(school, to.teacher), most = to.teacher.most === null ? here[0] + here[1] : Math.min(to.teacher.most, here[0] + here[1]);
          if (to.load + size > most || size > here[shift]) return;
          // Close to what's too many, and to whoever has the most room.
          const points = Math.abs(size - from.over) * 10 - (most - to.load - size);
          if (!best || points < best.points) best = { points, course, from: from.teacher, to: to.teacher, over: from.over };
        });
      });
    });
    return best;
  }

  // Chosen by hand, so it stays when the rest is shared out again.
  function choose(course, name) {
    course.teachers = name ? [name] : [];
    course.locked = !!name;
  }

  T.who = { loads, tooBusy, status, stillEmpty, shareOut, suggest, choose, canTeach };
})(Timetables);
