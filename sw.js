// The offline helper ("service worker") for My Todo List.
// It keeps a copy of the app's files on the phone. Each time the app opens it tries the
// internet first, so people get the newest version, and uses the saved copy when offline.
// (Tasks are not kept here: they're saved by index.html in the phone's browser storage.)

const CACHE = "my-todo-list";
const FILES = ["./", "index.html", "manifest.json", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

// How long to wait for the internet before showing the saved copy instead
const WAIT_MS = 3000;

// First time (and whenever sw.js changes): save a copy of every file.
// "no-cache" makes sure these are the newest files, not ones the browser kept from earlier.
self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES.map(function (file) { return new Request(file, { cache: "no-cache" }); }));
  }));
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

// Every time a file is needed: try the internet, keep the fresh copy, fall back to the saved one
self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;

  // The app has one page. However it was opened (even from a link with "?..." added),
  // its copy is always saved and looked up under "./", so there is only ever one copy.
  const isPage = request.mode === "navigate";
  const savedAs = isPage ? "./" : request;

  function savedCopy() {
    return isPage ? caches.match("./") : caches.match(request, { ignoreSearch: true });
  }

  // Ask the website for the file. "no-cache" makes the browser check for a newer version
  // instead of reusing one it fetched a few minutes ago. A good answer is copied for saving.
  let saving = Promise.resolve();
  const fromInternet = fetch(request, { cache: "no-cache" }).then(function (response) {
    if (response.ok) {
      const copy = response.clone();
      saving = caches.open(CACHE).then(function (cache) { return cache.put(savedAs, copy); });
    }
    return response;
  });

  // Keep the helper running until the fresh copy is saved, even if the saved copy was
  // already shown because the internet was slow. (This must be set up straight away.)
  event.waitUntil(fromInternet.then(function () { return saving; }).catch(function () {}));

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
        if (response.ok || response.type === "opaqueredirect") {
          answer(response);
        } else {
          // The website answered with an error page (for example 404 if the site is
          // moved or switched off): show the saved app instead, if there is one
          savedCopy().then(function (saved) { answer(saved || response); });
        }
      })
      .catch(function () {
        // No internet at all
        clearTimeout(timer);
        savedCopy().then(function (saved) { answer(saved || Response.error()); });
      });
  }));
});
