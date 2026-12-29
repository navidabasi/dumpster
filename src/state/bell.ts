import { remote } from "@/data";
import type { Bell } from "@/data/types";
import { wayHome } from "@/lib/home";
import { wordsFor, wordsNow } from "./lang";
import { getState, setState } from "./store";
import { Trouble } from "@/data/errors";

// Notifications: a reminder to write, and a word when a shared folder is about to close. Our server keeps the time
// and sends them (worker/objects.ts); the words come from here, so they are in the language of this phone.

/** What we told the server last, and for whom. */
const KEY = "dumpster:bell";

type Kept = { uid: string; told: string; at: string | null };

function read(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
  } catch {
    return null;
  }
}
function write(kept: Kept | null): void {
  try {
    if (kept) localStorage.setItem(KEY, JSON.stringify(kept));
    else localStorage.removeItem(KEY);
  } catch {
    // private browsing: until the tab closes
  }
}

/** "home": an iPhone, which allows it once the app is on the home screen. */
export function canRing(): "yes" | "home" | "no" {
  if ("PushManager" in window && "Notification" in window && "serviceWorker" in navigator) return "yes";
  return wayHome() === "iphone" ? "home" : "no";
}

const slow = <T>(work: Promise<T>): Promise<T> =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Trouble("unreachable")), 20_000))]);

/** The address of this phone at its maker's. */
async function subscribe(): Promise<PushSubscription> {
  const { pushManager } = await slow(navigator.serviceWorker.ready);
  const had = await pushManager.getSubscription();
  if (had) return had;
  const key = await (await remote()).bellKey();
  if (!key) throw new Trouble("not-set-up");
  try {
    return await slow(pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  } catch (error) {
    throw error instanceof Trouble ? error : new Trouble("unreachable", error);
  }
}

async function tell(uid: string, at: string | null): Promise<void> {
  const { endpoint, keys } = (await subscribe()).toJSON();
  const { lines, closing, away } = wordsNow().bell;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const bell: Bell = {
    push: { endpoint: endpoint!, p256dh: keys!.p256dh, auth: keys!.auth },
    at,
    zone,
    lines,
    closing,
    away,
  };
  const told = JSON.stringify(bell);
  if (read()?.told !== told) await (await remote()).bell(bell);
  write({ uid, told, at });
}

/** Turns notifications on; `at` is when to be reminded, or null for only the ones about folders. */
export async function ring(at: string | null): Promise<string | null> {
  const { account } = getState();
  if (!account) return null;
  const t = wordsNow().settings;
  // an iPhone only asks right after a tap, so this comes before anything slow
  if ((await Notification.requestPermission()) !== "granted") return t.blocked;
  try {
    await tell(account.uid, at);
    setState({ bell: { at } });
    return null;
  } catch (error) {
    return wordsFor(error);
  }
}

/** Opened again: another language, time zone or address since then has to be told. */
export function restoreBell(uid: string): void {
  const kept = read();
  if (kept?.uid !== uid || canRing() !== "yes" || Notification.permission !== "granted") return;
  setState({ bell: { at: kept.at } });
  tell(uid, kept.at).catch(() => {}); // next time then
}

/** Signed out: nothing more on this phone. The server finds out the next time it wants to send something. */
export function silence(): void {
  setState({ bell: null });
  if (!read()) return;
  write(null);
  void navigator.serviceWorker?.ready
    .then(({ pushManager }) => pushManager.getSubscription())
    .then((had) => had?.unsubscribe())
    .catch(() => {});
}
