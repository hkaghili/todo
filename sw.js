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

// How long to wait for the internet before showing the saved copy instead
const WAIT_MS = 3000;

// Every time a file is needed: try the internet, keep the fresh copy, fall back to the saved one
self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;

  // The saved copy of this file (for the app's page, the saved app), or nothing
  function savedCopy() {
    return caches.match(request, { ignoreSearch: true }).then(function (saved) {
      if (saved) return saved;
      if (request.mode === "navigate") return caches.match("./");
    });
  }

  // Ask the website for the file. "no-cache" makes the browser check for a newer version
  // instead of reusing one it fetched a few minutes ago. A good answer is also saved for
  // offline use; waitUntil keeps the helper running until that's done.
  const fromInternet = fetch(request, { cache: "no-cache" }).then(function (response) {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.put(request, copy); }));
    }
    return response;
  });

  event.respondWith(new Promise(function (resolve) {
    let answered = false;
    function answer(response) {
      if (!answered && response) {
        answered = true;
        resolve(response);
      }
    }
    // If the internet is slow (weak signal), show the saved copy after a few seconds.
    // If there's no saved copy yet, keep waiting for the internet.
    const timer = setTimeout(function () { savedCopy().then(answer); }, WAIT_MS);
    fromInternet
      .then(function (response) {
        clearTimeout(timer);
        answer(response);
      })
      .catch(function () {
        clearTimeout(timer);
        savedCopy().then(function (saved) { answer(saved || Response.error()); });
      });
  }));
});
