// Runs FET in the background (a Web Worker), so the page stays responsive. This file follows built/fet-cl.js in the
// same worker script. FET keeps its data in globals: use a new worker for each run, and terminate() it to stop.
//
// Send:    { module: WebAssembly.Module (compile it once and use it for every run: the browser then optimizes it only
//            once, which takes a lot of memory), fet: Uint8Array (a .fet file), options: ["--timelimitseconds=600", ...] }
// Receive: { placed: a number }, whenever FET has placed more lessons than ever before in this run, then one of:
//          { ok: true, activities (FET's XML: each lesson's day and hour), log, startMs, runMs, memory }
//          { ok: false, reason, trouble, log, ... }. reason: "time" (the limit passed), "impossible" (FET is sure), or
//            "refused" (FET found a mistake before starting: see log). trouble: the ids of the lessons FET couldn't
//            place, the likeliest cause first.
//          { ok: false, error, log }: the engine itself failed.
onmessage = async (event) => {
  const { module, fet, options } = event.data;
  const lines = [];
  const log = () => lines.slice(-8).join("\n");
  try {
    const begin = performance.now();
    const keep = (line) => { lines.push(line); if (lines.length > 500) lines.splice(0, 250); };
    const engine = await createFet({
      print: keep,
      printErr: keep,
      instantiateWasm: (imports, use) => {
        WebAssembly.instantiate(module, imports).then(use);
        return {};
      },
    });
    const ready = performance.now();
    const { FS } = engine, write = FS.write, reached = "max_placed_activities.txt";
    let most = 0, told = 0;
    FS.writeFile("/school.fet", fet);
    FS.mkdir("/out");
    // FET writes a line in this file each time it gets further: "At time 3 s, FET reached 412 activities placed".
    FS.write = (stream, buffer, offset, length, ...more) => {
      if (stream.path && stream.path.endsWith(reached)) {
        const words = String.fromCharCode(...buffer.subarray(offset, offset + Math.min(length, 200)));
        const found = /reached (\d+)/.exec(words), now = performance.now();
        if (found) most = Math.max(most, Number(found[1]));
        if (most && now - told > 200) { told = now; postMessage({ placed: most }); }
      }
      return write(stream, buffer, offset, length, ...more);
    };
    engine.ccall("fetRun", "number", ["string"],
      [["--inputfile=/school.fet", "--outputdir=/out", ...(options || [])].join("\n")]);
    const finished = performance.now();
    const reply = { ok: lines.some((line) => line.includes("Generation successful")), log: log(),
      startMs: ready - begin, runMs: finished - ready, memory: engine.HEAP8.length };
    if (reply.ok) {
      reply.activities = FS.readFile("/out/timetables/school/school_activities.xml", { encoding: "utf8" });
    } else {
      reply.reason = lines.includes("Time exceeded") ? "time" : lines.includes("Impossible") ? "impossible" : "refused";
      let text = "";
      try { text = FS.readFile("/out/logs/difficult_activities.txt", { encoding: "utf8" }); } catch (error) { /* refused */ }
      // The first is the one FET got stuck on; the last of the others are the likeliest.
      const ids = (text.match(/\bId: \d+/g) || []).map((id) => Number(id.slice(4)));
      reply.trouble = reply.reason === "time" ? [...new Set(ids.slice(0, 1).concat(ids.slice(1).reverse()))].slice(0, 5) : ids.slice(0, 5);
    }
    postMessage(reply);
  } catch (error) {
    postMessage({ ok: false, error: String((error && error.message) || error), log: log() });
  }
};
