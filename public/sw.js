// Service worker: hanya untuk notifikasi. Tidak menyimpan cache, jadi dashboard selalu versi terbaru.
// Terjemahan notifikasi sesuai bahasa yang dipilih di perangkat ini.
try { importScripts("/i18n.js"); } catch { /* tanpa terjemahan: tetap bahasa Indonesia */ }
const tr = (s) => (self.translateText ? self.translateText(s) : s);
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data.json(); } catch { /* pesan kosong atau rusak: tetap tampilkan sesuatu */ }
  event.waitUntil(self.registration.showNotification(tr(d.title || "VantaTrade"), {
    body: tr(d.body || "Ada aktivitas posisi."),
    icon: "/icon-192.png",
    badge: "/badge.png",
    tag: d.tag,
    timestamp: d.at,
    vibrate: [120, 60, 120],
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then((list) => (list[0] ? list[0].focus() : self.clients.openWindow("/"))));
});
