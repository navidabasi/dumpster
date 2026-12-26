import { FirebaseError, initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
  type UserCredential,
} from "firebase/auth";
import {
  arrayUnion,
  clearIndexedDbPersistence,
  collection,
  doc,
  type DocumentReference,
  type Firestore,
  getDoc,
  initializeFirestore,
  memoryLocalCache,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  serverTimestamp,
  setDoc,
  terminate,
  Timestamp,
  updateDoc,
  waitForPendingWrites,
  writeBatch,
} from "firebase/firestore";
import { newId } from "@/lib/id";
import { nameFrom } from "@/lib/text";
import { isTheme } from "@/lib/themes";
import type { Backend, Entered } from "./backend";
import { firebaseOptions } from "./config";
import { Trouble, type TroubleCode } from "./errors";
import { askFiles } from "./files";
import { type Account, type Dump, extensionFor, type Folder, MAX_NAME, type Photo, type PhotoFile } from "./types";

const CODES: Record<string, TroubleCode> = {
  "auth/invalid-credential": "wrong-password",
  "auth/invalid-login-credentials": "wrong-password",
  "auth/wrong-password": "wrong-password",
  "auth/user-not-found": "wrong-password",
  "auth/email-already-in-use": "email-in-use",
  "auth/invalid-email": "bad-email",
  "auth/missing-email": "bad-email",
  "auth/weak-password": "weak-password",
  "auth/missing-password": "weak-password",
  "auth/password-does-not-meet-requirements": "weak-password",
  "auth/popup-closed-by-user": "popup-closed",
  "auth/cancelled-popup-request": "popup-closed",
  "auth/user-cancelled": "popup-closed",
  "auth/popup-blocked": "popup-blocked",
  "auth/account-exists-with-different-credential": "other-sign-in",
  "auth/user-disabled": "disabled",
  "auth/too-many-requests": "too-many",
  "auth/network-request-failed": "offline",
  "auth/operation-not-allowed": "not-set-up",
  "auth/admin-restricted-operation": "not-set-up",
  "auth/unauthorized-domain": "not-set-up",
  "auth/configuration-not-found": "not-set-up",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "not-set-up",
  "permission-denied": "refused",
  unavailable: "offline",
  "resource-exhausted": "storage-full",
};

function trouble(error: unknown): Trouble {
  if (error instanceof Trouble) return error;
  const code = error instanceof FirebaseError ? CODES[error.code] : undefined;
  // the page only says something short; whoever sets this up needs the real reason
  if (!code || code === "not-set-up" || code === "refused") console.warn("dumpster:", error);
  return new Trouble(code ?? (navigator.onLine ? "unknown" : "offline"), error);
}

/** Runs a Firebase call and turns whatever it throws into a Trouble. */
async function attempt<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw trouble(error);
  }
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Set when this device still holds data of someone who signed out, because another tab had it open. */
const FORGET = "dumpster:forget";
/** Files that may have lost their dump; see `sweep`. */
const sweepKey = (uid: string): string => `dumpster:sweep:${uid}`;
const WRITES_PER_BATCH = 450;

const accountOf = (user: User): Account => {
  const email = user.email ?? "";
  return { uid: user.uid, email, name: nameFrom(user.displayName, email).slice(0, MAX_NAME) };
};

const millis = (value: unknown): number => (value instanceof Timestamp ? value.toMillis() : Date.now());

/** Private browsing in some browsers has no IndexedDB; Firestore then only keeps things in memory. */
async function canKeepOffline(): Promise<boolean> {
  try {
    const name = "dumpster-probe";
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    indexedDB.deleteDatabase(name);
    return true;
  } catch {
    return false;
  }
}

export async function firebaseBackend(): Promise<Backend> {
  if (!firebaseOptions) throw new Trouble("not-set-up");
  const app = initializeApp(firebaseOptions);
  // getAuth also gets the Google window ready on phones, so it can open straight from the tap.
  const auth = getAuth(app);

  const lasting = await canKeepOffline();
  let current: Firestore | null = null;
  let signedIn: string | null = null;
  let stopWatching: () => void = () => {};
  const waiting = { dumps: false, folders: false, profile: false };
  // shortcut: every photo shown stays in memory until sign out. Drop the oldest ones once people scroll
  // through hundreds in one sitting.
  const urls = new Map<string, Promise<string>>();
  /** Files on their way in, until the dump or profile they belong to shows up. */
  const busy = new Set<string>();
  /** Files that belong to a dump or the profile, as last heard. */
  let photosInUse = new Set<string>();
  let avatarInUse: string | null = null;
  /** Clearing up after the last account; the next one waits for it. */
  let forgetting: Promise<void> = Promise.resolve();

  const store = (): Firestore =>
    (current ??= initializeFirestore(app, {
      localCache: lasting ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache(),
    }));

  if (localStorage.getItem(FORGET)) await clearLeftovers(store());

  async function clearLeftovers(stopped: Firestore): Promise<void> {
    if (!lasting) return;
    // This fails while another tab has the same data open. That tab signs out too, so try again.
    for (let round = 0; round < 4; round++) {
      try {
        await clearIndexedDbPersistence(stopped);
        Object.keys(localStorage)
          .filter((key) => key.startsWith("firestore_"))
          .forEach((key) => localStorage.removeItem(key));
        localStorage.removeItem(FORGET);
        return;
      } catch {
        await pause(400);
      }
    }
    localStorage.setItem(FORGET, "1");
  }

  /** Drops everything this device kept of the account. */
  async function forget(uid: string): Promise<void> {
    stopWatching();
    for (const url of urls.values()) url.then((address) => URL.revokeObjectURL(address)).catch(() => {});
    urls.clear();
    busy.clear();
    photosInUse = new Set();
    avatarInUse = null;
    waiting.dumps = waiting.folders = waiting.profile = false;
    localStorage.removeItem(sweepKey(uid));
    const old = current;
    current = null;
    if (!old) return;
    await terminate(old);
    await clearLeftovers(old);
  }

  const userDoc = (uid: string) => doc(store(), "users", uid);
  const dumpDoc = (uid: string, id: string) => doc(store(), "users", uid, "dumps", id);
  const folderDoc = (uid: string, id: string) => doc(store(), "users", uid, "folders", id);

  // ---- files that lost their dump
  // Every path goes on this list before it is uploaded or orphaned. Once the account's own list of
  // dumps has arrived, whatever is still on it and belongs to no dump is deleted. That way a closed
  // tab or a dropped connection never leaves photos behind for good.
  const sweepList = (uid: string): string[] => JSON.parse(localStorage.getItem(sweepKey(uid)) ?? "[]") as string[];
  function setSweepList(uid: string, paths: string[]): void {
    if (paths.length) localStorage.setItem(sweepKey(uid), JSON.stringify(paths));
    else localStorage.removeItem(sweepKey(uid));
  }
  const toSweep = (uid: string, paths: string[]): void =>
    setSweepList(uid, [...new Set([...sweepList(uid), ...paths])]);
  const swept = (uid: string, paths: string[]): void =>
    setSweepList(
      uid,
      sweepList(uid).filter((path) => !paths.includes(path)),
    );

  async function file(method: "GET" | "PUT" | "DELETE", path: string, blob?: Blob): Promise<Response> {
    if (!auth.currentUser) throw new Trouble("refused");
    return askFiles(method, path, await attempt(auth.currentUser.getIdToken()), blob);
  }

  const removeFile = (path: string): Promise<boolean> =>
    file("DELETE", path).then(
      () => true,
      () => false,
    );

  /** Deletes these files; the ones that would not go stay on the list for next time. */
  async function removeFiles(uid: string, paths: string[]): Promise<void> {
    const gone = await Promise.all(paths.map(removeFile));
    swept(
      uid,
      paths.filter((_, k) => gone[k]),
    );
  }

  /** Sends photos ahead of the dump they belong to. If one fails, none stay behind. */
  async function upload(uid: string, id: string, photos: PhotoFile[]) {
    const saved = photos.map(({ type, size }, k): Photo => ({
      path: `users/${uid}/dumps/${id}/${k}-${newId()}.${extensionFor(type)}`,
      type,
      size,
    }));
    const paths = saved.map((photo) => photo.path);
    if (paths.length && !navigator.onLine) throw new Trouble("offline");
    toSweep(uid, paths);
    paths.forEach((path) => busy.add(path));
    const undo = async () => {
      paths.forEach((path) => busy.delete(path));
      await removeFiles(uid, paths);
    };
    const uploads = await Promise.allSettled(photos.map((photo, k) => file("PUT", paths[k], photo.blob)));
    const failure = uploads.find((result) => result.status === "rejected");
    if (failure) {
      await undo();
      throw failure.reason;
    }
    return { saved, undo };
  }

  const inUse = (path: string): boolean => photosInUse.has(path) || path === avatarInUse;

  async function sweep(uid: string): Promise<void> {
    for (const path of sweepList(uid)) {
      if (busy.has(path)) continue;
      if (inUse(path)) swept(uid, [path]);
      else if (navigator.onLine) await removeFiles(uid, [path]);
    }
  }

  /** Commits in chunks, because one batch holds at most 500 writes. */
  async function inBatches<T>(
    items: T[],
    write: (batch: ReturnType<typeof writeBatch>, item: T) => void,
  ): Promise<void> {
    const commits: Promise<void>[] = [];
    for (let at = 0; at < items.length; at += WRITES_PER_BATCH) {
      const batch = writeBatch(store());
      for (const item of items.slice(at, at + WRITES_PER_BATCH)) write(batch, item);
      commits.push(batch.commit());
    }
    await attempt(Promise.all(commits));
  }

  /**
   * Resolves once a write is in this browser's own database, from where Firestore sends it even
   * after a reload. While online we give the account a moment to answer first, so a refusal is
   * noticed before anyone is told the dump is safe.
   */
  async function kept(target: DocumentReference, over: Promise<unknown>): Promise<void> {
    if (!lasting) {
      await pause(20_000);
      throw new Trouble("offline");
    }
    await new Promise<void>((resolve) => {
      const stop = onSnapshot(target, (snap) => {
        if (snap.exists()) resolve();
      });
      void over.catch(() => {}).then(stop);
    });
    if (navigator.onLine) await pause(2500);
  }

  function entered(credential: UserCredential, isNew = getAdditionalUserInfo(credential)?.isNewUser ?? false): Entered {
    return { account: accountOf(credential.user), isNew };
  }

  return {
    start(onAccount) {
      onAuthStateChanged(auth, (user) => {
        const before = signedIn;
        signedIn = user?.uid ?? null;
        // Signed out here or in another tab, or switched account: leave nothing behind.
        if (before && before !== signedIn) forgetting = forget(before).catch(() => localStorage.setItem(FORGET, "1"));
        if (!user) onAccount(null);
        else void forgetting.then(() => signedIn === user.uid && onAccount(accountOf(user)));
      });
    },

    signUp: async (email, password) =>
      entered(await attempt(createUserWithEmailAndPassword(auth, email.trim(), password)), true),
    signIn: async (email, password) =>
      entered(await attempt(signInWithEmailAndPassword(auth, email.trim(), password)), false),
    async google() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return entered(await attempt(signInWithPopup(auth, provider)));
    },
    async resetPassword(email) {
      try {
        await attempt(sendPasswordResetEmail(auth, email.trim()));
      } catch (error) {
        // never tell a stranger whether an email has an account
        if (error instanceof Trouble && error.code === "wrong-password") return;
        throw error;
      }
    },
    async signOut() {
      if (current && navigator.onLine) await Promise.race([waitForPendingWrites(current), pause(4000)]);
      await attempt(signOut(auth));
    },

    watch(account, theme, watcher) {
      const { uid } = account;
      const db = store();
      const failed = (error: unknown) => watcher.trouble(trouble(error));
      const live = { includeMetadataChanges: true } as const;
      let created = false;

      const stops = [
        onSnapshot(
          userDoc(uid),
          live,
          (snap) => {
            waiting.profile = snap.metadata.hasPendingWrites;
            const data = snap.data();
            if (data) {
              avatarInUse = typeof data.avatarPath === "string" ? data.avatarPath : null;
              if (avatarInUse) busy.delete(avatarInUse);
              watcher.profile({
                displayName: String(data.displayName ?? account.name),
                avatarPath: avatarInUse,
                theme: isTheme(data.theme) ? data.theme : null,
              });
            } else if (!snap.metadata.fromCache && !created) {
              created = true;
              setDoc(userDoc(uid), {
                displayName: account.name,
                avatarPath: null,
                theme,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(failed);
            }
          },
          failed,
        ),
        onSnapshot(
          collection(db, "users", uid, "folders"),
          live,
          (snap) => {
            waiting.folders = snap.metadata.hasPendingWrites;
            const folders = snap.docs.map((entry): Folder => {
              const data = entry.data({ serverTimestamps: "estimate" });
              return { id: entry.id, name: String(data.name), createdAt: millis(data.createdAt) };
            });
            watcher.folders(folders);
          },
          failed,
        ),
        onSnapshot(
          collection(db, "users", uid, "dumps"),
          live,
          (snap) => {
            waiting.dumps = snap.metadata.hasPendingWrites;
            const dumps = snap.docs.map((entry): Dump => {
              const data = entry.data({ serverTimestamps: "estimate" });
              return {
                id: entry.id,
                body: String(data.body),
                date: String(data.date),
                createdAt: millis(data.createdAt),
                fav: data.fav === true,
                folderId: typeof data.folderId === "string" ? data.folderId : null,
                photos: (data.photos ?? []) as Photo[],
              };
            });
            photosInUse = new Set(dumps.flatMap((dump) => dump.photos.map((photo) => photo.path)));
            for (const path of busy) if (photosInUse.has(path)) busy.delete(path);
            watcher.dumps(dumps);
            if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) void sweep(uid);
          },
          failed,
        ),
      ];
      stopWatching = () => stops.forEach((stop) => stop());
      return stopWatching;
    },
    unsent: () => waiting.dumps || waiting.folders || waiting.profile,

    newId,
    async addDump(uid, dump, again, onLost) {
      const target = dumpDoc(uid, dump.id);
      if (again) {
        // The first try may have arrived with only its answer getting lost. Then there is nothing to do.
        const earlier = await Promise.race([getDoc(target).catch(() => null), pause(8000)]);
        if (earlier?.exists()) return;
      }

      const { saved, undo } = await upload(uid, dump.id, dump.photos);
      let safe = false;
      const answer = attempt(
        setDoc(target, {
          body: dump.body,
          date: dump.date,
          fav: dump.fav,
          folderId: dump.folderId,
          photos: saved,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      answer.catch((error: unknown) => {
        void undo();
        if (safe) onLost(error);
      });
      await Promise.race([answer, kept(target, answer)]);
      safe = true;
    },
    editDump: (uid, id, patch) => attempt(updateDoc(dumpDoc(uid, id), { ...patch, updatedAt: serverTimestamp() })),
    async deleteDumps(uid, dumps) {
      const paths = dumps.flatMap((dump) => dump.photos.map((photo) => photo.path));
      toSweep(uid, paths);
      await inBatches(dumps, (batch, dump) => batch.delete(dumpDoc(uid, dump.id)));
      await removeFiles(uid, paths);
    },
    async addPhotos(uid, id, photos) {
      const { saved, undo } = await upload(uid, id, photos);
      // they are already here, so showing them needs no download
      saved.forEach(({ path }, k) => urls.set(path, Promise.resolve(URL.createObjectURL(photos[k].blob))));
      const answer = attempt(
        updateDoc(dumpDoc(uid, id), { photos: arrayUnion(...saved), updatedAt: serverTimestamp() }),
      );
      answer.catch(() => void undo());
      // the connection may drop in between; the change is kept here and sent later
      await Promise.race([answer, pause(8000)]);
    },
    async deletePhoto(uid, dump, photo) {
      toSweep(uid, [photo.path]);
      const photos = dump.photos.filter((other) => other.path !== photo.path);
      await attempt(updateDoc(dumpDoc(uid, dump.id), { photos, updatedAt: serverTimestamp() }));
      await removeFiles(uid, [photo.path]);
    },

    addFolder: (uid, folder) =>
      attempt(setDoc(folderDoc(uid, folder.id), { name: folder.name, createdAt: serverTimestamp() })),
    async deleteFolder(uid, id, dumpIds) {
      await inBatches(dumpIds, (batch, dumpId) =>
        batch.update(dumpDoc(uid, dumpId), { folderId: null, updatedAt: serverTimestamp() }),
      );
      await inBatches([id], (batch, folderId) => batch.delete(folderDoc(uid, folderId)));
    },

    saveTheme: (uid, theme) => attempt(updateDoc(userDoc(uid), { theme, updatedAt: serverTimestamp() })),
    async saveProfile(uid, displayName, avatar, before) {
      let avatarPath = avatar.kind === "remove" ? null : before.avatarPath;
      if (avatar.kind === "set") {
        if (!navigator.onLine) throw new Trouble("offline");
        avatarPath = `users/${uid}/avatar/${newId()}.${extensionFor(avatar.file.type)}`;
        toSweep(uid, [avatarPath]);
        busy.add(avatarPath);
        await file("PUT", avatarPath, avatar.file);
      }
      const old = before.avatarPath !== avatarPath ? before.avatarPath : null;
      if (old) toSweep(uid, [old]);
      const answer = attempt(
        setDoc(userDoc(uid), { displayName, avatarPath, updatedAt: serverTimestamp() }, { merge: true }),
      );
      void answer.then(() => (old ? removeFiles(uid, [old]) : undefined)).catch(() => {});
      // offline, the change is kept here and sent later; nobody has to wait for that
      await Promise.race([answer, pause(navigator.onLine ? 8000 : 0)]);
    },

    fileUrl(path) {
      let url = urls.get(path);
      if (!url) {
        url = file("GET", path).then(async (answer) => URL.createObjectURL(await answer.blob()));
        url.catch(() => urls.delete(path));
        urls.set(path, url);
      }
      return url;
    },
  };
}
