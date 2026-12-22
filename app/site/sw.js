// Keeps the page on the phone, so it opens without the internet. build.py puts in the version (it changes whenever any
// of the files do) and the files. The page opens from the phone at once; a newer one is fetched behind it, and the page
// says when it's ready.
"use strict";
const NAME = "timetables-/*VERSION*/";
const FILES = [/*FILES*/];
const here = (file) => new URL(file, self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(NAME)
    .then((cache) => cache.addAll(FILES.map((file) => new Request(here(file), { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

// Other tools share this address, so only this page's own older copies go.
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.indexOf("timetables-") === 0 && name !== NAME).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const address = event.request.url.split(/[?#]/)[0].replace(/index\.html$/, "");
  if (event.request.method !== "GET" || !FILES.some((file) => here(file) === address)) return; // the speed test, for one
  event.respondWith(caches.open(NAME).then((cache) => cache.match(address)).then((found) => found || fetch(event.request)));
});
