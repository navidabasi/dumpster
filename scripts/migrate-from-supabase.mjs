// One-off: copies people, folders, dumps, photos and faces from the old Supabase project to Firebase.
//
//   npm install --no-save firebase-admin
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   GOOGLE_APPLICATION_CREDENTIALS=/somewhere/outside/the/repo/key.json \
//   FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app \
//   node scripts/migrate-from-supabase.mjs            only looks and counts
//   node scripts/migrate-from-supabase.mjs --write    copies
//
// Options: --timezone=Europe/Berlin   which day a dump belongs to (default: this computer's zone)
//          --only=mia@example.com     one person, to try it out
//
// Safe to run again: whatever already arrived is skipped, so an interrupted run just continues.
// Nothing in Supabase is changed. Old passwords can't be copied: people with a password use
// "forgot your password?" once, people who used Google simply sign in with Google again.
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BODY = 100_000;
const MAX_PHOTOS = 5;

/** Reads the old project with its service key, over plain http calls. */
export function supabaseSource({ url, key, fetch = globalThis.fetch }) {
  const base = url.replace(/\/$/, "");
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  async function call(path) {
    const answer = await fetch(base + path, { headers });
    if (!answer.ok) throw new Error(`Supabase answered ${answer.status} for ${path.split("?")[0]}`);
    return answer;
  }
  async function all(table, query) {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await (await call(`/rest/v1/${table}?${query}&limit=1000&offset=${offset}`)).json();
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  }
  return {
    async users() {
      const users = [];
      for (let page = 1; ; page++) {
        const { users: found } = await (await call(`/auth/v1/admin/users?page=${page}&per_page=1000`)).json();
        users.push(...found);
        if (found.length < 1000) return users;
      }
    },
    folders: (id) =>
      all("folders", `select=id,name,is_default,created_at&user_id=eq.${id}&order=created_at.asc,id.asc`),
    entries: (id) =>
      all(
        "entries",
        `select=id,folder_id,body,created_at,updated_at,entry_photos(id,storage_path,mime_type,size_bytes,display_order)&user_id=eq.${id}&order=created_at.asc,id.asc`,
      ),
    profile: async (id) =>
      (await all("profiles", `select=display_name,avatar_path&user_id=eq.${id}&order=user_id.asc`))[0] ?? null,
    async file(bucket, path) {
      const answer = await call(`/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`);
      return {
        bytes: Buffer.from(await answer.arrayBuffer()),
        type: answer.headers.get("content-type")?.split(";")[0] ?? "",
      };
    },
  };
}

/** Writes to the new project through firebase-admin. */
export function firebaseTarget({ auth, db, bucket, timestamp }) {
  return {
    async uidFor(user, name, write) {
      const found = await auth.getUserByEmail(user.email).catch((error) => {
        if (error.code === "auth/user-not-found") return null;
        throw error;
      });
      if (found) return { uid: found.uid, isNew: false };
      if (!write) return { uid: user.id, isNew: true };
      const google = user.identities?.find((identity) => identity.provider === "google");
      const googleId = google?.identity_data?.sub ?? google?.id;
      const { errors } = await auth.importUsers([
        {
          uid: user.id,
          email: user.email,
          emailVerified: Boolean(user.email_confirmed_at ?? user.confirmed_at),
          displayName: name,
          ...(googleId ? { providerData: [{ uid: googleId, providerId: "google.com", email: user.email }] } : {}),
        },
      ]);
      if (errors.length) throw errors[0].error;
      return { uid: user.id, isNew: true };
    },
    has: async (path) => (await db.doc(path).get()).exists,
    put: (path, data) => db.doc(path).set(data),
    time: (iso) => timestamp.fromDate(new Date(iso)),
    hasFile: async (path) => (await bucket.file(path).exists())[0],
    putFile: (path, bytes, type, name) =>
      bucket.file(path).save(bytes, {
        resumable: false,
        metadata: {
          contentType: type,
          cacheControl: "private, max-age=604800, immutable",
          contentDisposition: `attachment; filename="${name}"`,
          metadata: { firebaseStorageDownloadTokens: randomUUID() },
        },
      }),
  };
}

const nameOf = (user, profile) => {
  const given = profile?.display_name ?? user.user_metadata?.full_name ?? user.user_metadata?.name ?? "";
  return (given.trim() || user.email.split("@")[0]).slice(0, 60);
};

function dayIn(timezone) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (iso) => format.format(new Date(iso));
}

export async function migrate(source, target, { write = false, timezone, only, log = console.log } = {}) {
  const day = dayIn(timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const sum = { people: 0, folders: 0, dumps: 0, photos: 0, faces: 0, alreadyThere: 0, problems: [] };

  /** Copies one thing unless it is there; a failure is noted and the rest goes on. */
  async function copy(what, label, isThere, make) {
    try {
      if (await isThere()) {
        sum.alreadyThere++;
        return true;
      }
      if (write) await make();
      sum[what]++;
      return true;
    } catch (error) {
      sum.problems.push(`${label}: ${error.message}`);
      return false;
    }
  }

  const users = (await source.users()).filter((user) => user.email && (!only || user.email === only));
  for (const user of users) {
    try {
      const profile = await source.profile(user.id);
      const name = nameOf(user, profile);
      const { uid, isNew } = await target.uidFor(user, name, write);
      if (isNew) sum.people++;
      else sum.alreadyThere++;
      const home = `users/${uid}`;

      let avatarPath = null;
      if (profile?.avatar_path) {
        const extension = profile.avatar_path.split(".").pop()?.toLowerCase();
        const type =
          Object.keys(TYPES).find((key) => TYPES[key] === (extension === "jpeg" ? "jpg" : extension)) ?? "image/jpeg";
        const path = `${home}/avatar/old.${TYPES[type]}`;
        const ok = await copy(
          "faces",
          `${user.email}, profile photo`,
          () => target.hasFile(path),
          async () =>
            target.putFile(
              path,
              (await source.file("profile-photos", profile.avatar_path)).bytes,
              type,
              `me.${TYPES[type]}`,
            ),
        );
        if (ok) avatarPath = path;
      }
      if (!(await target.has(home)) && write) {
        const since = target.time(user.created_at);
        await target.put(home, {
          displayName: name,
          avatarPath,
          theme: "in the light",
          createdAt: since,
          updatedAt: since,
        });
      }

      // The old app put everything into a default folder. The new one has none, so those dumps are simply in no folder.
      const folderIds = new Map();
      const byName = new Map();
      for (const folder of await source.folders(user.id)) {
        if (folder.is_default) continue;
        const folderName = folder.name.trim().toLowerCase().slice(0, 32);
        const same = byName.get(folderName);
        folderIds.set(folder.id, same ?? folder.id);
        if (same) continue;
        byName.set(folderName, folder.id);
        const path = `${home}/folders/${folder.id}`;
        await copy(
          "folders",
          `${user.email}, folder ${folderName}`,
          () => target.has(path),
          () => target.put(path, { name: folderName, createdAt: target.time(folder.created_at) }),
        );
      }

      for (const entry of await source.entries(user.id)) {
        const label = `${user.email}, dump of ${day(entry.created_at)}`;
        const path = `${home}/dumps/${entry.id}`;
        await copy(
          "dumps",
          label,
          () => target.has(path),
          async () => {
            if (entry.body.length > MAX_BODY) throw new Error(`longer than ${MAX_BODY} characters`);
            const date = day(entry.created_at);
            const photos = [];
            const old = [...(entry.entry_photos ?? [])]
              .sort((a, b) => a.display_order - b.display_order)
              .slice(0, MAX_PHOTOS);
            // photos first, the dump last: if this stops halfway, the dump is not there yet and the next run does it again
            for (const [k, photo] of old.entries()) {
              const type = photo.mime_type in TYPES ? photo.mime_type : "image/jpeg";
              const to = `${path}/${k}-${photo.id}.${TYPES[type]}`;
              if (!(await target.hasFile(to))) {
                const { bytes } = await source.file("entry-photos", photo.storage_path);
                await target.putFile(to, bytes, type, `dump-${date}-${k + 1}.${TYPES[type]}`);
                sum.photos++;
              }
              photos.push({ path: to, type, size: Number(photo.size_bytes) });
            }
            await target.put(path, {
              body: entry.body.trim() || "just photos.",
              date,
              fav: false,
              folderId: folderIds.get(entry.folder_id) ?? null,
              photos,
              createdAt: target.time(entry.created_at),
              updatedAt: target.time(entry.updated_at ?? entry.created_at),
            });
          },
        );
        if (!write) sum.photos += Math.min(MAX_PHOTOS, entry.entry_photos?.length ?? 0);
      }
      log(`${write ? "done" : "looked at"}: ${user.email}`);
    } catch (error) {
      sum.problems.push(`${user.email}: ${error.message}`);
    }
  }

  log("");
  log(write ? "copied" : "would copy (nothing was written; add --write to do it)");
  for (const what of ["people", "folders", "dumps", "photos", "faces"]) log(`  ${what.padEnd(8)} ${sum[what]}`);
  log(`  already there: ${sum.alreadyThere}`);
  if (sum.problems.length) {
    log(`  problems: ${sum.problems.length}`);
    for (const problem of sum.problems) log(`    ${problem}`);
  }
  return sum;
}

async function main() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_STORAGE_BUCKET } =
    process.env;
  const missing = Object.entries({
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    GOOGLE_APPLICATION_CREDENTIALS,
    FIREBASE_STORAGE_BUCKET,
  })
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missing.length) throw new Error(`set ${missing.join(", ")} first (see the top of this file)`);
  const option = (name) => process.argv.find((word) => word.startsWith(`--${name}=`))?.split("=")[1];

  const [{ applicationDefault, initializeApp }, { getAuth }, { getFirestore, Timestamp }, { getStorage }] =
    await Promise.all([
      import("firebase-admin/app"),
      import("firebase-admin/auth"),
      import("firebase-admin/firestore"),
      import("firebase-admin/storage"),
    ]).catch(() => {
      throw new Error("run this first: npm install --no-save firebase-admin");
    });
  initializeApp({ credential: applicationDefault(), storageBucket: FIREBASE_STORAGE_BUCKET });

  const sum = await migrate(
    supabaseSource({ url: SUPABASE_URL, key: SUPABASE_SERVICE_ROLE_KEY }),
    firebaseTarget({ auth: getAuth(), db: getFirestore(), bucket: getStorage().bucket(), timestamp: Timestamp }),
    { write: process.argv.includes("--write"), timezone: option("timezone"), only: option("only") },
  );
  if (sum.problems.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
