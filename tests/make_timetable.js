// Makes a timetable the way the page does: node tests/make_timetable.js SCHOOL.fet [OUTPUT.fet] [SECONDS]
// Prints { ok, problems, notes, seconds, ... } and writes the school with its timetable.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const T = require("./load_app.js");

const SEED = ["10=11", "11=12", "12=13", "20=21", "21=22", "22=23"].map((s) => "--randomseeds" + s);

function makeTimetable(school, seconds) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "timetable-")), [input, output] = ["school.fet", "activities.xml"].map((f) => path.join(folder, f));
  const job = T.solve.prepare(school);
  fs.writeFileSync(input, job.fet);
  const run = spawnSync("node", [path.join(__dirname, "run_engine.js"), input, output, "--timelimitseconds=" + (seconds || 120), ...SEED], { encoding: "utf8" });
  if (!run.stdout.trim()) throw new Error(run.stderr);
  const reply = JSON.parse(run.stdout.trim().split("\n").pop());
  const activities = reply.ok ? fs.readFileSync(output, "utf8") : "";
  fs.rmSync(folder, { recursive: true });
  if (reply.ok) T.solve.use(school, job.finish(T.solve.places(activities)));
  return Object.assign(reply, { activities, fet: job.fet, lessons: job.lessons });
}
module.exports = { makeTimetable };

if (require.main === module) {
  const [input, output, seconds] = process.argv.slice(2), school = T.fet.read(fs.readFileSync(input, "utf8"));
  const reply = makeTimetable(school, seconds);
  if (output) fs.writeFileSync(output, T.fet.write(school, { rules: true }));
  console.log(JSON.stringify({ ok: reply.ok, reason: reply.reason, trouble: reply.trouble, log: reply.ok ? "" : reply.log, seconds: Math.round(reply.runMs / 100) / 10,
    lessons: reply.lessons, problems: reply.ok ? T.check.problems(school) : [], notes: reply.ok ? T.check.notes(school).length : 0 }));
}
