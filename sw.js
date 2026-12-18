// Opens from the phone with no signal. tools/stamp.mjs rewrites V; never hand-edit it.
const V = "jg-4bf05a4fe375";
const FILES = ["./", "styles.css", "js/sg.js", "js/start.js", "js/store.js", "js/app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "fonts/barlow-condensed-latin-600-normal.woff2"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("jg-") && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request.mode === "navigate" ? "./" : e.request)).then(hit => hit || fetch(e.request)));
});
