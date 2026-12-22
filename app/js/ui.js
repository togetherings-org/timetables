// Small helpers for the pages: elements, words, questions, and the parts several pages share.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { slot, has } = T.school;

  // h("button", { class: "choice", onclick: tap }, "Yes"). null and false children are left out.
  function h(tag, attributes) {
    const svg = tag === "svg" || tag === "path";
    const element = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
    Object.keys(attributes || {}).forEach((name) => {
      const value = attributes[name];
      if (value === null || value === undefined || value === false) return;
      if (name.slice(0, 2) === "on") element.addEventListener(name.slice(2), value);
      else element.setAttribute(name, value === true ? "" : value);
    });
    const add = (child) => {
      if (Array.isArray(child)) child.forEach(add);
      else if (child !== null && child !== undefined && child !== false) {
        element.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
      }
    };
    Array.prototype.slice.call(arguments, 2).forEach(add);
    return element;
  }

  // The words for a key in lang/en.json. Words with "one" and "other" choose by n.
  function t(key, values) {
    const v = values || {};
    let words = T.words[key];
    if (words === undefined) return key;
    if (typeof words === "object") words = v.n === 1 ? words.one : words.other;
    return words.replace(/\{(\w+)\}/g, (all, name) => (has(v, name) ? String(v[name]) : all));
  }

  // "JSS 1A, JSS 1B, and JSS 1C"
  function names(list) {
    if (list.length < 3) return list.join(" and ");
    return list.slice(0, -1).join(", ") + ", and " + list[list.length - 1];
  }

  // A question with one way to go on, or only a message when there's no "yes". safe: going on removes nothing.
  function ask(message, yes, more, safe) {
    return new Promise((answer) => {
      const close = (value) => { if (box.open) box.close(); box.remove(); answer(value); };
      const box = h("dialog", { oncancel: (event) => { event.preventDefault(); close(false); } },
        h("p", null, message), more ? h("p", null, more) : null,
        yes ? h("button", { class: safe ? "button" : "button remove", type: "button", id: "yes", onclick: () => close(true) }, yes) : null,
        h("button", { class: "button", type: "button", autofocus: true, onclick: () => close(false) }, yes ? t("ask.cancel") : t("open.ok")));
      document.body.appendChild(box);
      box.showModal();
    });
  }

  // Asks before removing something, and says when FET rules go with it.
  function askRemove(message, kept) {
    return ask(message, t("ask.remove"), kept ? t("ask.kept", { n: kept }) : null);
  }

  function top(title, back) {
    return h("header", { class: "top" },
      h("a", { href: back, "aria-label": t("app.back") },
        h("svg", { width: 22, height: 22, viewBox: "0 0 22 22", fill: "none", stroke: "currentColor", "stroke-width": 2.5, "aria-hidden": "true" },
          h("path", { d: "M14 4 7 11l7 7" }))),
      h("h1", null, title));
  }

  // Ids keep the focus on the same control when the page is drawn again: see draw() in pages.js.
  const choice = (id, words, on, tap, label) =>
    h("button", { type: "button", class: "choice", id, "aria-pressed": on ? "true" : "false", "aria-label": label, onclick: tap }, words);

  // A number with buttons to change it by one. With type(number or null), people can also type it.
  function step(id, words, shown, less, more, labels, type) {
    const name = labels || words;
    const typed = type && h("input", { type: "text", inputmode: "numeric", id: id + "-number", "aria-label": name,
      autocomplete: "off", maxlength: 3, value: shown, onfocus: (event) => event.target.select(),
      onchange: (event) => type(/^\s*\d+\s*$/.test(event.target.value) ? Number(event.target.value) : null) });
    return h("div", { class: "step" }, labels ? null : h("span", null, words),
      h("button", { type: "button", id: id + "-less", "aria-label": t("class.fewer", { name }), disabled: !less, onclick: less }, "−"),
      typed || h("strong", null, shown),
      h("button", { type: "button", id: id + "-more", "aria-label": t("class.more", { name }), disabled: !more, onclick: more }, "+"));
  }

  // The days and periods of a shift, to tap. slots: the ones that are on; fixed: the ones nobody can change.
  function grid(school, shift, slots, fixed, word, tap) {
    const short = (day) => (day.length > 4 ? day.slice(0, 3) : day);
    const cells = [h("span")].concat(school.days.map((day) => h("span", { class: "day", title: day }, short(day))));
    const periods = T.school.inShift(school, shift);
    periods.forEach((period, n) => {
      const number = period.name.length < 4 ? period.name : String(n + 1);
      cells.push(h("span", { class: "number", title: period.name }, number));
      school.days.forEach((day, d) => {
        const key = slot(day, period.name), off = has(fixed, key), on = has(slots, key);
        const state = off ? t("grid.off") : word;
        cells.push(h("button", { type: "button", id: "slot-" + shift + "-" + d + "-" + n, disabled: off,
          "aria-pressed": on && !off ? "true" : "false",
          "aria-label": t(off || on ? "grid.cellOff" : "grid.cell", { day, period: period.name, state }),
          onclick: () => tap(day, period.name) }, off || on ? state : ""));
      });
      if (has(school.breaks, period.name) && n < periods.length - 1) cells.push(h("span", { class: "break" }, t("grid.break")));
    });
    return h("div", { class: "grid" + (school.days.length > 5 ? " narrow" : ""),
      style: "grid-template-columns: 26px repeat(" + school.days.length + ", minmax(0, 1fr))" }, cells);
  }

  // A box to type a new name in. add(name) returns null, "blank", or "taken".
  function addBox(id, label, add) {
    const message = h("p", { class: "problem", role: "alert" });
    const input = h("input", { type: "text", id, autocomplete: "off", autocapitalize: "words", maxlength: 60 });
    return h("form", { class: "part", onsubmit: (event) => {
      event.preventDefault();
      const problem = add(input.value);
      if (problem) message.textContent = t("name." + problem);
      document.getElementById(id).focus(); // ready for the next name
    } }, h("label", { for: id }, label),
    h("div", { class: "add" }, input, h("button", { class: "button", type: "submit" }, t("name.add"))), message);
  }

  // The name of something that exists. It changes when people leave the box.
  function nameBox(value, rename) {
    const message = h("p", { class: "problem", role: "alert" });
    const input = h("input", { type: "text", id: "name", autocomplete: "off", maxlength: 60, value, onchange: () => {
      const problem = rename(input.value);
      message.textContent = problem ? t("name." + problem) : "";
    } });
    return h("div", { class: "part" }, h("label", { for: "name" }, t("name.label")), input, message);
  }

  T.ui = { h, t, names, ask, askRemove, top, choice, step, grid, addBox, nameBox };
})(Timetables);
