/** Keeps the app on this phone, so it opens without a connection, and hears about new versions. See scripts/sw.js. */

let found: ServiceWorkerRegistration | undefined;

/** Calls back when a new version is here, whole, and only has to be switched on. */
export function watchForUpdates(ready: () => void): () => void {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return () => {};
  const phone = navigator.serviceWorker;
  // the first one ever is not an update
  const look = (worker: ServiceWorker | null) => {
    if (worker?.state === "installed" && phone.controller) ready();
  };
  const follow = () => {
    const fresh = found?.installing;
    fresh?.addEventListener("statechange", () => look(fresh));
  };
  const check = () => {
    if (!document.hidden) found?.update().catch(() => {}); // no connection: next time
  };
  phone
    .register("/sw.js", { updateViaCache: "none" })
    .then(async (registration) => {
      found = registration;
      look(found.waiting);
      follow();
      found.addEventListener("updatefound", follow);
      check();
      const { active } = await phone.ready;
      const paths = performance.getEntriesByType("resource").map(({ name }) => new URL(name).pathname);
      active?.postMessage({ keep: [...new Set(paths)] });
    })
    .catch(() => {}); // some private windows: then it is a website like any other
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  return () => {
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", check);
  };
}

/** Switches it on. What they were writing is kept, see state/draft.ts. */
export function takeUpdate(): void {
  const again = () => location.reload();
  if (!found?.waiting) return again();
  navigator.serviceWorker.addEventListener("controllerchange", again, { once: true });
  found.waiting.postMessage("go");
}
