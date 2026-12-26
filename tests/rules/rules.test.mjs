// Runs firestore.rules and storage.rules inside the Firebase emulators:
//   npm run test:rules        (needs Java 21 or newer and Node 24.12 or newer)
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, describe, it } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  collection,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { deleteObject, getBytes, listAll, ref, uploadBytes } from "firebase/storage";

let env;
let mia;
let sam;
let nobody;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-dumpster",
    firestore: { rules: await readFile("firestore.rules", "utf8") },
    storage: { rules: await readFile("storage.rules", "utf8") },
  });
  mia = env.authenticatedContext("mia");
  sam = env.authenticatedContext("sam");
  nobody = env.unauthenticatedContext();
});
after(() => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
});

const now = () => serverTimestamp();
const photo = (more = {}) => ({ path: "users/mia/dumps/d1/0-a.jpg", type: "image/jpeg", size: 1000, ...more });
const dump = (more = {}) => ({
  body: "first one",
  date: "2026-12-24",
  fav: false,
  folderId: null,
  photos: [],
  createdAt: now(),
  updatedAt: now(),
  ...more,
});
const profile = (more = {}) => ({
  displayName: "mia",
  avatarPath: null,
  theme: "in the light",
  createdAt: now(),
  updatedAt: now(),
  ...more,
});
const at = (who, ...path) => doc(who.firestore(), "users", "mia", ...path);

describe("dumps", () => {
  it("belong to their owner alone", async () => {
    await assertSucceeds(setDoc(at(mia, "dumps", "d1"), dump()));
    await assertSucceeds(getDoc(at(mia, "dumps", "d1")));
    await assertSucceeds(getDocs(collection(mia.firestore(), "users/mia/dumps")));
    for (const other of [sam, nobody]) {
      await assertFails(getDoc(at(other, "dumps", "d1")));
      await assertFails(getDocs(collection(other.firestore(), "users/mia/dumps")));
      await assertFails(setDoc(at(other, "dumps", "d2"), dump()));
      await assertFails(updateDoc(at(other, "dumps", "d1"), { fav: true, updatedAt: now() }));
      await assertFails(deleteDoc(at(other, "dumps", "d1")));
    }
    await assertSucceeds(deleteDoc(at(mia, "dumps", "d1")));
  });

  it("must have the right shape", async () => {
    const wrong = [
      { body: "" },
      { body: 5 },
      { body: "x".repeat(100_001) },
      { date: "24.12.2026" },
      { date: "2026-13-01" },
      { fav: "yes" },
      { folderId: 3 },
      { photos: "none" },
      { extra: true },
      { createdAt: Timestamp.fromMillis(0) },
      { updatedAt: Timestamp.fromMillis(0) },
    ];
    for (const more of wrong) await assertFails(setDoc(at(mia, "dumps", "d1"), dump(more)));
    const missing = dump();
    delete missing.fav;
    await assertFails(setDoc(at(mia, "dumps", "d1"), missing));
    await assertSucceeds(
      setDoc(at(mia, "dumps", "d1"), dump({ body: "x".repeat(100_000), folderId: "walks", fav: true })),
    );
  });

  it("hold up to five photos of their own", async () => {
    const five = Array.from({ length: 5 }, (_, k) =>
      photo({ path: `users/mia/dumps/d1/${k}-a.webp`, type: "image/webp" }),
    );
    await assertSucceeds(setDoc(at(mia, "dumps", "d1"), dump({ photos: five })));
    const wrong = [
      [...five, photo()],
      [photo({ type: "image/gif" })],
      [photo({ size: 8 * 1024 * 1024 + 1 })],
      [photo({ size: 0 })],
      [photo({ path: "users/sam/dumps/d1/0-a.jpg" })],
      [photo({ path: "users/mia/dumps/other/0-a.jpg" })],
      [photo({ path: "users/mia/dumps/d1/../../secret" })],
      [photo({ url: "https://example.com" })],
      [...five.slice(0, 4), photo({ type: "text/html" })],
    ];
    for (const photos of wrong) await assertFails(setDoc(at(mia, "dumps", "d1"), dump({ photos })));
  });

  it("can be edited, but keep the day they were made", async () => {
    await assertSucceeds(setDoc(at(mia, "dumps", "d1"), dump()));
    await assertSucceeds(updateDoc(at(mia, "dumps", "d1"), { body: "better", date: "2026-12-20", updatedAt: now() }));
    await assertFails(updateDoc(at(mia, "dumps", "d1"), { body: "better" }));
    await assertFails(updateDoc(at(mia, "dumps", "d1"), { createdAt: now(), updatedAt: now() }));
  });
});

describe("folders", () => {
  it("belong to their owner and have a short name", async () => {
    const folder = { name: "walks", createdAt: now() };
    await assertSucceeds(setDoc(at(mia, "folders", "f1"), folder));
    await assertFails(getDoc(at(sam, "folders", "f1")));
    await assertFails(setDoc(at(sam, "folders", "f2"), folder));
    await assertFails(setDoc(at(mia, "folders", "f2"), { ...folder, name: "" }));
    await assertFails(setDoc(at(mia, "folders", "f2"), { ...folder, name: "x".repeat(33) }));
    await assertFails(setDoc(at(mia, "folders", "f2"), { ...folder, shared: true }));
    await assertSucceeds(deleteDoc(at(mia, "folders", "f1")));
  });
});

describe("profiles", () => {
  it("belong to their owner and hold one known theme", async () => {
    await assertSucceeds(setDoc(at(mia), profile()));
    await assertSucceeds(updateDoc(at(mia), { theme: "daylight prints", updatedAt: now() }));
    await assertSucceeds(updateDoc(at(mia), { avatarPath: "users/mia/avatar/a.png", updatedAt: now() }));
    await assertFails(updateDoc(at(mia), { theme: "neon", updatedAt: now() }));
    await assertFails(updateDoc(at(mia), { mode: "light", updatedAt: now() }));
    await assertFails(updateDoc(at(mia), { avatarPath: "users/sam/avatar/a.png", updatedAt: now() }));
    await assertFails(updateDoc(at(mia), { displayName: "", updatedAt: now() }));
    await assertFails(getDoc(at(sam)));
    await assertFails(setDoc(at(sam), profile()));
    await assertFails(getDocs(collection(mia.firestore(), "users")));
  });
});

it("everything else is closed", async () => {
  await assertFails(setDoc(doc(mia.firestore(), "notes", "n1"), { hello: true }));
  await assertFails(getDoc(doc(mia.firestore(), "notes", "n1")));
});

describe("files", () => {
  const file = (who, path) => ref(who.storage(), path);
  const jpeg = { contentType: "image/jpeg" };

  it("belong to their owner alone", async () => {
    const path = "users/mia/dumps/d1/0-a.jpg";
    await assertSucceeds(uploadBytes(file(mia, path), new Uint8Array(100), jpeg));
    await assertSucceeds(getBytes(file(mia, path)));
    for (const other of [sam, nobody]) {
      await assertFails(getBytes(file(other, path)));
      await assertFails(uploadBytes(file(other, "users/mia/dumps/d1/1-b.jpg"), new Uint8Array(100), jpeg));
      await assertFails(deleteObject(file(other, path)));
    }
    await assertFails(uploadBytes(file(mia, path), new Uint8Array(50), jpeg));
    await assertFails(listAll(file(mia, "users/mia/dumps/d1")));
    await assertSucceeds(deleteObject(file(mia, path)));
  });

  it("must be images of a reasonable size, in the right place", async () => {
    const mb = 1024 * 1024;
    await assertFails(
      uploadBytes(file(mia, "users/mia/dumps/d1/a.html"), new Uint8Array(10), { contentType: "text/html" }),
    );
    await assertFails(uploadBytes(file(mia, "users/mia/dumps/d1/a.jpg"), new Uint8Array(8 * mb + 1), jpeg));
    await assertSucceeds(uploadBytes(file(mia, "users/mia/dumps/d1/a.jpg"), new Uint8Array(8 * mb), jpeg));
    await assertFails(uploadBytes(file(mia, "users/mia/avatar/a.jpg"), new Uint8Array(5 * mb + 1), jpeg));
    await assertSucceeds(uploadBytes(file(mia, "users/mia/avatar/a.jpg"), new Uint8Array(5 * mb), jpeg));
    await assertFails(uploadBytes(file(mia, "public/a.jpg"), new Uint8Array(10), jpeg));
  });
});
