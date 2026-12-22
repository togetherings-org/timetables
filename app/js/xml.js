// A small XML reader and writer for .fet files. A browser has one of its own, but this one also runs in the tests, and
// keeps every element exactly as it was, so rules this tool doesn't know go back into the file unchanged.
//
// An element is { name, attributes (as written), children: [elements], text }.
var Timetables = Timetables || {};

(function (T) {
  "use strict";

  const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

  function decode(text) {
    if (text.indexOf("&") < 0) return text;
    return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (all, code) => {
      if (code[0] !== "#") return Object.prototype.hasOwnProperty.call(NAMED, code) ? NAMED[code] : all;
      const number = code[1] === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return number <= 0x10ffff ? String.fromCodePoint(number) : all;
    });
  }

  function encode(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#xD;");
  }

  // Throws an Error when the text isn't well-formed.
  function parse(source) {
    const root = { name: "", attributes: "", children: [], text: "" };
    const open = [root];
    let at = 0;
    while (at < source.length) {
      const next = source.indexOf("<", at);
      const here = open[open.length - 1];
      if (next < 0) break;
      if (next > at) here.text += source.slice(at, next);
      if (source.startsWith("<!--", next)) {
        at = source.indexOf("-->", next) + 3;
        if (at < 3) throw new Error("an unfinished comment");
        continue;
      }
      if (source.startsWith("<![CDATA[", next)) {
        const end = source.indexOf("]]>", next);
        if (end < 0) throw new Error("an unfinished section");
        here.text += encode(source.slice(next + 9, end));
        at = end + 3;
        continue;
      }
      const end = source.indexOf(">", next);
      if (end < 0) throw new Error("an unfinished tag");
      at = end + 1;
      const tag = source.slice(next + 1, end);
      if (tag[0] === "?" || tag[0] === "!") continue;
      if (tag[0] === "/") {
        if (open.length === 1 || tag.slice(1).trim() !== here.name) throw new Error("tags that don't match");
        open.pop();
        // Spaces between elements, and the line break inside an empty list, aren't text.
        here.text = here.children.length || /^\s*\n\s*$/.test(here.text) ? "" : decode(here.text);
        continue;
      }
      const closed = tag[tag.length - 1] === "/";
      const words = /^([^\s/]+)\s*([\s\S]*?)\/?$/.exec(tag);
      if (!words) throw new Error("a tag with no name");
      const element = { name: words[1], attributes: words[2].trim(), children: [], text: "" };
      here.children.push(element);
      if (!closed) open.push(element);
    }
    if (open.length !== 1 || root.children.length !== 1) throw new Error("a file that isn't complete");
    return root.children[0];
  }

  function write(element, indent) {
    const space = indent || "";
    const start = space + "<" + element.name + (element.attributes ? " " + element.attributes : "") + ">";
    if (!element.children.length) return start + encode(element.text) + "</" + element.name + ">\n";
    return start + "\n" + element.children.map((child) => write(child, space + "\t")).join("") +
      space + "</" + element.name + ">\n";
  }

  // make("Teacher", "Mr Kamara"), or make("Teacher", [children]).
  function make(name, content, attributes) {
    const inside = Array.isArray(content);
    return { name, attributes: attributes || "", children: inside ? content : [],
      text: inside || content === undefined || content === null ? "" : String(content) };
  }

  const all = (element, name) => element ? element.children.filter((child) => child.name === name) : [];
  const first = (element, name) => element ? element.children.find((child) => child.name === name) : undefined;
  const textOf = (element, name) => { const found = first(element, name); return found ? found.text : ""; };

  function walk(element, visit) {
    visit(element);
    element.children.forEach((child) => walk(child, visit));
  }

  T.xml = { parse, write, make, all, first, textOf, walk };
})(Timetables);
