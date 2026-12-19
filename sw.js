const files = [
  "/session.js",
  "/field.html",
  "/field.js",
  "/chat.js",
  "/operations.css",
  "/qr.js",
];
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open("setu-field-6").then((c) => c.addAll(files))),
);
self.addEventListener("fetch", (e) => {
  if (files.includes(new URL(e.request.url).pathname))
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
