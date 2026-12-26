import type { ThemeName } from "@/lib/themes";
import { newId } from "@/lib/id";
import { nameFrom } from "@/lib/text";
import type { Backend, Entered, Watcher } from "./backend";
import { Trouble } from "./errors";
import { done, finished, openDb } from "./idb";
import { extensionFor, type Account, type Dump, type Folder, type Photo, type PhotoFile, type Profile } from "./types";

// Local mode: everything stays in this browser, and signing in is only pretend.
// It is for working on the app and testing it without a Firebase project.

type User = Account & { password: string | null };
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

const storageTrouble = (error: unknown): Trouble =>
  new Trouble(error instanceof DOMException && error.name === "QuotaExceededError" ? "storage-full" : "refused", error);

export async function localBackend(): Promise<Backend> {
  console.info("dumpster: local mode. dumps stay in this browser, and signing in is only pretend.");
  const db = await openDb("dumpster-local", 1, (fresh) => {
    fresh.createObjectStore("users", { keyPath: "uid" });
    fresh.createObjectStore("dumps", { keyPath: "id" }).createIndex("uid", "uid");
    fresh.createObjectStore("folders", { keyPath: "id" }).createIndex("uid", "uid");
    fresh.createObjectStore("profiles", { keyPath: "uid" });
    fresh.createObjectStore("files");
  });

  let tell: (account: Account | null) => void = () => {};
  let watching: { uid: string; watcher: Watcher } | null = null;
  const urls = new Map<string, string>();

  const read = (store: Store) => db.transaction(store).objectStore(store);
  const owned = <T>(store: Store, uid: string): Promise<Owned<T>[]> => done(read(store).index("uid").getAll(uid));

  async function write(stores: Store[], change: (at: (store: Store) => IDBObjectStore) => void): Promise<void> {
    try {
      const tx = db.transaction(stores, "readwrite");
      const ending = finished(tx);
      change((store) => tx.objectStore(store));
      await ending;
    } catch (error) {
      throw storageTrouble(error);
    }
    await refresh();
  }

  async function refresh(): Promise<void> {
    if (!watching) return;
    const { uid, watcher } = watching;
    const [dumps, folders, profile] = await Promise.all([
      owned<Dump>("dumps", uid),
      owned<Folder>("folders", uid),
      done<Owned<Profile> | undefined>(read("profiles").get(uid)),
    ]);
    if (watching?.uid !== uid) return;
    watcher.folders(folders);
    if (profile) watcher.profile(profile);
    watcher.dumps(dumps);
  }

  async function change<T>(store: Store, key: string, edit: (value: T) => T): Promise<void> {
    const value = await done<T | undefined>(read(store).get(key));
    if (value) await write([store], (at) => at(store).put(edit(value)));
  }

  function forgetFile(files: IDBObjectStore, path: string): void {
    files.delete(path);
    const url = urls.get(path);
    if (url) URL.revokeObjectURL(url);
    urls.delete(path);
  }

  function enter({ uid, email, name }: User, isNew: boolean): Entered {
    const account = { uid, email, name };
    localStorage.setItem(SESSION, uid);
    tell(account);
    return { account, isNew };
  }

  const savedAs = (uid: string, id: string, photos: PhotoFile[]): Photo[] =>
    photos.map((photo, k) => ({
      path: `users/${uid}/dumps/${id}/${k}-${photo.id}.${extensionFor(photo.type)}`,
      type: photo.type,
      size: photo.size,
    }));

  const uidFor = (email: string): string => `local-${email.trim().toLowerCase()}`;
  const findUser = (uid: string): Promise<User | undefined> => done(read("users").get(uid));

  async function join(user: User): Promise<Entered> {
    await write(["users"], (at) => at("users").put(user));
    return enter(user, true);
  }

  return {
    start(onAccount) {
      tell = onAccount;
      const uid = localStorage.getItem(SESSION);
      void (uid ? findUser(uid) : Promise.resolve(undefined)).then((user) =>
        onAccount(user ? { uid: user.uid, email: user.email, name: user.name } : null),
      );
    },

    async signUp(email, password) {
      const uid = uidFor(email);
      if (await findUser(uid)) throw new Trouble("email-in-use");
      return join({ uid, email: email.trim(), name: nameFrom(null, email), password: await scramble(uid, password) });
    },
    async signIn(email, password) {
      const user = await findUser(uidFor(email));
      if (!user || user.password !== (await scramble(user.uid, password))) throw new Trouble("wrong-password");
      return enter(user, false);
    },
    async google() {
      const uid = uidFor(GOOGLE_EMAIL);
      const user = await findUser(uid);
      return user ? enter(user, false) : join({ uid, email: GOOGLE_EMAIL, name: "you", password: null });
    },
    async resetPassword() {},
    async signOut() {
      localStorage.removeItem(SESSION);
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
      tell(null);
    },

    watch(account, theme, watcher) {
      const { uid } = account;
      watching = { uid, watcher };
      void done<Profile | undefined>(read("profiles").get(uid))
        .then((profile) =>
          profile
            ? refresh()
            : write(["profiles"], (at) =>
                at("profiles").put({ uid, displayName: account.name, avatarPath: null, theme }),
              ),
        )
        .catch(watcher.trouble);
      return () => {
        if (watching?.watcher === watcher) watching = null;
      };
    },
    unsent: () => false,

    newId,
    async addDump(uid, { photos, ...dump }) {
      const saved = savedAs(uid, dump.id, photos);
      const earlier = await done<Dump | undefined>(read("dumps").get(dump.id));
      await write(["dumps", "files"], (at) => {
        photos.forEach((photo, k) => at("files").put(photo.blob, saved[k].path));
        at("dumps").put({ ...dump, uid, createdAt: earlier?.createdAt ?? Date.now(), photos: saved });
      });
    },
    editDump: (_uid, id, patch) => change<Dump>("dumps", id, (dump) => ({ ...dump, ...patch })),
    deleteDumps: (_uid, dumps) =>
      write(["dumps", "files"], (at) => {
        for (const dump of dumps) {
          at("dumps").delete(dump.id);
          for (const photo of dump.photos) forgetFile(at("files"), photo.path);
        }
      }),
    async addPhotos(uid, id, photos) {
      const saved = savedAs(uid, id, photos);
      await write(["files"], (at) => photos.forEach((photo, k) => at("files").put(photo.blob, saved[k].path)));
      await change<Dump>("dumps", id, (dump) => ({ ...dump, photos: [...dump.photos, ...saved] }));
    },
    async deletePhoto(_uid, { id }, { path }) {
      await change<Dump>("dumps", id, (dump) => ({
        ...dump,
        photos: dump.photos.filter((photo) => photo.path !== path),
      }));
      await write(["files"], (at) => forgetFile(at("files"), path));
    },

    addFolder: (uid, folder) => write(["folders"], (at) => at("folders").put({ ...folder, uid })),
    async deleteFolder(uid, id) {
      const inside = (await owned<Dump>("dumps", uid)).filter((dump) => dump.folderId === id);
      await write(["folders", "dumps"], (at) => {
        at("folders").delete(id);
        for (const dump of inside) at("dumps").put({ ...dump, folderId: null });
      });
    },

    saveTheme: (uid: string, theme: ThemeName) =>
      change<Profile>("profiles", uid, (profile) => ({ ...profile, theme })),
    async saveProfile(uid, displayName, avatar, before) {
      const fresh = avatar.kind === "set" ? `users/${uid}/avatar/${newId()}.${extensionFor(avatar.file.type)}` : null;
      const avatarPath = avatar.kind === "keep" ? before.avatarPath : fresh;
      const profile = await done<Owned<Profile> | undefined>(read("profiles").get(uid));
      await write(["profiles", "files"], (at) => {
        if (avatar.kind === "set" && fresh) at("files").put(avatar.file, fresh);
        if (before.avatarPath && before.avatarPath !== avatarPath) forgetFile(at("files"), before.avatarPath);
        at("profiles").put({ theme: null, ...profile, uid, displayName, avatarPath });
      });
    },

    async fileUrl(path) {
      const known = urls.get(path);
      if (known) return known;
      const blob = await done<Blob | undefined>(read("files").get(path));
      if (!blob) throw new Trouble("unknown");
      const url = URL.createObjectURL(blob);
      urls.set(path, url);
      return url;
    },
  };
}
