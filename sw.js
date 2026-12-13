// Service worker peta web (rev 0.5): tile & data berversi (?v=) disimpan di cache -> buka ulang & geser peta lebih cepat.
const V = "0.6", CACHE = "tk-" + V, BASE = "tk-base-" + V, MAXB = 4000;
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== BASE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
const BASEHOST = /(arcgisonline\.com|tile\.openstreetmap\.org|tile\.opentopomap\.org)$/;
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  const own = u.origin === self.location.origin && /[?&]v=/.test(u.search) && /\/(tiles|data|data3d|assets)\//.test(u.pathname);
  const base = BASEHOST.test(u.hostname) && r.mode === "cors";
  if (!own && !base) return;
  const name = own ? CACHE : BASE;
  e.respondWith(caches.open(name).then(c => c.match(r).then(hit => hit || fetch(r).then(res => {
    if (res.ok) { c.put(r, res.clone()); if (base) c.keys().then(ks => { if (ks.length > MAXB) ks.slice(0, ks.length - MAXB).forEach(k => c.delete(k)); }); }
    return res; }))));
});
