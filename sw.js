// The offline helper ("service worker") for My Todo List.
// It keeps a copy of the app's files on the phone. Each time the app opens it tries the
// internet first, so people get the newest version, and uses the saved copy when offline.
// (Tasks are not kept here: they're saved by index.html in the phone's browser storage.)

const CACHE = "my-todo-list";
const FILES = ["./", "index.html", "manifest.json", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

// First time: save a copy of every file
self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(FILES); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

// Every time a file is needed: try the internet, keep the fresh copy, fall back to the saved one
self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;

  event.respondWith(
    fetch(request)
      .then(function (response) {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      })
      .catch(function () {
        return caches.match(request, { ignoreSearch: true }).then(function (saved) {
          if (saved) return saved;
          if (request.mode === "navigate") return caches.match("./");
          return Response.error();
        });
      })
  );
});
