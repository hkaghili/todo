// The offline helper ("service worker") for My Todo List.
// It keeps a copy of the app's files on the phone. Each time the app opens it tries the
// internet first, so people get the newest version, and uses the saved copy when offline.
// (Tasks are not kept here: they're saved by script.js in the phone's browser storage.)

const CACHE = "my-todo-list";
const FILES = ["./", "index.html", "style.css", "script.js", "manifest.json", "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "atkinson-hyperlegible-400.woff2", "atkinson-hyperlegible-700.woff2"];

// How long to wait for the internet before showing the saved copy instead
const WAIT_MS = 3000;

// The page, style.css and script.js must always be the same version, or the buttons can
// stop working. So this remembers where each open page came from ("internet" or "saved"),
// and its style.css and script.js are then taken from the same place.
// (If the helper was restarted and has forgotten, it just tries the internet first.)
const pageCameFrom = new Map();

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

  // Where the page asking for this file came from (unknown for the page itself)
  const pageId = isPage ? event.resultingClientId : event.clientId;
  const page = isPage ? undefined : pageCameFrom.get(event.clientId);

  event.respondWith(new Promise(function (resolve) {
    let answered = false;
    function answer(response, from) {
      if (!answered && response) {
        answered = true;
        if (isPage && pageId) pageCameFrom.set(pageId, from);
        resolve(response);
      }
    }
    function answerSaved() {
      return savedCopy().then(function (saved) { answer(saved, "saved"); });
    }

    // If the page is a saved copy, use the saved copy of this file too, straight away.
    // If the page came from the internet, wait for the internet (no saved copy unless it fails).
    // Otherwise, if the internet is slow (weak signal), show the saved copy after a few seconds.
    // If there's no saved copy yet, keep waiting for the internet.
    const timer = page === "internet" ? null
      : setTimeout(answerSaved, page === "saved" ? 0 : WAIT_MS);

    fromInternet
      .then(function (response) {
        clearTimeout(timer);
        if (page === "saved") {
          // A saved page gets the saved copy even if the internet answered first
          savedCopy().then(function (saved) { answer(saved || response, "saved"); });
        } else if (response.ok || response.type === "opaqueredirect") {
          answer(response, "internet");
        } else {
          // The website answered with an error page (for example 404 if the site is
          // moved or switched off): show the saved app instead, if there is one
          savedCopy().then(function (saved) {
            if (saved) answer(saved, "saved"); else answer(response, "internet");
          });
        }
      })
      .catch(function () {
        // No internet at all
        clearTimeout(timer);
        savedCopy().then(function (saved) { answer(saved || Response.error(), "saved"); });
      });
  }));
});
