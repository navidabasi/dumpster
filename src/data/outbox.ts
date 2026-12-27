import { codeOf, Trouble, type TroubleCode } from "./errors";
import { after, dumpOf, type Kept, NOTHING, pathsIn, pathsOf, pathsShared, withNews } from "./holds";
import { remote } from ".";
import * as phone from "./phone";
import type { Account, News, Op } from "./types";

// Every change to the account goes through here: it is stored on the phone, shows at once, and is sent when
// there is a connection. One at a time and in order, again and again until the account has it.

/** Why a dump is still only on this phone. "sending" means it is taking a while. */
export type Held = TroubleCode | "sending";

export type Seen = Kept & {
  /** The account itself has answered since the app opened. */
  heard: boolean;
  /** Why nothing gets through right now. */
  failure: TroubleCode | null;
  /** By dump id. */
  held: Record<string, Held>;
};

export type Listener = {
  see(seen: Seen): void;
  /** Changes that had to wait for a connection have all arrived. */
  sent(): void;
  /** The account turned down a change that can't wait for a better moment. It is taken back. */
  refused(code: TroubleCode): void;
  /** The sign-in is over, and nothing was waiting. */
  signedOut(): void;
};

const SECONDS = [4, 10, 30, 60, 120, 300];
/** How often it looks for news from other devices while the app is open. */
const LOOK_AGAIN = 120;
/** After this many milliseconds we say that something is on its way. */
const SLOW = 4000;
/** Nothing wrong with the change itself: the same thing can work in a while. */
const LATER: TroubleCode[] = ["offline", "unreachable", "too-many", "busy", "signed-out"];

let who: Account | null = null;
let listener: Listener | null = null;
let kept: Kept = NOTHING;
let waiting: phone.Waiting[] = [];
/** The ones the browser would not store. */
const homeless = new Set<number>();
let heard = false;
let failure: TroubleCode | null = null;
let misses = 0;
let slow = false;
/** Something had to wait. */
let late = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let last = 0;

const now = (): Kept => waiting.reduce((holds, { op }) => after(holds, op), kept);

function show(): void {
  const held: Seen["held"] = {};
  for (const { op, trouble } of waiting) {
    const id = dumpOf(op);
    const why = trouble ?? (slow ? "sending" : failure);
    if (id && why) held[id] ??= why;
  }
  listener?.see({ ...now(), heard, failure, held });
}

/** Another tab may have added something, or sent it. */
async function reload(): Promise<void> {
  const uid = who?.uid;
  if (!uid) return;
  const found = await phone.read(uid);
  if (who?.uid !== uid || !found) return;
  kept = found.kept ?? kept;
  waiting = [...found.waiting, ...waiting.filter(({ n }) => homeless.has(n))].sort((a, b) => a.n - b.n);
}

/** Shows what this phone has of the account, and then what is new. `news` when it has just answered. */
export async function open(account: Account, tell: Listener, news?: News): Promise<void> {
  who = account;
  listener = tell;
  phone.listen(() => void reload().then(show));
  addEventListener("online", hurry);
  document.addEventListener("visibilitychange", look);
  // some browsers never answer when asked for their database
  await Promise.race([reload(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  if (who?.uid !== account.uid) return;
  if (news) {
    kept = NOTHING; // this is all of it
    await hear(account.uid, news);
  } else show();
  void send();
}

/** Signs this phone out. Unless told to keep it, everything it had of the account goes. */
export async function close(keep = false): Promise<void> {
  const uid = who?.uid;
  who = listener = failure = null;
  kept = NOTHING;
  waiting = [];
  homeless.clear();
  heard = slow = late = false;
  misses = 0;
  clearTimeout(timer);
  removeEventListener("online", hurry);
  document.removeEventListener("visibilitychange", look);
  if (uid && !keep) await phone.wipe(uid);
}

export const isWaiting = (): boolean => waiting.length > 0;

/** Zeros and halves of an emoji: the database would turn the whole change down for them. */
const clean = (_: string, value: unknown): unknown =>
  typeof value === "string"
    ? value.replace(/\0|[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (found) => (found.length === 2 ? found : ""))
    : value;

/**
 * Makes a change: on screen at once. Resolves when it is safe on this phone; the account gets it whenever it
 * can. `photos` are the new ones it brings, by path. Rejects only if there is neither room here nor a connection.
 */
export async function change(wanted: Op, photos?: Map<string, Blob>): Promise<void> {
  if (!who) throw new Trouble("signed-out");
  const op = JSON.parse(JSON.stringify(wanted), clean) as Op;
  // in order, also between two tabs
  last = Math.max(last + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000));
  const item: phone.Waiting = { n: last, uid: who.uid, op, sent: [], fails: 0 };
  const over = waiting.filter((other) => makesPointless(op, other.op)).map(({ n }) => n);
  waiting = [...waiting.filter(({ n }) => !over.includes(n)), item];
  homeless.add(item.n);
  show();
  const stored = await phone.keep(item, photos);
  if (over.length) await phone.drop(over);
  if (stored) {
    homeless.delete(item.n);
    void send();
    return;
  }
  await send();
  const left = waiting.find(({ n }) => n === item.n);
  if (!left) return;
  waiting = waiting.filter(({ n }) => n !== item.n);
  homeless.delete(item.n);
  show();
  throw new Trouble(left.trouble ?? failure ?? "storage-full");
}

const makesPointless = (op: Op, earlier: Op): boolean =>
  op.do === "delete" ? op.ids.includes(dumpOf(earlier) ?? "") : op.do === "theme" && earlier.do === "theme";

/** Someone asked: try everything again now, also what was turned down. */
export async function again(): Promise<void> {
  for (const item of waiting) {
    if (!item.trouble) continue;
    delete item.trouble;
    item.fails = 0;
    await phone.keep(item);
  }
  misses = 0;
  slow = true;
  show();
  await send();
}

function hurry(): void {
  misses = 0;
  void send();
}
function look(): void {
  if (!document.hidden) void send();
}

const askNews = async (uid: string, op: Op | null = null): Promise<News> =>
  (await remote()).sync(op, kept.since, uid, kept.shared?.mark);

let sending: Promise<void> | null = null;
let more = false;

/** Sends what is waiting and asks what is new. While it runs, asking again only makes it go round once more. */
export function send(): Promise<void> {
  more = true;
  sending ??= (async () => {
    try {
      while (more) {
        more = false;
        await inTurn(round);
      }
    } finally {
      sending = null;
    }
  })();
  return sending;
}

/** One tab at a time, or both would send the same thing. That would do no harm, but takes twice as long. */
async function inTurn(work: () => Promise<void>): Promise<void> {
  if ("locks" in navigator) await navigator.locks.request("dumpster-send", work);
  else await work();
}

/** What comes next. A change to a dump that is stuck here has to wait for that one. */
function next(): phone.Waiting | undefined {
  const stuck = new Set(waiting.filter(({ trouble }) => trouble).map(({ op }) => dumpOf(op)));
  return waiting.find(({ op, trouble }) => !trouble && !stuck.has(dumpOf(op) ?? "nothing is stuck"));
}

async function round(): Promise<void> {
  if (!who) return;
  const { uid } = who;
  clearTimeout(timer);
  let stopped: TroubleCode | null = null;
  for (let item = next(), asked = false; item || !asked; item = next(), asked = true) {
    const lamp = setTimeout(() => {
      slow = true;
      show();
    }, SLOW);
    try {
      if (item) await carry(uid, item);
      else await hear(uid, await askNews(uid));
    } catch (error) {
      if (who?.uid !== uid) return;
      const code = codeOf(error);
      if (code === "unknown") console.warn("dumpster:", error);
      if (!item || !(await turnedDown(uid, item, code))) stopped = code;
    } finally {
      clearTimeout(lamp);
    }
    if (who?.uid !== uid) return;
    if (stopped) break;
  }
  slow = false;
  failure = stopped;
  misses = stopped ? misses + 1 : 0;
  if (stopped === "signed-out" && !waiting.length) return listener?.signedOut();
  show();
  if (stopped) late = waiting.length > 0;
  else if (late) {
    late = false;
    listener?.sent();
  }
  const wait = stopped ? SECONDS[Math.min(misses, SECONDS.length) - 1] : LOOK_AGAIN;
  timer = setTimeout(look, wait * 1000);
}

/** Photos first, then the change that needs them. */
async function carry(uid: string, item: phone.Waiting): Promise<void> {
  const far = await remote();
  const there = new Set([...item.sent, ...pathsIn(kept)]);
  for (const path of pathsOf(item.op)) {
    if (there.has(path)) continue;
    const blob = await phone.photo(path);
    if (!blob) {
      // the browser threw it away; better the words without it than nothing
      item.op = without(item.op, path);
      continue;
    }
    await far.putFile(path, blob);
    item.sent.push(path);
    if (!homeless.has(item.n)) await phone.keep(item);
  }
  await hear(uid, await askNews(uid, item.op), item.n);
}

function without(op: Op, path: string): Op {
  if (op.do === "add" || op.do === "addPhotos")
    return { ...op, photos: op.photos.filter((photo) => photo.path !== path) };
  return op.do === "profile" ? { ...op, avatar: kept.profile?.avatarPath ?? null } : op;
}

async function hear(uid: string, news: News, item?: number): Promise<void> {
  if (who?.uid !== uid) return;
  const askedForAll = kept.since === null;
  kept = withNews(kept, news);
  failure = null;
  waiting = waiting.filter(({ n }) => n !== item);
  if (item !== undefined) homeless.delete(item);
  if (kept.since && (!heard || news.shared))
    void phone.tidy(uid, [...pathsIn(now()), ...pathsShared(kept.shared).map(home)]);
  heard ||= kept.since !== null;
  show();
  await phone.settle(uid, kept, item);
  if (!kept.since && !askedForAll) await hear(uid, await askNews(uid));
}

/** The account said no to this one. Resolves with whether the others can go on. */
async function turnedDown(uid: string, item: phone.Waiting, code: TroubleCode): Promise<boolean> {
  item.fails += LATER.includes(code) ? 0 : 1;
  // an old photo with this name is on its way out; asking for news makes the server finish that
  if (code === "busy")
    await askNews(uid).then(
      (news) => hear(uid, news),
      () => {},
    );
  if (LATER.includes(code) || (code === "unknown" && item.fails < 4)) return false;
  if (code === "photos-missing" && item.fails < 3) {
    item.sent = [];
    if (!homeless.has(item.n)) await phone.keep(item);
    return true;
  }
  if (item.op.do === "add" || item.op.do === "addPhotos") {
    // what they wrote stays, with the reason next to it
    item.trouble = code === "photos-missing" ? "refused" : code;
    if (!homeless.has(item.n)) await phone.keep(item);
  } else {
    waiting = waiting.filter(({ n }) => n !== item.n);
    await phone.drop([item.n]);
    listener?.refused(code);
  }
  return true;
}

/** Where a photo is on this phone. Other people's are with ours, so they go when we do. */
const home = (path: string): string =>
  !who || path.startsWith(`users/${who.uid}/`) ? path : `users/${who.uid}/from/${path}`;

/** A photo, from this phone if it has it. */
export async function fetchPhoto(path: string): Promise<Blob> {
  const here = await phone.photo(home(path));
  if (here) return here;
  const blob = await (await remote()).getFile(path);
  if (who) void phone.keepPhoto(home(path), blob);
  return blob;
}
