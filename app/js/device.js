// The phone or computer: installing the page, working without the internet, and sharing. Nothing here is needed to use the
// page, and it does nothing extra when the page is opened as a file.
var Timetables = Timetables || {};

(function (T) {
  "use strict";
  const { h, t } = T.ui;
  const LINK = "https://faya.togetherings.org/timetables/";
  // The QR code of LINK, as the rows of an SVG path. Changing LINK needs a new one: app/README.md says how.
  const CODE = { size: 33, path: "M2 2.5h7M10 2.5h1M12 2.5h1M14 2.5h1M18 2.5h5M24 2.5h7M2 3.5h1M8 3.5h1M10 3.5h3M14 3.5h3M18 3.5h1M20 3.5h1M24 3.5h1M30 3.5h1M2 4.5h1M4 4.5h3M8 4.5h1M12 4.5h4M18 4.5h1M21 4.5h1M24 4.5h1M26 4.5h3M30 4.5h1M2 5.5h1M4 5.5h3M8 5.5h1M10 5.5h8M19 5.5h1M21 5.5h1M24 5.5h1M26 5.5h3M30 5.5h1M2 6.5h1M4 6.5h3M8 6.5h1M11 6.5h1M15 6.5h5M21 6.5h1M24 6.5h1M26 6.5h3M30 6.5h1M2 7.5h1M8 7.5h1M15 7.5h2M18 7.5h4M24 7.5h1M30 7.5h1M2 8.5h7M10 8.5h1M12 8.5h1M14 8.5h1M16 8.5h1M18 8.5h1M20 8.5h1M22 8.5h1M24 8.5h7M10 9.5h2M14 9.5h1M16 9.5h1M18 9.5h5M2 10.5h1M4 10.5h2M7 10.5h3M12 10.5h2M16 10.5h1M19 10.5h4M24 10.5h1M27 10.5h1M29 10.5h2M4 11.5h3M9 11.5h1M11 11.5h1M13 11.5h2M18 11.5h1M21 11.5h4M26 11.5h1M30 11.5h1M2 12.5h1M4 12.5h1M8 12.5h1M18 12.5h1M23 12.5h2M28 12.5h2M2 13.5h3M7 13.5h1M10 13.5h2M13 13.5h4M20 13.5h3M30 13.5h1M4 14.5h2M7 14.5h3M11 14.5h2M14 14.5h4M19 14.5h2M27 14.5h2M3 15.5h1M5 15.5h3M10 15.5h2M13 15.5h2M17 15.5h2M21 15.5h1M23 15.5h2M28 15.5h3M5 16.5h1M8 16.5h2M13 16.5h2M19 16.5h3M23 16.5h3M28 16.5h3M2 17.5h3M7 17.5h1M9 17.5h6M16 17.5h3M20 17.5h1M23 17.5h1M29 17.5h1M3 18.5h1M6 18.5h1M8 18.5h1M13 18.5h1M15 18.5h3M20 18.5h4M26 18.5h2M29 18.5h1M3 19.5h1M6 19.5h1M10 19.5h2M13 19.5h1M17 19.5h1M19 19.5h1M22 19.5h1M25 19.5h1M27 19.5h3M2 20.5h1M4 20.5h1M6 20.5h1M8 20.5h6M15 20.5h5M24 20.5h3M28 20.5h1M5 21.5h1M7 21.5h1M9 21.5h1M12 21.5h1M19 21.5h2M23 21.5h3M28 21.5h1M3 22.5h4M8 22.5h1M10 22.5h1M12 22.5h2M15 22.5h1M17 22.5h12M10 23.5h1M12 23.5h3M18 23.5h1M21 23.5h2M26 23.5h5M2 24.5h7M10 24.5h2M13 24.5h2M16 24.5h1M21 24.5h2M24 24.5h1M26 24.5h2M29 24.5h1M2 25.5h1M8 25.5h1M10 25.5h3M15 25.5h1M22 25.5h1M26 25.5h2M29 25.5h2M2 26.5h1M4 26.5h3M8 26.5h1M13 26.5h1M17 26.5h3M22 26.5h5M28 26.5h3M2 27.5h1M4 27.5h3M8 27.5h1M10 27.5h1M13 27.5h1M16 27.5h4M21 27.5h3M25 27.5h3M30 27.5h1M2 28.5h1M4 28.5h3M8 28.5h1M10 28.5h1M13 28.5h1M19 28.5h2M25 28.5h1M28 28.5h1M30 28.5h1M2 29.5h1M8 29.5h1M11 29.5h1M13 29.5h1M18 29.5h1M22 29.5h1M27 29.5h1M29 29.5h1M2 30.5h7M10 30.5h1M12 30.5h1M15 30.5h1M17 30.5h1M21 30.5h4M29 30.5h1" };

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
