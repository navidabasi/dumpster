/** How this device puts dumpster on its home screen. "phone" and "computer" have a button for it, the rest a menu. */
export type Way = "phone" | "computer" | "iphone" | "android" | "mac";

type InstallEvent = Event & { prompt(): Promise<unknown> };
declare global {
  interface Window {
    /** The browser's own question, kept until someone presses our button. Chrome, Edge and Samsung only. */
    askInstall?: InstallEvent;
  }
}

const CHANGED = "dumpster:install";

/** Runs in the page's head: the browser may offer this before the app is there. */
export const HOME_SCRIPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.askInstall=e;dispatchEvent(new Event("${CHANGED}"))})`;

/** Null when it is open as an app already, or when this browser can't do it. */
export function wayHome(): Way | null {
  const { userAgent, maxTouchPoints } = navigator;
  const { standalone } = navigator as { standalone?: boolean };
  if (standalone || window.matchMedia("(display-mode: standalone)").matches) return null;
  if (window.askInstall) return /Android/.test(userAgent) ? "phone" : "computer";
  // these only offer it while it isn't installed, so no offer means there is nothing to do
  if ("onbeforeinstallprompt" in window) return null;
  // pages inside other apps don't say Safari, and can't do it. an iPad says it is a Mac, but Macs have no touch screen
  if (
    /Safari\//.test(userAgent) &&
    (/iPhone|iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1))
  )
    return "iphone";
  if (/Android.*Firefox/.test(userAgent)) return "android";
  const safari = /Macintosh.*Version\/(\d+).*Safari/.exec(userAgent);
  return safari && Number(safari[1]) >= 17 ? "mac" : null;
}

export function onWayChange(changed: () => void): () => void {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
}

/** Opens the browser's own question. It works once; the browser makes a new one if the answer was no. */
export function install(): void {
  const event = window.askInstall;
  window.askInstall = undefined;
  void event?.prompt();
  window.dispatchEvent(new Event(CHANGED));
}

const ASKED_KEY = "dumpster:home";
let asked = false;

/** Whether the card may come up by itself. It does so once on each device. */
export function mayAsk(): boolean {
  try {
    return !asked && !localStorage.getItem(ASKED_KEY);
  } catch {
    return !asked;
  }
}

export function markAsked(): void {
  asked = true;
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    // private browsing: not again until the next visit
  }
}
