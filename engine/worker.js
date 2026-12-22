// Runs FET in the background (a Web Worker), so the page stays responsive. This file follows built/fet-cl.js in the
// same worker script. FET keeps its data in globals: use a new worker for each run, and terminate() it to stop.
//
// Send:    { wasm: Uint8Array, fet: Uint8Array (a .fet file), options: ["--timelimitseconds=600", ...] }
// Receive: { ok, activities (FET's XML: each lesson's day and hour), log, startMs, runMs, memory } or { ok: false, error, log }
onmessage = async (event) => {
  const { wasm, fet, options } = event.data;
  const lines = [];
  const log = () => lines.slice(-8).join("\n");
  try {
    const begin = performance.now();
    const keep = (line) => { lines.push(line); if (lines.length > 500) lines.splice(0, 250); };
    const engine = await createFet({ wasmBinary: wasm, print: keep, printErr: keep });
    const ready = performance.now();
    engine.FS.writeFile("/school.fet", fet);
    engine.FS.mkdir("/out");
    engine.ccall("fetRun", "number", ["string"],
      [["--inputfile=/school.fet", "--outputdir=/out", ...(options || [])].join("\n")]);
    const finished = performance.now();
    const ok = lines.some((line) => line.includes("Generation successful"));
    const activities = ok
      ? engine.FS.readFile("/out/timetables/school/school_activities.xml", { encoding: "utf8" }) : "";
    postMessage({ ok, activities, log: log(), startMs: ready - begin, runMs: finished - ready, memory: engine.HEAP8.length });
  } catch (error) {
    postMessage({ ok: false, error: String((error && error.message) || error), log: log() });
  }
};
