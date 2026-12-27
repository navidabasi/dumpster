import { nameFrom } from "@/lib/text";
import { Trouble } from "./errors";
import { after, pathsIn } from "./holds";
import * as sharing from "./local-shared";
import { done, finished, openDb } from "./idb";
import type { Remote } from "./remote";
import type { Account, Dump, Folder, Holds, News, Profile } from "./types";

// Local mode: an account that lives in this browser, and signing in is only pretend. It answers only while
// the browser is online, like the real one. For working on the app and testing it.

type User = Omit<Account, "password"> & { password: string | null };
type Owned<T> = T & { uid: string };
type Store = "users" | "dumps" | "folders" | "profiles" | "files";

const SESSION = "dumpster:local-session";
const GOOGLE_EMAIL = "you@gmail.com";

/** Enough to notice a wrong password; this is not a real login. */
async function scramble(uid: string, password: string): Promise<string> {
  if (!crypto.subtle) return "unchecked"; // plain http, for instance a phone on the same wifi
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uid}:${password}`));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function strip<T>(row: Owned<T>): T {
  const rest: Partial<Owned<T>> = { ...row };
  delete rest.uid;
  return rest as T;
}

export async function localRemote(): Promise<Remote> {
  console.info("dumpster: local mode. dumps stay in this browser, and signing in is only pretend.");
  const db = await openDb("dumpster-local", 1, (fresh) => {
    fresh.createObjectStore("users", { keyPath: "uid" });
    fresh.createObjectStore("dumps", { keyPath: "id" }).createIndex("uid", "uid");
    fresh.createObjectStore("folders", { keyPath: "id" }).createIndex("uid", "uid");
    fresh.createObjectStore("profiles", { keyPath: "uid" });
    fresh.createObjectStore("files");
  });

  const read = (store: Store) => db.transaction(store).objectStore(store);
  const owned = async <T>(store: Store, uid: string): Promise<T[]> =>
    (await done<Owned<T>[]>(read(store).index("uid").getAll(uid))).map(strip);
  const findUser = (uid: string): Promise<User | undefined> => done(read("users").get(uid));
  const uidFor = (email: string): string => `local-${email.trim().toLowerCase()}`;

  async function write(stores: Store[], change: (at: (store: Store) => IDBObjectStore) => void): Promise<void> {
    const tx = db.transaction(stores, "readwrite");
    const ending = finished(tx);
    change((store) => tx.objectStore(store));
    await ending;
  }

  async function everything(uid: string): Promise<Holds> {
    const [dumps, folders, profile] = await Promise.all([
      owned<Dump>("dumps", uid),
      owned<Folder>("folders", uid),
      done<Owned<Profile> | undefined>(read("profiles").get(uid)),
    ]);
    return { dumps, folders, profile: profile ? strip(profile) : null, shared: null };
  }

  async function put(uid: string, had: Holds, has: Holds): Promise<void> {
    const gone = <T>(before: T[], now: T[], key: (one: T) => string) => {
      const left = new Set(now.map(key));
      return before.map(key).filter((one) => !left.has(one));
    };
    await write(["dumps", "folders", "profiles", "files"], (at) => {
      for (const id of gone(had.dumps, has.dumps, ({ id }) => id)) at("dumps").delete(id);
      for (const id of gone(had.folders, has.folders, ({ id }) => id)) at("folders").delete(id);
      for (const path of gone(pathsIn(had), pathsIn(has), (path) => path)) at("files").delete(path);
      for (const dump of has.dumps) at("dumps").put({ ...dump, uid });
      for (const folder of has.folders) at("folders").put({ ...folder, uid });
      if (has.profile) at("profiles").put({ ...has.profile, uid });
    });
  }

  async function me(): Promise<User> {
    const user = await findUser(localStorage.getItem(SESSION) ?? "");
    if (!user) throw new Trouble("signed-out");
    return user;
  }

  function online(): void {
    if (!navigator.onLine) throw new Trouble("offline");
  }

  function enter({ uid }: User, isNew: boolean): boolean {
    localStorage.setItem(SESSION, uid);
    return isNew;
  }
  async function join(user: User): Promise<boolean> {
    await write(["users"], (at) => at("users").put(user));
    return enter(user, true);
  }

  /** The dump behind a link. */
  async function linked(code: string): Promise<Dump & { theme: string | null }> {
    const link = sharing.linkOf(code);
    const { dumps, profile } = link ? await everything(link.uid) : { dumps: [], profile: null };
    const dump = dumps.find(({ id }) => id === link?.dump);
    if (!dump) throw new Trouble("gone");
    return { ...dump, theme: profile?.theme ?? null };
  }

  return {
    mightBeIn: () => localStorage.getItem(SESSION) !== null,
    async signUp(email, password) {
      online();
      const uid = uidFor(email);
      if (await findUser(uid)) throw new Trouble("email-in-use");
      const secret = await scramble(uid, password);
      return join({ uid, email: email.trim(), name: nameFrom(null, email), password: secret });
    },
    async signIn(email, password) {
      online();
      const user = await findUser(uidFor(email));
      if (!user || user.password !== (await scramble(user.uid, password))) throw new Trouble("wrong-password");
      return enter(user, false);
    },
    async google() {
      online();
      const uid = uidFor(GOOGLE_EMAIL);
      const user = await findUser(uid);
      return user ? enter(user, false) : join({ uid, email: GOOGLE_EMAIL, name: "you", password: null });
    },
    async resetPassword() {
      online();
    },
    async useLink() {
      online();
      throw new Trouble("old-link");
    },
    async signOut() {
      localStorage.removeItem(SESSION);
      online();
    },

    async goodbye(password) {
      online();
      const user = await me();
      if (user.password && user.password !== (await scramble(user.uid, password))) throw new Trouble("wrong-password");
      await put(user.uid, await everything(user.uid), { dumps: [], folders: [], profile: null, shared: null });
      await write(["users", "profiles"], (at) => {
        at("users").delete(user.uid);
        at("profiles").delete(user.uid);
      });
      localStorage.removeItem(SESSION);
    },

    async sync(op, _since, wanted, known): Promise<News> {
      online();
      const user = await me();
      if (wanted && wanted !== user.uid) throw new Trouble("signed-out");
      const { uid, email, name } = user;
      const had = await everything(uid);
      const has = op && !sharing.change(uid, op) ? after(had, op) : had;
      if (op) await put(uid, had, has);
      const shared = await sharing.shared(uid, everything);
      return {
        ...sharing.mine(uid, has),
        shared: shared.mark === known ? null : shared,
        now: new Date().toISOString(),
        gone: op?.do === "delete" ? op.ids : [],
        total: has.dumps.length,
        account: { uid, email, name, password: user.password !== null },
      };
    },
    async putFile(path, blob) {
      online();
      await write(["files"], (at) => at("files").put(blob, path));
    },
    async getFile(asked) {
      online();
      const [, code, k] = /^seen\/(\w+)\/(\d)$/.exec(asked) ?? [];
      const path = code ? (await linked(code)).photos[Number(k)].path : asked;
      const blob = await done<Blob | undefined>(read("files").get(path));
      if (!blob) throw new Trouble("unknown");
      return blob;
    },

    async share(dump, on) {
      online();
      sharing.share((await me()).uid, dump, on);
    },
    async see(code) {
      online();
      const { body, date, photos, theme } = await linked(code);
      return { body, date, theme, photos };
    },
    async invite(folder) {
      online();
      return sharing.invite((await me()).uid, folder);
    },
    async invited(code) {
      online();
      const { owner, folder } = sharing.inviteOf(code);
      const { folders, profile } = await everything(owner);
      return { folder: folders.find(({ id }) => id === folder)?.name ?? "", by: profile?.displayName ?? null };
    },
    async join(code) {
      online();
      return sharing.join((await me()).uid, code);
    },
    // any key will do: tests stand in for the phone's maker
    bellKey: async () => "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
    async bell(bell) {
      online();
      localStorage.setItem("dumpster:local-bell", JSON.stringify(bell));
    },
  };
}
