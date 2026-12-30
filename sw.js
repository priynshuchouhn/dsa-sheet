// Keeps this page working without internet. Online, visitors always get the newest version first.
const FOLDER = "dsa-sheet", CACHE = `rev-${FOLDER}-v1`, FONTS = "rev-fonts-v1";
const HOME = new URL("./", self.location).href;
const CORE = [HOME, ...["manifest.webmanifest", "icon-192.png"].map(f => new URL(f, HOME).href)];
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;650;750&family=JetBrains+Mono:wght@500;700&display=swap";
const LOOSE = { ignoreVary: true };

async function save() {
  const c = await caches.open(CACHE);
  await c.addAll(CORE.map(u => new Request(u, { cache: "no-cache" })));
}
async function saveFonts() {                       // nice to have: without them the page uses the phone's own font
  const c = await caches.open(FONTS), old = await c.match(FONT_CSS, LOOSE), res = old || await fetch(FONT_CSS);
  if (!res.ok) return;
  const css = await res.clone().text();
  const urls = [...new Set([...css.matchAll(/\/\* latin \*\/[^}]*?url\(([^)]+)\)/g)].map(m => m[1]))];
  await Promise.all(urls.map(async u => { if (!(await c.match(u, LOOSE))) await c.add(u); }));
  if (!old) await c.put(FONT_CSS, res);
}
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(save().then(() => saveFonts().catch(() => {}))); });
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(`rev-${FOLDER}-v`) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("message", e => {            // "Save all for offline" on the bookshelf asks for a fresh copy
  if (e.data === "refresh") e.waitUntil(save().then(() => e.ports[0]?.postMessage("ok"), () => e.ports[0]?.postMessage("failed")));
});

async function newestFirst(req, key) {
  const c = await caches.open(CACHE), old = await c.match(key, LOOSE);
  const net = fetch(req).then(res => { if (res.ok && !res.redirected) c.put(key, res.clone()); return res; });
  if (!old) return net;
  net.catch(() => {});
  const slow = new Promise(r => setTimeout(r, 4000, old));   // a very slow network counts as offline
  return Promise.race([net.then(r => r.status >= 500 ? old : r, () => old), slow]);
}
async function savedFirst(url) {
  const c = await caches.open(FONTS), old = await c.match(url, LOOSE);
  if (old) return old;
  const res = await fetch(url); if (res.ok) c.put(url, res.clone());
  return res;
}
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(savedFirst(r.url));
  if (u.origin !== location.origin) return;
  let key = u.origin + u.pathname; if (key === HOME + "index.html") key = HOME;
  if (CORE.includes(key)) e.respondWith(newestFirst(r, key));
});
