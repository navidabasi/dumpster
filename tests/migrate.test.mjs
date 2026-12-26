// Runs the Supabase to Firebase copy against small stand-ins for both. No network, no real data.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, beforeEach, it } from "node:test";
import { firebaseTarget, migrate, supabaseSource } from "../scripts/migrate-from-supabase.mjs";

const KEY = "service-key";
const MIA = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";

const old = {
  users: [
    {
      id: MIA,
      email: "mia@example.com",
      email_confirmed_at: "2026-04-12T09:00:00Z",
      created_at: "2026-04-12T09:00:00Z",
      identities: [{ provider: "google", id: "g-1", identity_data: { sub: "google-sub-1" } }],
    },
    {
      id: SAM,
      email: "sam.green@example.com",
      created_at: "2026-05-01T09:00:00Z",
      identities: [{ provider: "email" }],
    },
  ],
  profiles: { [MIA]: [{ display_name: " mia ", avatar_path: `${MIA}/avatar-1.png` }] },
  folders: {
    [MIA]: [
      { id: "f0", name: "landfill", is_default: true, created_at: "2026-04-12T09:00:00Z" },
      { id: "f1", name: "Walks", is_default: false, created_at: "2026-04-13T09:00:00Z" },
      { id: "f2", name: "walks ", is_default: false, created_at: "2026-04-14T09:00:00Z" },
    ],
  },
  entries: {
    [MIA]: [
      {
        id: "e1",
        folder_id: "f0",
        body: "late one",
        created_at: "2026-04-12T22:30:00Z",
        updated_at: "2026-04-13T08:00:00Z",
        entry_photos: [
          { id: "p2", storage_path: `${MIA}/e1/two two.png`, mime_type: "image/png", size_bytes: 3, display_order: 1 },
          { id: "p1", storage_path: `${MIA}/e1/one.jpg`, mime_type: "image/jpeg", size_bytes: 3, display_order: 0 },
        ],
      },
      {
        id: "e2",
        folder_id: "f2",
        body: "canal",
        created_at: "2026-04-15T12:00:00Z",
        updated_at: "2026-04-15T12:00:00Z",
        entry_photos: [],
      },
    ],
    [SAM]: [
      {
        id: "e3",
        folder_id: "x",
        body: "hi",
        created_at: "2026-05-02T12:00:00Z",
        updated_at: "2026-05-02T12:00:00Z",
        entry_photos: [],
      },
    ],
  },
};

let server;
let url;
let brokenFile = null;
before(async () => {
  server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://x");
    const say = (status, body, type = "application/json") =>
      response.writeHead(status, { "content-type": type }).end(body);
    if (request.headers.apikey !== KEY || request.headers.authorization !== `Bearer ${KEY}`) return say(401, "{}");
    if (request.method !== "GET") return say(405, "{}");
    if (pathname === "/auth/v1/admin/users") return say(200, JSON.stringify({ users: old.users }));
    const table = pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1];
    if (table) return say(200, JSON.stringify(old[table]?.[searchParams.get("user_id").slice(3)] ?? []));
    const file = decodeURIComponent(pathname.replace("/storage/v1/object/", ""));
    return file === brokenFile ? say(500, "{}") : say(200, file.slice(-3), "image/jpeg");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** Behaves like the parts of firebase-admin the script uses. */
function fakeFirebase() {
  const docs = new Map();
  const files = new Map();
  const users = new Map();
  const target = firebaseTarget({
    auth: {
      async getUserByEmail(email) {
        const found = users.get(email);
        if (!found) throw Object.assign(new Error("no user"), { code: "auth/user-not-found" });
        return found;
      },
      async importUsers(list) {
        list.forEach((user) => users.set(user.email, user));
        return { errors: [] };
      },
    },
    db: {
      doc: (path) => ({
        get: async () => ({ exists: docs.has(path) }),
        set: async (data) => void docs.set(path, data),
      }),
    },
    bucket: {
      file: (path) => ({
        exists: async () => [files.has(path)],
        save: async (bytes, options) => void files.set(path, { bytes, ...options }),
      }),
    },
    timestamp: { fromDate: (date) => date.toISOString() },
  });
  return { docs, files, users, target };
}

let to;
const lines = [];
const run = (options) =>
  migrate(supabaseSource({ url, key: KEY }), to.target, {
    timezone: "Europe/Berlin",
    log: (line) => lines.push(line),
    ...options,
  });
beforeEach(() => {
  to = fakeFirebase();
  brokenFile = null;
  lines.length = 0;
});

it("only looks unless told to write", async () => {
  const sum = await run();
  assert.deepEqual([to.docs.size, to.files.size, to.users.size], [0, 0, 0]);
  assert.deepEqual([sum.people, sum.folders, sum.dumps, sum.photos, sum.faces], [2, 1, 3, 2, 1]);
  assert.match(lines.join("\n"), /nothing was written/);
});

it("copies people, folders, dumps, photos and faces", async () => {
  const sum = await run({ write: true });
  assert.deepEqual(sum.problems, []);
  assert.deepEqual([sum.people, sum.folders, sum.dumps, sum.photos, sum.faces], [2, 1, 3, 2, 1]);

  assert.equal(to.users.get("mia@example.com").providerData[0].uid, "google-sub-1");
  assert.equal(to.users.get("sam.green@example.com").providerData, undefined);
  assert.deepEqual(to.docs.get(`users/${MIA}`), {
    displayName: "mia",
    avatarPath: `users/${MIA}/avatar/old.png`,
    theme: "in the light",
    createdAt: "2026-04-12T09:00:00.000Z",
    updatedAt: "2026-04-12T09:00:00.000Z",
  });
  assert.equal(to.docs.get(`users/${SAM}`).displayName, "sam.green");

  const dump = to.docs.get(`users/${MIA}/dumps/e1`);
  assert.deepEqual(Object.keys(dump).sort(), ["body", "createdAt", "date", "fav", "folderId", "photos", "updatedAt"]);
  assert.equal(dump.date, "2026-04-13", "half past midnight in Berlin is the next day");
  assert.equal(dump.folderId, null, "the old default folder is gone");
  assert.deepEqual(dump.photos, [
    { path: `users/${MIA}/dumps/e1/0-p1.jpg`, type: "image/jpeg", size: 3 },
    { path: `users/${MIA}/dumps/e1/1-p2.png`, type: "image/png", size: 3 },
  ]);
  assert.equal(to.docs.get(`users/${MIA}/dumps/e2`).folderId, "f1", "two folders with one name become one");
  assert.ok(!to.docs.has(`users/${MIA}/folders/f0`));
  const file = to.files.get(`users/${MIA}/dumps/e1/1-p2.png`);
  assert.equal(file.bytes.toString(), "png");
  assert.equal(file.metadata.contentType, "image/png");
  assert.ok(file.metadata.metadata.firebaseStorageDownloadTokens);
});

it("does nothing twice", async () => {
  await run({ write: true });
  const before = new Map(to.docs);
  const sum = await run({ write: true });
  assert.deepEqual([sum.people, sum.folders, sum.dumps, sum.photos, sum.faces], [0, 0, 0, 0, 0]);
  for (const [path, data] of before) assert.equal(to.docs.get(path), data);
});

it("carries on after a failure and finishes on the next run", async () => {
  brokenFile = `entry-photos/${MIA}/e1/two two.png`;
  const first = await run({ write: true });
  assert.equal(first.problems.length, 1);
  assert.ok(!to.docs.has(`users/${MIA}/dumps/e1`), "no half dump");
  assert.ok(to.docs.has(`users/${MIA}/dumps/e2`));
  brokenFile = null;
  const second = await run({ write: true });
  assert.deepEqual([second.problems.length, second.dumps, second.photos], [0, 1, 1]);
  assert.equal(to.docs.get(`users/${MIA}/dumps/e1`).photos.length, 2);
});

it("uses the account someone already made", async () => {
  to.users.set("mia@example.com", { uid: "new-uid", email: "mia@example.com" });
  await run({ write: true, only: "mia@example.com" });
  assert.ok(to.docs.has("users/new-uid/dumps/e1"));
  assert.ok(!to.users.has("sam.green@example.com"));
});
