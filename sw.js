// The installed app's offline copy (APP_CONCEPT.md §5, D84): every file of
// the site, cached whole per version, so an update replaces the cache at once.
// sudoku_reasoner/site.py writes the line below; unbuilt, it caches nothing.

const SITE = {"version":"f887602","files":["css/app.css","css/binding.svg","css/book.css","css/brush-head.svg","css/brush.svg","css/calendar.css","css/desk.css","css/eraser.svg","css/font.css","css/grain.webp","css/ink-wash.webp","css/knackpunkte.css","css/room.css","css/seigaiha.svg","css/study.css","css/tea-day.png","css/washi-evening.webp","css/washi.webp","data/daily.json","data/knackpunkte.json","data/starter.json","diagnostics.html","engine/sudoku_reasoner.zip","fonts/AtkinsonHyperlegibleNext.woff2","fonts/OFL.txt","fonts/ShipporiMincho-ExtraBold.woff2","fonts/ShipporiMincho-Medium.woff2","fonts/ShipporiMincho-OFL.txt","fonts/ShipporiMincho-SemiBold.woff2","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","index.html","js/board.js","js/brush.js","js/daily.js","js/diagnostics.js","js/dom.js","js/engine.js","js/face.js","js/geometry.js","js/knackpunkte.js","js/library.js","js/main.js","js/play.js","js/reading.js","js/seals.js","js/session.js","js/settings.js","js/sketch.js","js/step.js","js/store.js","js/strip.js","js/text.js","js/text/de.js","js/text/en.js","js/views/analyse.js","js/views/book.js","js/views/calendar.js","js/views/compare.js","js/views/desk.js","js/views/failure.js","js/views/knackpunkte.js","js/views/leaf.js","js/worker.js","js/writing.js","manifest.webmanifest","pyodide/NOTICE.txt","pyodide/pyodide-lock.json","pyodide/pyodide.asm.mjs","pyodide/pyodide.asm.wasm","pyodide/pyodide.mjs","pyodide/python_stdlib.zip"]};

const PREFIX = "sudoku-app-"; // the origin is shared with the owner's other Pages sites, so only this site's caches
const CACHE = `${PREFIX}${SITE.version}`;

// Each file from the server itself, never the browser's HTTP cache, which may
// still hold the version before.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SITE.files.map(file => new Request(file, { cache: "reload" })))));
});

// A downloaded version takes over when the app starts and asks it to (main.js),
// else once every window of the old one has closed, so a session never mixes
// two versions; the old version's cache goes then.
self.addEventListener("message", event => {
  if (event.data !== "take-over") return;
  event.waitUntil(self.clients.matchAll({ includeUncontrolled: true, type: "window" }).then(list => {
    if (list.length <= 1) return self.skipWaiting();
  }));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// A file from the copy, else the network; a page the copy lacks (the site's
// root) is the app.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(request, { ignoreSearch: true }))
    ?? (request.mode === "navigate" ? await cache.match("index.html") : undefined)
    ?? fetch(request)));
});
