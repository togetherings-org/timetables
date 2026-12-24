// The phone or computer: installing the page, working without the internet, and sharing. Nothing here is needed to use the
// page, and it does nothing extra when the page is opened as a file.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { h, t } = T.ui;
  const LINK = "https://faya.games/timetables/";
  // The QR code of LINK, as the rows of an SVG path. Changing LINK needs a new one: app/README.md says how.
  const CODE = { size: 33, path: "M2 2.5h7M11 2.5h1M13 2.5h4M20 2.5h1M24 2.5h7M2 3.5h1M8 3.5h1M10 3.5h1M13 3.5h2M16 3.5h3M20 3.5h3M24 3.5h1M30 3.5h1M2 4.5h1M4 4.5h3M8 4.5h1M11 4.5h1M17 4.5h2M21 4.5h2M24 4.5h1M26 4.5h3M30 4.5h1M2 5.5h1M4 5.5h3M8 5.5h1M10 5.5h4M15 5.5h2M18 5.5h2M21 5.5h1M24 5.5h1M26 5.5h3M30 5.5h1M2 6.5h1M4 6.5h3M8 6.5h1M10 6.5h1M12 6.5h1M14 6.5h3M18 6.5h4M24 6.5h1M26 6.5h3M30 6.5h1M2 7.5h1M8 7.5h1M11 7.5h1M14 7.5h2M18 7.5h2M22 7.5h1M24 7.5h1M30 7.5h1M2 8.5h7M10 8.5h1M12 8.5h1M14 8.5h1M16 8.5h1M18 8.5h1M20 8.5h1M22 8.5h1M24 8.5h7M10 9.5h2M14 9.5h2M17 9.5h2M21 9.5h2M3 10.5h1M5 10.5h4M10 10.5h2M13 10.5h2M16 10.5h1M18 10.5h2M21 10.5h1M23 10.5h2M26 10.5h2M29 10.5h1M3 11.5h2M6 11.5h2M9 11.5h2M13 11.5h3M17 11.5h1M21 11.5h1M25 11.5h2M28 11.5h2M4 12.5h1M6 12.5h1M8 12.5h1M15 12.5h2M19 12.5h2M22 12.5h3M26 12.5h2M2 13.5h2M5 13.5h3M10 13.5h3M14 13.5h1M16 13.5h1M19 13.5h1M21 13.5h1M30 13.5h1M2 14.5h1M6 14.5h1M8 14.5h4M14 14.5h2M20 14.5h5M27 14.5h1M29 14.5h1M4 15.5h1M6 15.5h1M12 15.5h1M15 15.5h3M20 15.5h1M24 15.5h1M26 15.5h1M28 15.5h3M2 16.5h3M8 16.5h1M11 16.5h2M14 16.5h3M18 16.5h4M24 16.5h2M27 16.5h1M30 16.5h1M2 17.5h6M10 17.5h1M13 17.5h1M15 17.5h4M21 17.5h1M23 17.5h2M26 17.5h5M4 18.5h1M6 18.5h1M8 18.5h1M10 18.5h1M12 18.5h1M15 18.5h2M20 18.5h1M22 18.5h1M25 18.5h1M27 18.5h1M2 19.5h3M6 19.5h1M13 19.5h2M16 19.5h1M20 19.5h4M26 19.5h3M2 20.5h2M5 20.5h1M8 20.5h1M12 20.5h1M14 20.5h1M18 20.5h1M21 20.5h1M26 20.5h1M30 20.5h1M2 21.5h2M5 21.5h1M9 21.5h1M11 21.5h2M16 21.5h3M20 21.5h5M28 21.5h1M30 21.5h1M2 22.5h3M6 22.5h3M11 22.5h2M14 22.5h1M18 22.5h2M21 22.5h6M28 22.5h1M10 23.5h1M14 23.5h1M17 23.5h1M19 23.5h2M22 23.5h1M26 23.5h3M2 24.5h7M11 24.5h8M21 24.5h2M24 24.5h1M26 24.5h1M28 24.5h1M2 25.5h1M8 25.5h1M10 25.5h6M18 25.5h2M21 25.5h2M26 25.5h2M29 25.5h2M2 26.5h1M4 26.5h3M8 26.5h1M10 26.5h5M17 26.5h10M2 27.5h1M4 27.5h3M8 27.5h1M10 27.5h7M20 27.5h1M25 27.5h1M28 27.5h2M2 28.5h1M4 28.5h3M8 28.5h1M12 28.5h1M14 28.5h6M22 28.5h2M25 28.5h3M29 28.5h2M2 29.5h1M8 29.5h1M10 29.5h1M16 29.5h1M18 29.5h1M23 29.5h2M26 29.5h3M30 29.5h1M2 30.5h7M11 30.5h2M14 30.5h2M17 30.5h1M21 30.5h3M25 30.5h2" };

  let prompt = null, offline = false, newer = false;
  const installed = () => !!navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);

  // Only this part is drawn again: these things happen by themselves, perhaps while someone is typing.
  function draw() {
    const part = document.getElementById("device");
    if (part) part.parentNode.replaceChild(startPart(), part);
  }

  // keep: saves the school at once.
  function start(keep) {
    if (!T.site || !navigator.serviceWorker) return; // T.site: made by "build.py --site"
    // Asks the browser not to clear the school away when the phone is full.
    const stay = () => { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); };
    if (installed()) stay();
    window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); prompt = event; draw(); });
    window.addEventListener("appinstalled", () => { prompt = null; stay(); draw(); });
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) { newer = true; draw(); } });
    navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(() => { offline = true; draw(); }).catch(() => {});
    T.device.reload = () => { keep(); location.reload(); };
  }

  function startPart() {
    const install = () => {
      const asked = prompt;
      prompt = null; // the browser lets each one be used once
      asked.prompt();
      draw();
    };
    return h("div", { class: "part", id: "device" }, T.site ? [h("h2", null, t("device.title")),
      newer ? [h("p", null, t("device.newer")), h("button", { class: "button", type: "button", id: "update", onclick: () => T.device.reload() }, t("device.update"))] : null,
      offline ? h("p", { class: "problem good" }, t("device.offline")) : null,
      installed() ? null : prompt ? [h("button", { class: "button", type: "button", id: "install", onclick: install }, t("device.install")),
        h("p", { class: "note" }, t("device.installNote"))] : h("p", { class: "note" }, t("device.how"))] : null,
    h("a", { class: "button", href: "#/share" }, t("share.title")));
  }

  // Browsers only send kinds of files they know, and .fet isn't one, so the school goes as "name.fet.txt".
  const asFile = (name, text) => new File([text], name + ".fet.txt", { type: "text/plain" });
  function canSend() {
    try { return !!navigator.canShare && navigator.canShare({ files: [asFile("a", "a")] }); } catch (error) { return false; }
  }

  // True when it went, or when the person changed their mind.
  const quiet = (sharing) => sharing.then(() => true, (error) => error.name === "AbortError");
  const send = (name, text) => quiet(navigator.share({ files: [asFile(name, text)], title: name }));
  const canShareLink = () => !!navigator.share;
  const shareLink = () => quiet(navigator.share({ title: t("app.name"), url: LINK }));
  function copyLink() {
    if (navigator.clipboard) return navigator.clipboard.writeText(LINK).then(() => true, () => false);
    return Promise.resolve(false);
  }

  T.device = { LINK, CODE, start, startPart, canSend, send, canShareLink, shareLink, copyLink };
})(Timetables);
