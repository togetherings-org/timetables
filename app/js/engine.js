// Runs the engine (FET) in the background. It's loaded only when someone makes a timetable: it needs memory. The page
// as a file has it inside; the website keeps it in files of its own, on the phone with the rest.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const LIMIT = 600; // seconds
  const MARK = "timetables:making"; // in the browser's storage while the engine runs: still there after a crash
  let loaded = null, stopRun = null, lock = null;

  function problem(key) {
    const error = new Error(key);
    error.key = key;
    return error;
  }

  const bytes = (base64) => Uint8Array.from(atob(base64.trim()), (c) => c.charCodeAt(0));

  // Gzip starts with 1f 8b. Some servers unpack it on the way.
  async function unpack(data) {
    if (data[0] !== 0x1f || data[1] !== 0x8b) return data;
    if (typeof DecompressionStream === "undefined") throw problem("make.oldBrowser");
    return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  }

  async function part(name) {
    const inside = document.getElementById("engine-" + name);
    if (inside) return bytes(inside.textContent);
    const reply = await fetch(T.engineFiles[name]).catch(() => null);
    if (!reply || !reply.ok) throw problem("make.noEngine");
    return new Uint8Array(await reply.arrayBuffer());
  }

  // Compiled once: compiling again would make the browser optimize it again, which takes the most memory of all.
  async function load() {
    if (!loaded) {
      if (typeof WebAssembly === "undefined" || typeof Worker === "undefined") throw problem("make.oldBrowser");
      const script = await unpack(await part("js")), module = await WebAssembly.compile(await unpack(await part("wasm")));
      loaded = { module, script };
    }
    return loaded;
  }

  const mark = (on) => { try { if (on) localStorage.setItem(MARK, "1"); else localStorage.removeItem(MARK); } catch (error) { /* only a hint */ } };

  // True once, when the page closed by itself in the middle of a run.
  function crashed() {
    let was = null;
    try { was = localStorage.getItem(MARK); } catch (error) { /* only a hint */ }
    if (was) mark(false);
    return !!was;
  }

  // Runs the engine on a .fet file. progress(n) hears how many lessons have a place. Gives the worker's reply, or
  // { ok: false, stopped: true }, or { ok: false, key: why it couldn't start }.
  async function run(fet, progress) {
    let stopped = false, worker = null, address = null, answer;
    const done = new Promise((resolve) => { answer = resolve; });
    stopRun = () => { stopped = true; answer({ ok: false, stopped: true }); };
    mark(true);
    try {
      const engine = await load();
      if (!stopped) {
        address = URL.createObjectURL(new Blob([engine.script], { type: "text/javascript" }));
        worker = new Worker(address);
        worker.onmessage = (event) => { if ("placed" in event.data) progress(event.data.placed); else answer(event.data); };
        worker.onerror = (event) => { event.preventDefault(); answer({ ok: false, error: event.message || "stopped" }); };
        const number = () => 1 + Math.floor(Math.random() * 1000000);
        const seeds = ["10", "11", "12", "20", "21", "22"].map((part) => "--randomseeds" + part + "=" + number());
        worker.postMessage({ module: engine.module, fet: new TextEncoder().encode(fet), options: ["--timelimitseconds=" + LIMIT].concat(seeds) });
        // Keeps the screen on: a phone that sleeps stops the engine.
        if (navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => { if (stopRun) lock = l; else l.release(); }).catch(() => {});
      }
      return await done;
    } catch (error) {
      return { ok: false, key: error.key || "make.failed", error: String(error) };
    } finally {
      stopRun = null;
      if (worker) worker.terminate();
      if (address) URL.revokeObjectURL(address);
      if (lock) { lock.release().catch(() => {}); lock = null; }
      mark(false);
    }
  }

  window.addEventListener("pagehide", () => mark(false)); // closed by a person, not by the phone

  T.engine = { run, crashed, minutes: LIMIT / 60, stop: () => { if (stopRun) stopRun(); }, running: () => !!stopRun };
})(Timetables);
