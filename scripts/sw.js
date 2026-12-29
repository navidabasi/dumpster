// The app on the phone itself: it opens without a connection, and a new version arrives whole or not at all.
// scripts/headers.mjs fills in the three values below after every build and puts this at /sw.js.
// Dumps and photos are not in here; see src/data/phone.ts.
const VERSION = "__VERSION__";
/** What the app can't open without. */
const NEEDED = __NEEDED__;
/** Everything else there is: letters, faces, sounds. Kept once it has been used. */
const REST = new Set(__REST__);

const APP = `app-${VERSION}`;
const KEPT = "kept";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One file, a few times if it has to be. On a filtered connection a page can come back instead of the file. */
async function get(path, tries = 5) {
  try {
    const answer = await fetch(path, path === "/" ? { cache: "no-cache" } : undefined);
    const isPage = answer.headers.get("Content-Type")?.includes("text/html") ?? false;
    if (!answer.ok || isPage !== (path === "/")) throw new Error(`${path} answered ${answer.status}`);
    return answer;
  } catch (error) {
    if (tries <= 1) throw error;
    await pause(2 ** (6 - tries) * 500);
    return get(path, tries - 1);
  }
}

/** Gets this version. What an earlier try or the last version brought is not fetched again. */
async function install() {
  const app = await caches.open(APP);
  const page = await get("/");
  const names = new Set([...NEEDED, ...REST]);
  const used = (await page.clone().text()).match(/\/_next\/static\/[\w./~-]+\.\w+/g) ?? [];
  // while a new version is being put online, the page and this file can be of two different ones
  if (!used.length || used.some((name) => !names.has(name))) throw new Error("this page is not of this version");
  await app.put("/", page);
  for (const path of NEEDED) {
    if (path === "/" || (await app.match(path))) continue;
    await app.put(path, (await caches.match(path)) ?? (await get(path)));
  }
  // the first one ever has nobody to ask
  if (!self.registration.active) await self.skipWaiting();
}

async function activate() {
  for (const name of await caches.keys()) if (name !== APP && name !== KEPT) await caches.delete(name);
  const kept = await caches.open(KEPT);
  for (const request of await kept.keys()) if (!REST.has(new URL(request.url).pathname)) await kept.delete(request);
  await self.clients.claim();
}

/** Letters, faces and sounds the page already has: they come from the browser's own memory. */
async function keep(paths) {
  const kept = await caches.open(KEPT);
  for (const path of paths) if (REST.has(path) && !(await kept.match(path))) await kept.put(path, await get(path, 1));
}

async function answer(path, range) {
  let file = await caches.match(path);
  if (!file) {
    file = await get(path, 2);
    if (REST.has(path)) await (await caches.open(KEPT)).put(path, file.clone());
  }
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(range ?? "") ?? [];
  if (!from) return file;
  // iPhones ask for a sound in pieces, and play nothing if they get all of it
  const all = await file.blob();
  const end = Math.min(all.size - 1, to ? Number(to) : Infinity);
  return new Response(all.slice(Number(from), end + 1), {
    status: 206,
    headers: { "Content-Type": all.type, "Content-Range": `bytes ${from}-${end}/${all.size}` },
  });
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));
self.addEventListener("message", (event) => {
  if (event.data === "go") event.waitUntil(self.skipWaiting());
  if (event.data?.keep) event.waitUntil(keep(event.data.keep).catch(() => {}));
});
// A reminder, or a folder that is about to close. The words come from the phone itself, see src/state/bell.ts.
self.addEventListener("push", (event) => {
  // "fav:" in front: they were away for long, and tapping it opens one of their favorites
  const [, fav, body] = /^(fav:)?(.*)$/s.exec(event.data?.text() ?? "");
  if (!body) return;
  const look = { body, icon: "/icons/192.png", badge: "/icons/badge.png", tag: "dumpster", dir: "auto", data: fav };
  event.waitUntil(self.registration.showNotification("dumpster", look));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async ([open]) => {
      const fav = event.notification.data ? "/?fav" : null;
      if (!open) return self.clients.openWindow(fav ?? "/");
      await open.focus();
      if (fav) await open.navigate(fav);
    }),
  );
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // "/?in=..." is the way back from Google; it is the same page
  if (!REST.has(url.pathname) && !NEEDED.includes(url.pathname)) return;
  event.respondWith(answer(url.pathname, request.headers.get("Range")).catch(() => fetch(request)));
});
