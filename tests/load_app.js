// Loads the page's scripts that don't need a browser: the school, and FET's files.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const context = vm.createContext({ console });
for (const name of ["xml", "school", "fet", "who", "sentences", "rules", "check", "solve"]) {
  const file = path.join(__dirname, "..", "app", "js", name + ".js");
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
}
module.exports = vm.runInContext("Timetables", context);
