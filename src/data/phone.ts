import type { TroubleCode } from "./errors";
import { type Kept, pathsOf } from "./holds";
import { done, finished, openDb } from "./idb";
import type { Op } from "./types";

// What this phone (or computer) keeps of an account, in the browser's own database, so the app opens and
// works without a connection. Where a browser refuses, like some private windows, it goes on in memory.

/** A change that has not reached the account yet. */
export type Waiting = {
  /** In the order they were made. */
  n: number;
  uid: string;
  op: Op;
  /** Its photos that have arrived already. */
  sent: string[];
  /** How often the account turned it down. */
  fails: number;
  /** Why it stays here until they do something about it. */
  trouble?: TroubleCode;
};

type Store = "kept" | "waiting" | "photos";

let db: Promise<IDBDatabase> | null = null;
/** Photos the browser would not store. */
const memory = new Map<string, Blob>();
let channel: BroadcastChannel | null = null;

async function inDb<T>(
  stores: Store[],
  mode: IDBTransactionMode,
  work: (at: (store: Store) => IDBObjectStore) => T | Promise<T>,
): Promise<T> {
  for (let again = true; ; again = false) {
    try {
      db ??= openDb("dumpster", 1, (fresh) => {
        fresh.createObjectStore("kept");
        fresh.createObjectStore("waiting", { keyPath: "n" });
        fresh.createObjectStore("photos");
      });
      const tx = (await db).transaction(stores, mode);
      const end = finished(tx);
      end.catch(() => {}); // `work` may fail first
      const result = await work((store) => tx.objectStore(store));
      await end;
      return result;
    } catch (error) {
      // iPhones close the database of an app that was away for a while
      db = null;
      if (!again) throw error;
    }
  }
}

/** Resolves with whether it is really stored. Other tabs hear about it. */
async function write(stores: Store[], work: (at: (store: Store) => IDBObjectStore) => void): Promise<boolean> {
  try {
    await inDb(stores, "readwrite", work);
    channel?.postMessage("changed");
    return true;
  } catch {
    return false;
  }
}

/** Calls back when another tab changed something here. */
export function listen(changed: () => void): void {
  if (channel || !("BroadcastChannel" in window)) return;
  channel = new BroadcastChannel("dumpster");
  channel.onmessage = changed;
}

export async function read(uid: string): Promise<{ kept?: Kept; waiting: Waiting[] } | null> {
  try {
    return await inDb(["kept", "waiting"], "readonly", async (at) => {
      const [kept, waiting] = await Promise.all([
        done<Kept | undefined>(at("kept").get(uid)),
        done<Waiting[]>(at("waiting").getAll()),
      ]);
      return { kept, waiting: waiting.filter((item) => item.uid === uid) };
    });
  } catch {
    return null;
  }
}

/** Stores a change with its photos: all of it, or nothing. */
export async function keep(item: Waiting, photos: Map<string, Blob> = new Map()): Promise<boolean> {
  const stored = await write(["waiting", "photos"], (at) => {
    photos.forEach((blob, path) => at("photos").put(blob, path));
    at("waiting").put(item);
  });
  if (!stored) photos.forEach((blob, path) => memory.set(path, blob));
  return stored;
}

/** These are over, whether they arrived or not. */
export const drop = (items: number[]): Promise<boolean> =>
  write(["waiting"], (at) => items.forEach((n) => at("waiting").delete(n)));

/** The account answered: this is what it holds now, and that one change is part of it. */
// shortcut: writes all dumps each time, which is fine up to a few thousand; give each its own row after that
export const settle = (uid: string, kept: Kept, item?: number): Promise<boolean> =>
  write(["kept", "waiting"], (at) => {
    at("kept").put(kept, uid);
    if (item !== undefined) at("waiting").delete(item);
  });

export async function photo(path: string): Promise<Blob | undefined> {
  const blob = memory.get(path);
  if (blob) return blob;
  return inDb(["photos"], "readonly", (at) => done<Blob | undefined>(at("photos").get(path))).catch(() => undefined);
}

export const keepPhoto = (path: string, blob: Blob): Promise<unknown> =>
  inDb(["photos"], "readwrite", (at) => void at("photos").put(blob, path)).catch(() => {});

const allOf = (uid: string) => IDBKeyRange.bound(`users/${uid}/`, `users/${uid}/\uffff`);

/** Photos that are in no dump any more. Looks at what is waiting in the same go, or it could take one just added. */
export const tidy = (uid: string, used: string[]): Promise<unknown> =>
  inDb(["waiting", "photos"], "readwrite", async (at) => {
    const [paths, waiting] = await Promise.all([
      done(at("photos").getAllKeys(allOf(uid))),
      done<Waiting[]>(at("waiting").getAll()),
    ]);
    const needed = new Set<IDBValidKey>([...used, ...waiting.flatMap(({ op }) => pathsOf(op))]);
    for (const path of paths) if (!needed.has(path)) at("photos").delete(path);
  }).catch(() => {});

/** Signed out: nothing of the account stays on this phone. */
export async function wipe(uid: string): Promise<void> {
  memory.clear();
  await write(["kept", "waiting", "photos"], (at) => {
    at("kept").delete(uid);
    at("photos").delete(allOf(uid));
    const all = at("waiting").openCursor();
    all.onsuccess = () => {
      const row = all.result;
      if (!row) return;
      if ((row.value as Waiting).uid === uid) row.delete();
      row.continue();
    };
  });
}
