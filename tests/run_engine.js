// Runs the built engine in Node, for the tests: node tests/run_engine.js SCHOOL.fet ACTIVITIES.xml [OPTION...]
// It loads the same worker.js as the page, with small stand-ins for a Web Worker's functions.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const [school, output, ...options] = process.argv.slice(2);
const engine = path.join(__dirname, "..", "engine");
const built = process.env.ENGINE_BUILT || path.join(engine, "built");
process.on("unhandledRejection", (error) => { console.error(error); process.exit(1); });
delete globalThis.fetch; // the engine's own loader mistakes Node's fetch for a browser's
Object.assign(globalThis, { require, __dirname: built, __filename: path.join(built, "fet-cl.js") });
let placed = 0;
globalThis.postMessage = (reply) => {
  if ("placed" in reply) { placed = reply.placed; return; }
  if (reply.ok) fs.writeFileSync(output, reply.activities);
  const { activities, ...rest } = reply;
  console.log(JSON.stringify({ ...rest, placed }));
  process.exit(reply.ok ? 0 : 1);
};
vm.runInThisContext(fs.readFileSync(path.join(built, "fet-cl.js"), "utf8"));
vm.runInThisContext(fs.readFileSync(path.join(engine, "worker.js"), "utf8"));
globalThis.onmessage({ data: {
  module: new WebAssembly.Module(zlib.gunzipSync(fs.readFileSync(path.join(built, "fet-cl.wasm.gz")))),
  fet: new Uint8Array(fs.readFileSync(school)),
  options,
} });
