// Runs worker/ against the real database schema (in a small Postgres inside node) and Cloudflare's own R2
// stand-in. Only Supabase's sign-in is played here, with a key made on the spot: npm run test:server
import assert from "node:assert/strict";
import { createDecipheriv, hkdfSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { after as afterwards, before, beforeEach, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify, SignJWT } from "jose";
import { getPlatformProxy } from "wrangler";
import { weakness } from "../src/lib/password.ts";
import { api, seenPhoto } from "../worker/api.ts";
import { bellFrom, nextTime, reminder } from "../worker/bell.ts";
import { files } from "../worker/files.ts";
import { deliver } from "../worker/push.ts";
import { after, NOTHING, withNews } from "../src/data/holds.ts";
import { whoIs } from "../worker/supabase.ts";

const SITE = "https://dumpster.test";
const SUPABASE_URL = "https://db.test";
const MIA = "11111111-1111-4111-8111-111111111111";
const EVE = "22222222-2222-4222-8222-222222222222";
const schema = ["202612270001_accounts_and_dumps", "202612270002_sharing_and_leaving"].map((name) =>
  readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8"),
);

let db, cloudflare, bucket, keys, ours, strangers;
/** What Supabase's sign-in says next, and everything it was asked. */
let auth, asked;
/** What has leaked, what was counted, whose phones ring, and who was here. */
let leaked, counted, rung, visits;
const waiting = [];

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated;`);
  for (const each of schema) await db.exec(each);
  cloudflare = await getPlatformProxy({ persist: false });
  bucket = cloudflare.env.FILES;
  const pair = await generateKeyPair("ES256");
  ours = pair.privateKey;
  strangers = (await generateKeyPair("ES256")).privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" }] });

  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    if (url.origin === "https://api.pwnedpasswords.com") {
      asked.push({ path: url.pathname });
      return new Response(leaked);
    }
    assert.equal(url.origin, SUPABASE_URL, "nothing else is ever asked");
    const body = JSON.parse(init.body);
    asked.push({ path: url.pathname + url.search, body });
    if (!url.pathname.startsWith("/rest/")) return auth(url, body);
    // PostgREST: believes the token, and becomes that person
    const claims = init.headers.Authorization ? atob(init.headers.Authorization.split(".")[1]) : "{}";
    const { sub = "" } = JSON.parse(claims);
    const call = url.pathname.split("/").at(-1);
    const args = Object.entries(body);
    try {
      const rows = await db.transaction(async (tx) => {
        await tx.exec(`set local role ${sub ? "authenticated" : "anon"}`);
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [sub]);
        await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        const names = args.map(([name], k) => `${name} => $${k + 1}`).join(", ");
        const values = args.map(([name, value]) => (name === "op" && value ? JSON.stringify(value) : value));
        return (await tx.query(`select public.${call}(${names}) as answer`, values)).rows;
      });
      return Response.json(rows[0]?.answer ?? null);
    } catch (error) {
      return Response.json({ code: error.code, message: error.message }, { status: 400 });
    }
  };
});
afterwards(() => cloudflare?.dispose());
beforeEach(async () => {
  asked = [];
  leaked = "0018A45C4D1DEF81644B54AB7F969B88D65:3";
  counted = new Map();
  rung = [];
  visits = [];
  auth = () => Response.json({}, { status: 500 });
  await db.exec(`delete from auth.users; insert into auth.users values ('${MIA}'), ('${EVE}')`);
});

const token = (
  uid,
  { key = ours, issuer = SUPABASE_URL, audience = "authenticated", expires = "1h", ago = 0, by = "email" } = {},
) =>
  new SignJWT({
    amr: [{ method: "password", timestamp: Date.now() / 1000 - ago }],
    email: `${uid[0]}@example.com`,
    user_metadata: { full_name: "Mia" },
    app_metadata: { providers: [by] },
  })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setIssuer(`${issuer}/auth/v1`)
    .setAudience(audience)
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(key);

const open = { limit: async () => ({ success: true }) };
const env = (more = {}) => ({
  SUPABASE_URL,
  SUPABASE_KEY: "public",
  FILES: bucket,
  ADDRESS: open,
  EMAIL: open,
  ACCOUNT: open,
  // the real one is in worker/objects.ts
  COUNTER: {
    getByName: (name) => ({
      async take(most) {
        const count = counted.get(name) ?? 0;
        if (count < most) counted.set(name, count + 1);
        return count < most;
      },
      giveBack: async () => counted.set(name, counted.get(name) - 1),
    }),
  },
  BELLS: {
    getByName: (uid) => ({
      put: async (bell) => rung.push([uid, "put", bell.at]),
      drop: async (endpoint) => rung.push([uid, "drop", endpoint]),
      closing: async (folder) => rung.push([uid, "closing", folder]),
      here: async (wrote) => visits.push([uid, wrote]),
    }),
  },
  ...more,
});
const context = { waitUntil: (work) => waiting.push(work) };
const jar = (access) => ({ Cookie: `other=1; __Host-dumpster=${access}~refresh1` });

const post = (path, body, { headers = {}, origin = SITE, knobs = {} } = {}) => {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const all = { "Content-Length": String(text.length), ...(origin ? { Origin: origin } : {}), ...headers };
  return api(new Request(SITE + path, { method: "POST", body: text, headers: all }), env(knobs), keys, context);
};
const sync = async (access, op = null, more = {}) => {
  const answer = await post("/api/sync", { op, since: null }, { headers: jar(access), ...more });
  return { status: answer.status, cookie: answer.headers.get("Set-Cookie"), ...(await answer.json()) };
};

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 3]);
async function photo(method, path, access, { body = JPEG, type = "image/jpeg", origin = SITE } = {}) {
  const request = new Request(`${SITE}/files/${path}`, {
    method,
    ...(method === "GET" ? {} : { body }),
    headers: {
      ...(access ? jar(access) : {}),
      ...(method === "GET" ? {} : { Origin: origin, "Content-Type": type, "Content-Length": String(body.length) }),
    },
  });
  try {
    return (await files(request, env(), (await whoIs(request, env(), keys)).who)).status;
  } catch (error) {
    return `${error.status} ${error.code}`;
  }
}

const dump = (id, more = {}) => ({
  do: "add",
  id,
  body: "hello",
  date: "2026-12-27",
  fav: false,
  folderId: null,
  photos: [],
  createdAt: 1,
  ...more,
});
const placeOf = (uid, id, name = "a.jpg") => `users/${uid}/dumps/${id}/${name}`;

it("signs people in with a cookie no script can read", async () => {
  const access = await token(MIA);
  auth = () => Response.json({ access_token: access, refresh_token: "r1" });
  const answer = await post("/api/sign-in", { email: " Mia@Example.com ", password: "a long password" });
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { isNew: false }, "the tokens stay out of the page");
  const cookie = answer.headers.get("Set-Cookie");
  for (const part of ["__Host-dumpster=", "HttpOnly", "Secure", "SameSite=Lax", "Path=/"])
    assert.ok(cookie.includes(part), part);
  assert.deepEqual([...counted.values()], [0, 0, 0], "the right password isn't a guess");
  assert.deepEqual(asked, [
    { path: "/auth/v1/token?grant_type=password", body: { email: "mia@example.com", password: "a long password" } },
  ]);
  const news = await sync(access);
  assert.match(cookie, /dumpster-in=1; Path=\/; Max-Age=\d+; Secure; SameSite=Lax$/, "only says that there is one");
  assert.deepEqual([news.status, news.account.uid, news.account.name, news.dumps], [200, MIA, "Mia", []]);
  assert.equal(news.free, undefined, "that is between us and the database");
});

it("says what went wrong, but not more than it should", async () => {
  const says = async (path, error_code, status = 400, password = "x") => {
    auth = () => Response.json({ error_code, msg: "details" }, { status });
    const answer = await post(path, { email: "a@example.com", password });
    return [answer.status, (await answer.json()).code];
  };
  assert.deepEqual(await says("/api/sign-in", "invalid_credentials"), [400, "wrong-password"]);
  assert.deepEqual(await says("/api/sign-up", "weak_password", 422), [400, "weak-password"]);
  const nobodyElse = await says("/api/sign-up", "email_address_not_authorized", 400, "a long password");
  assert.deepEqual(nobodyElse, [400, "not-set-up"], "without a mail service, Supabase only writes to its own team");
  assert.deepEqual(await says("/api/sign-in", "over_request_rate_limit", 429), [429, "too-many"]);
  assert.deepEqual(await says("/api/sign-in", "x", 502), [503, "unreachable"]);
  // no telling whether an email has an account
  assert.deepEqual(await says("/api/reset", "user_not_found"), [200, undefined]);
  auth = () => Response.json({ id: MIA, identities: [] });
  const answer = await post("/api/sign-up", { email: "a@example.com", password: "a long password" });
  assert.deepEqual(
    [answer.status, (await answer.json()).code, answer.headers.get("Set-Cookie")],
    [403, "confirm", null],
  );
});

it("stops guessing, per address and per email", async () => {
  auth = () => Response.json({ error_code: "invalid_credentials" }, { status: 400 });
  const keysAsked = [];
  const shut = (name) => ({ [name]: { limit: async ({ key }) => (keysAsked.push(key), { success: false }) } });
  const headers = { "CF-Connecting-IP": "1.2.3.4" };
  for (const name of ["ADDRESS", "EMAIL"]) {
    const answer = await post(
      "/api/sign-in",
      { email: "A@example.com", password: "x" },
      { knobs: shut(name), headers },
    );
    assert.equal(answer.status, 429);
  }
  assert.deepEqual(keysAsked, ["1.2.3.4", "a@example.com"]);
  assert.deepEqual(asked, [], "Supabase never hears of it");
  assert.equal((await sync(await token(MIA), null, { knobs: shut("ACCOUNT") })).status, 429);
});

it("believes only our own sign-ins", async () => {
  auth = () => Response.json({ error_code: "refresh_token_not_found" }, { status: 400 });
  const wrong = {
    "another key": await token(MIA, { key: strangers }),
    "another project": await token(MIA, { issuer: "https://else.test" }),
    "not a person": await token(MIA, { audience: "anon" }),
    "too old": await token(MIA, { expires: "-1m" }),
    "not signed": `${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({ sub: MIA, aud: "authenticated", iss: `${SUPABASE_URL}/auth/v1`, exp: 9e9 }))}.`,
    nonsense: "abc",
  };
  for (const [why, access] of Object.entries(wrong)) {
    const news = await sync(access, dump("d1"));
    assert.deepEqual([news.status, news.code], [401, "signed-out"], why);
    assert.match(news.cookie, /Max-Age=0/, why);
    assert.equal(await photo("GET", placeOf(MIA, "d1"), access), 401, why);
  }
  assert.equal((await post("/api/sync", {})).status, 401, "no cookie at all");
});

it("goes on without a hitch when the hour is over", async () => {
  const next = await token(MIA);
  auth = (url, body) => {
    assert.deepEqual([url.search, body], ["?grant_type=refresh_token", { refresh_token: "refresh1" }]);
    return Response.json({ access_token: next, refresh_token: "refresh2" });
  };
  const news = await sync(await token(MIA, { expires: "30s" }), dump("d1"));
  assert.deepEqual([news.status, news.total], [200, 1]);
  assert.ok(news.cookie.includes(`${next}~refresh2`));
  // refused, but the new cookie still has to arrive: the old one is used up
  const bad = await sync(await token(MIA, { expires: "30s" }), dump("d2", { body: "" }));
  assert.deepEqual([bad.status, bad.code, bad.cookie.includes("refresh2")], [400, "refused", true]);
  // Supabase is down: nobody gets signed out for that
  auth = () => new Response("", { status: 503 });
  const down = await sync(await token(MIA, { expires: "30s" }));
  assert.deepEqual([down.status, down.code, down.cookie], [503, "unreachable", null]);
});

it("doesn't listen to other websites", async () => {
  const access = await token(MIA);
  for (const origin of ["https://evil.test", "null", "https://dumpster.test.evil.test", undefined])
    for (const path of ["/api/sync", "/api/sign-in", "/api/sign-out"])
      assert.equal(
        (await post(path, {}, { origin: origin ?? "", headers: jar(access) })).status,
        403,
        `${origin} ${path}`,
      );
  assert.equal(await photo("PUT", placeOf(MIA, "d1"), access, { origin: "https://evil.test" }), 403);
  const read = await api(new Request(`${SITE}/api/sync`, { headers: jar(access) }), env(), keys, context);
  assert.equal(read.status, 405);
  assert.deepEqual(asked, []);
});

it("keeps a photo for its owner alone, and deletes it once nothing uses it", async () => {
  const [mia, eve] = [await token(MIA), await token(EVE)];
  const place = placeOf(MIA, "d1");
  assert.equal(await photo("PUT", place, mia), 201);
  assert.equal(await photo("PUT", place, mia), 201, "twice is fine: phones lose answers");
  assert.equal(await photo("GET", place, mia), 200);
  assert.equal(await photo("GET", place, eve), 403);
  assert.equal(await photo("GET", place, null), 401);
  assert.equal(await photo("PUT", placeOf(MIA, "d1", "b.jpg"), eve), 403);
  const attached = { path: place, type: "image/jpeg", size: JPEG.length };
  assert.equal((await sync(mia, dump("d1", { photos: [attached] }))).status, 200);
  assert.equal((await sync(eve, dump("e1", { photos: [attached] }))).status, 409);
  assert.ok(await bucket.head(place));

  await sync(mia, { do: "delete", ids: ["d1"] });
  await Promise.all(waiting.splice(0));
  assert.equal(await bucket.head(place), null);
  assert.equal((await db.query("select * from public.files")).rows.length, 0);
});

it("lets the links in our emails in, once, and changes the password", async () => {
  const access = await token(MIA);
  const asks = () => asked.splice(0).map(({ path }) => path);
  auth = (url) =>
    url.pathname.endsWith("/user")
      ? Response.json({ error_code: "same_password" }, { status: 422 })
      : Response.json({ access_token: access, refresh_token: "r" });
  const fresh = await post("/api/link", { link: "abc" });
  assert.deepEqual([fresh.status, await fresh.json()], [200, { isNew: true }]);
  assert.deepEqual(asked[0].body, { type: "email", token_hash: "abc" });
  assert.deepEqual(asks(), ["/auth/v1/verify"]);

  assert.equal((await post("/api/link", { link: "abc", password: "short" })).status, 400);
  assert.deepEqual(asks(), [], "a bad password doesn't use the link up");
  const renewed = await post("/api/link", { link: "abc", password: "a long password" });
  assert.deepEqual([renewed.status, await renewed.json()], [200, { isNew: false }]);
  assert.equal(asked[1].body.type, "recovery");
  assert.deepEqual(asks().slice(-3), ["/auth/v1/verify", "/auth/v1/user", "/auth/v1/logout?scope=others"]);

  auth = () => Response.json({ error_code: "otp_expired" }, { status: 403 });
  const old = await post("/api/link", { link: "abc" });
  assert.deepEqual([(await old.json()).code, old.headers.get("Set-Cookie")], ["old-link", null]);
});

it("never puts one person's dump in another's account", async () => {
  const eve = await token(EVE);
  const answer = await post("/api/sync", { op: dump("d1"), since: null, uid: MIA }, { headers: jar(eve) });
  assert.deepEqual([answer.status, answer.headers.get("Set-Cookie")], [401, null], "and Eve stays signed in");
  assert.equal((await sync(eve)).total, 0);
});

it("asks for photos that never came", async () => {
  const mia = await token(MIA);
  const attached = { path: placeOf(MIA, "d1"), type: "image/jpeg", size: 9 };
  const news = await sync(mia, dump("d1", { photos: [attached] }));
  assert.deepEqual([news.status, news.code], [409, "photos-missing"]);
});

/** Notes in a photo: one entry, with this number. */
const exif = (tag) => [
  ...Buffer.from("Exif\0\0MM\0*\0\0\0\b\0\x01", "latin1"),
  tag >> 8,
  tag & 255,
  0,
  4,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
];
const jpegWith = (note) => new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, note.length + 2, ...note, 0xff, 0xda, 0, 2, 1]);

it("takes only photos, of a reasonable size, that don't say where they were taken", async () => {
  const mia = await token(MIA);
  const put = (name, more) => photo("PUT", placeOf(MIA, "d1", name), mia, more);
  assert.equal(await put("a.html", { type: "text/html" }), 415);
  assert.equal(await put("a.png", { type: "image/png" }), 415, "a jpeg that says it is a png");
  assert.equal(await put("a.jpg", { body: new TextEncoder().encode("<script>alert(1)</script>") }), 415);
  assert.equal(await put("b.jpg", { body: jpegWith(exif(0x8825)) }), 415, "it has a place in it");
  assert.equal(await put("c.jpg", { body: jpegWith([...Buffer.from("xmp exif:GPSLatitude='35,41N'")]) }), 415);
  assert.equal(await put("d.jpg", { body: jpegWith(exif(0x0112)) }), 201, "which way is up is fine");
  assert.equal(await put("e.jpg", { body: new Uint8Array(8 * 1024 * 1024 + 1) }), 413);
  for (const place of [
    "public/a.jpg",
    `users/${MIA}/a.jpg`,
    `users/${MIA}/dumps/d1/`,
    `users/${MIA}/dumps/d1/../../../x.jpg`,
  ])
    assert.equal(await photo("PUT", place, mia), 404, place);
  assert.equal(await photo("GET", `users/${MIA}/dumps/d1`, mia), 404, "no lists");
  assert.equal(await photo("DELETE", placeOf(MIA, "d1"), mia), 405);
});

it("sends people to Google and only takes back who it sent", async () => {
  const go = (more) => api(new Request(`${SITE}/api/google?lang=fa`), env(more), keys, context);
  assert.equal((await go({})).headers.get("Location"), "/?in=not-set-up");
  const away = await go({ GOOGLE_CLIENT_ID: "us" });
  const google = new URL(away.headers.get("Location"));
  assert.deepEqual(
    [google.origin, google.searchParams.get("redirect_uri")],
    ["https://accounts.google.com", `${SITE}/api/google/back`],
  );
  const [state, nonce] = away.headers
    .get("Set-Cookie")
    .match(/__Host-google=([^;]+)/)[1]
    .split("~");
  assert.equal(google.searchParams.get("state"), state);
  assert.notEqual(google.searchParams.get("nonce"), nonce, "Google only gets to see its fingerprint");

  const back = (form, cookie) =>
    post("/api/google/back", new URLSearchParams(form).toString(), {
      origin: "https://accounts.google.com",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...(cookie ? { Cookie: `__Host-google=${cookie}` } : {}),
      },
    });
  const access = await token(MIA);
  auth = (url, body) => {
    assert.deepEqual([url.search, body], ["?grant_type=id_token", { provider: "google", id_token: "proof", nonce }]);
    return Response.json({ access_token: access, refresh_token: "r", user: { created_at: new Date().toISOString() } });
  };
  for (const [form, cookie] of [
    [{ state, id_token: "proof" }, ""],
    [{ state: "x", id_token: "proof" }, `${state}~${nonce}`],
  ]) {
    const answer = await back(form, cookie);
    assert.deepEqual(
      [answer.headers.get("Location"), answer.headers.get("Set-Cookie").includes("dumpster")],
      ["/?in=unknown", false],
    );
  }
  const answer = await back({ state, id_token: "proof" }, `${state}~${nonce}`);
  assert.equal(answer.headers.get("Location"), "/?in=new");
  assert.ok(answer.headers.get("Set-Cookie").includes(`__Host-dumpster=${access}~r`));
  assert.equal(
    (await back({ error: "access_denied" }, `${state}~${nonce}`)).headers.get("Location"),
    "/?in=popup-closed",
  );
});

it("does the same with every change as the phone does", async () => {
  const mia = await token(MIA);
  const photos = ["a", "b", "c"].map((name) => ({
    path: placeOf(MIA, "d1", `${name}.jpg`),
    type: "image/jpeg",
    size: 9,
  }));
  const face = `users/${MIA}/avatar/a.jpg`;
  for (const { path } of [...photos, { path: face }]) assert.equal(await photo("PUT", path, mia), 201);
  const steps = [
    { do: "theme", name: "mia", theme: "wax" },
    { do: "addFolder", id: "f1", name: "ideas", createdAt: 5 },
    dump("d1", { photos: [photos[0]], folderId: "f1" }),
    dump("d1", { body: "a second copy" }),
    dump("d2", { fav: true, folderId: "f1", body: "😀 سلام" }),
    { do: "edit", id: "d1", body: "changed", date: "2020-02-29" },
    { do: "edit", id: "d2", fav: false },
    { do: "edit", id: "d2", folderId: null },
    { do: "edit", id: "nowhere", fav: true },
    { do: "addPhotos", id: "d1", photos: photos.slice(1) },
    { do: "addPhotos", id: "d1", photos: photos.slice(1) },
    { do: "dropPhoto", id: "d1", path: photos[1].path },
    { do: "profile", name: "mia b", avatar: face },
    { do: "theme", name: "ignored", theme: "prints" },
    dump("d3"),
    { do: "dropFolder", id: "f1" },
    { do: "delete", ids: ["d2", "nowhere"] },
    { do: "profile", name: "mia b", avatar: null },
  ];
  let here = NOTHING;
  let heard = NOTHING;
  const plain = ({ dumps, folders, profile }) => ({
    dumps: dumps.toSorted((a, b) => a.id.localeCompare(b.id)),
    // the database has its own clock
    folders: folders.map(({ id, name }) => ({ id, name })),
    profile,
  });
  for (const op of steps) {
    here = after(here, op);
    const answer = await post("/api/sync", { op, since: heard.since }, { headers: jar(mia) });
    assert.equal(answer.status, 200, JSON.stringify(op));
    heard = withNews(heard, await answer.json());
    assert.notEqual(heard.since, null, "nothing was missed");
    assert.deepEqual(plain(here), plain(heard), JSON.stringify(op));
  }
});

// ---- guessing, passwords, deleting an account

it("lets nobody guess a password for long, and doesn't lock the owner out for it", async () => {
  auth = () => Response.json({ error_code: "invalid_credentials" }, { status: 400 });
  const tryFrom = async (address, email = "mia@example.com") => {
    const headers = { "CF-Connecting-IP": address };
    return (await post("/api/sign-in", { email, password: "a wrong one" }, { headers })).status;
  };
  const five = [];
  for (let k = 0; k < 6; k++) five.push(await tryFrom("1.1.1.1"));
  assert.deepEqual(five, [400, 400, 400, 400, 400, 429]);
  assert.equal(asked.length, 5, "Supabase doesn't even hear the sixth");
  assert.equal(await tryFrom("2.2.2.2"), 400, "Mia, at home, can still try");
  // from everywhere at once
  let all = 0;
  for (let k = 0; k < 40; k++) if ((await tryFrom(`3.3.3.${k}`)) === 400) all++;
  assert.equal(all, 14, "twenty in all, wherever they come from");
  // one place, many emails
  all = 0;
  for (let k = 0; k < 80; k++) if ((await tryFrom("4.4.4.4", `a${k}@example.com`)) === 400) all++;
  assert.equal(all, 60);
});

it("sends three emails an hour about a forgotten password, not more", async () => {
  auth = () => Response.json({});
  const answers = [];
  for (let k = 0; k < 4; k++) answers.push((await post("/api/reset", { email: "mia@example.com" })).status);
  assert.deepEqual(answers, [200, 200, 200, 429]);
});

it("takes no password that is easy to guess", async () => {
  const says = {
    "short one": "weak-password",
    aaaaaaaaaaaa: "simple-password",
    1234567890: "simple-password",
    abcabcabcabc: "simple-password",
    dumpster2026: "own-password",
    "mia.stone99": "own-password",
    ["long".repeat(20)]: "long-password",
    ["رمز".repeat(13)]: "long-password",
    "the canal at dusk": null,
    "کانال دم غروب ۱۲": null,
  };
  for (const [password, why] of Object.entries(says))
    assert.equal(weakness(password, "mia.stone@example.com"), why, password);

  auth = () => Response.json({ access_token: "a", refresh_token: "r" });
  const join = async (password) => {
    const answer = await post("/api/sign-up", { email: "new@example.com", password });
    return [answer.status, (await answer.json()).code];
  };
  assert.deepEqual(await join("1234567890"), [400, "simple-password"]);
  assert.deepEqual(asked, []);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode("the canal at dusk")));
  const hash = Buffer.from(digest).toString("hex").toUpperCase();
  leaked = `${hash.slice(5)}:0\r\n0018A45C4D1DEF81644B54AB7F969B88D65:3`;
  assert.equal((await join("the canal at dusk"))[0], 200, "padding is not a leak");
  assert.deepEqual(asked[0].path, `/range/${hash.slice(0, 5)}`, "they only hear five characters of a fingerprint");
  leaked = `0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${hash.slice(5)}:12`;
  assert.deepEqual(await join("the canal at dusk"), [400, "leaked-password"]);
});

it("deletes an account with everything in it, but only with the password", async () => {
  const old = await token(MIA, { ago: 3600 });
  const [place, eves] = [placeOf(MIA, "d1"), placeOf(EVE, "e1")];
  assert.equal(await photo("PUT", place, old), 201);
  assert.equal(await photo("PUT", eves, await token(EVE)), 201);
  await sync(old, dump("d1", { photos: [{ path: place, type: "image/jpeg", size: JPEG.length }] }));
  const goodbye = async (body, access = old) => {
    const answer = await post("/api/goodbye", body, { headers: jar(access) });
    return [
      answer.status,
      (await answer.json()).code,
      answer.headers.get("Set-Cookie")?.includes("Max-Age=0") ?? false,
    ];
  };
  assert.deepEqual(await goodbye({}), [400, "wrong-password", false], "a phone left open is not enough");
  assert.deepEqual(await goodbye({}, await token(MIA)), [400, "wrong-password", false], "also right after signing in");
  const google = await token(MIA, { ago: 3600, by: "google" });
  assert.deepEqual(await goodbye({}, google), [409, "sign-in-again", false], "no password, so Google asks again");
  auth = () => Response.json({ error_code: "invalid_credentials" }, { status: 400 });
  assert.deepEqual(await goodbye({ password: "wrong" }), [400, "wrong-password", false]);
  assert.equal((await sync(old)).total, 1);

  const fresh = await token(MIA);
  auth = (url, body) => {
    assert.deepEqual(body, { email: "1@example.com", password: "a long password" });
    return Response.json({ access_token: fresh, refresh_token: "r" });
  };
  assert.deepEqual(await goodbye({ password: "a long password" }), [200, undefined, true]);
  assert.equal((await db.query(`select * from auth.users where id = '${MIA}'`)).rows.length, 0);
  assert.equal(await bucket.head(place), null);
  assert.ok(await bucket.head(eves), "nobody else's");
  assert.deepEqual(rung, [[MIA, "drop", undefined]]);
  await bucket.delete(eves);
});

// ---- sharing

const does = async (path, body, access) => {
  const answer = await post(path, body, access ? { headers: jar(access) } : {});
  return { status: answer.status, ...(await answer.json()) };
};

it("shows one dump to whoever has the link, and nothing that says whose it is", async () => {
  const mia = await token(MIA);
  const place = placeOf(MIA, "d1");
  await photo("PUT", place, mia);
  await sync(mia, dump("d1", { photos: [{ path: place, type: "image/jpeg", size: JPEG.length }] }));
  await sync(mia, { do: "theme", name: "Mia", theme: "wax" });
  assert.equal((await does("/api/share", { dump: "d1", on: true })).status, 401);
  assert.equal((await does("/api/share", { dump: "d1", on: true }, await token(EVE))).status, 409);
  const { link } = await does("/api/share", { dump: "d1", on: true }, mia);
  assert.match(link, /^[\w-]{27}$/);
  assert.equal((await sync(mia)).dumps[0].link.code, link);

  const seen = await does("/api/see", { link });
  assert.deepEqual(seen, {
    status: 200,
    body: "hello",
    date: "2026-12-27",
    theme: "wax",
    photos: [{ type: "image/jpeg", size: JPEG.length }],
  });
  assert.equal(JSON.stringify(seen).includes(MIA), false);
  const look = async (code, k) =>
    (await seenPhoto(new Request(`${SITE}/files/seen/${code}/${k}`), env(), code, k)).status;
  assert.deepEqual([await look(link, 0), await look(link, 1), await look("x".repeat(27), 0)], [200, 404, 404]);

  assert.deepEqual(await does("/api/share", { dump: "d1", on: false }, mia), { status: 200, link: null });
  assert.deepEqual(
    [await does("/api/see", { link }), await does("/api/see", { link: "x".repeat(27) })],
    [
      { status: 404, code: "gone" },
      { status: 404, code: "gone" },
    ],
  );
  assert.equal(await look(link, 0), 404);
});

it("lets one person into a folder with an invite, and tells everybody when it closes", async () => {
  const [mia, eve] = [await token(MIA), await token(EVE)];
  await sync(mia, { do: "theme", name: "Mia", theme: "wax" });
  await sync(mia, { do: "addFolder", id: "f1", name: "evenings", createdAt: 5 });
  const place = placeOf(MIA, "d1");
  await photo("PUT", place, mia);
  await sync(mia, dump("d1", { folderId: "f1", photos: [{ path: place, type: "image/jpeg", size: JPEG.length }] }));
  assert.equal(await photo("GET", place, eve), 403);

  const { link } = await does("/api/invite", { folder: "f1" }, mia);
  assert.equal((await db.query("select hash from public.invites")).rows[0].hash.includes(link), false);
  assert.deepEqual(await does("/api/invited", { link }), { status: 200, folder: "evenings", by: "Mia" });
  assert.equal((await does("/api/join", { link })).status, 401);
  assert.deepEqual(await does("/api/join", { link }, eve), { status: 200, folder: `${MIA}/f1` });
  assert.equal((await does("/api/invited", { link })).code, "old-invite");
  assert.equal(await photo("GET", place, eve), 200);
  assert.equal(await photo("PUT", placeOf(MIA, "d1", "b.jpg"), eve), 403, "looking is all");

  await sync(eve, { do: "closeFolder", id: `${MIA}/f1` });
  await sync(mia, { do: "closeFolder", id: "f1" });
  await Promise.all(waiting.splice(0));
  assert.deepEqual(rung, [[EVE, "closing", "evenings"]]);
});

// ---- notifications

it("only takes the address of a real push service", async () => {
  const good = {
    push: { endpoint: "https://web.push.apple.com/abc", p256dh: "k", auth: "a" },
    at: "21:00",
    zone: "Asia/Tehran",
    lines: ["write something?"],
    closing: "{folder} closes",
  };
  assert.deepEqual(bellFrom(good), good, "from an older version of the app");
  assert.deepEqual(bellFrom({ ...good, away: "remember?" }), { ...good, away: "remember?" });
  for (const endpoint of [
    "http://web.push.apple.com/a",
    "https://evil.test/",
    "https://evil.test/push.apple.com/",
    "https://push.apple.com.evil.test/",
    "https://evilgoogleapis.com/",
  ])
    assert.equal(bellFrom({ ...good, push: { ...good.push, endpoint } }), null, endpoint);
  for (const wrong of [
    { at: "25:00" },
    { zone: "Moon/Base" },
    { lines: [] },
    { lines: ["x".repeat(201)] },
    { push: null },
    { away: "x".repeat(201) },
    { away: 1 },
  ])
    assert.equal(bellFrom({ ...good, ...wrong }), null, JSON.stringify(wrong));
  assert.equal((await does("/api/bell", good, await token(MIA))).status, 200);
  assert.deepEqual(rung, [[MIA, "put", "21:00"]]);
});

it("knows when it is nine in the evening somewhere, also when the clocks change", () => {
  const next = (zone, after, at = "21:00") => new Date(nextTime(at, zone, Date.parse(after))).toISOString();
  assert.equal(next("Asia/Tehran", "2026-12-27T12:00:00Z"), "2026-12-27T17:30:00.000Z");
  assert.equal(next("Asia/Tehran", "2026-12-27T17:30:00Z"), "2026-12-28T17:30:00.000Z", "once a day");
  assert.equal(next("Europe/Berlin", "2026-10-24T20:00:00Z"), "2026-10-25T20:00:00.000Z", "the day summer time ends");
  assert.equal(next("Europe/Berlin", "2026-03-28T21:00:00Z"), "2026-03-29T19:00:00.000Z", "and starts");
});

it("doesn't remind anyone who wrote that day, and after a week away it is about a favorite", () => {
  const bell = { at: "21:00", zone: "Asia/Tehran", lines: ["write something?"], away: "remember this one?" };
  const time = (iso) => Date.parse(iso);
  // nine in the evening in Tehran, and a moment later
  const now = time("2026-12-27T17:30:02Z");
  const here = now - 1000;
  const write = "write something?";
  const says = (last, more = {}, at = now) => reminder({ ...bell, ...more }, last, at);
  assert.equal(says({}), write, "nothing is known yet");
  assert.equal(says({ here, wrote: time("2026-12-27T17:29:00Z") }), null, "a minute ago");
  assert.equal(says({ here, wrote: time("2026-12-26T20:31:00Z") }), null, "just after midnight there");
  assert.equal(says({ here, wrote: time("2026-12-26T20:29:00Z") }), write, "just before it");
  assert.equal(says({ here }, { at: "22:00" }), null, "not its time");
  assert.equal(says({ here }, { at: null }), null, "turned off");
  // 23:55, and the alarm comes ten minutes late, on the next day
  const late = time("2026-12-27T20:35:00Z");
  assert.equal(says({ here, wrote: time("2026-12-27T10:00:00Z") }, { at: "23:55" }, late), null);

  const away = (days) => ({ here: now - days * 86_400_000, wrote: now - days * 86_400_000 });
  const heard = [0, 1, 6, 7, 8, 13, 14].map((days) => says({ ...away(days), wrote: 0 }));
  const favorite = "fav:remember this one?";
  assert.deepEqual(heard, [write, write, write, favorite, write, write, favorite]);
  assert.equal(says(away(7), { away: undefined }), write, "an older version of the app can't open one");
});

it("remembers when someone was here and wrote, but not every look of an app that stays open", async () => {
  const mia = await token(MIA);
  const ask = async (op, since) => {
    visits = [];
    assert.equal((await post("/api/sync", { op, since }, { headers: jar(mia) })).status, 200);
    await Promise.all(waiting.splice(0));
    return visits;
  };
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  assert.deepEqual(await ask(null, null), [[MIA, 0]]);
  assert.deepEqual(await ask(null, ago(2)), []);
  assert.deepEqual(await ask(null, ago(61)), [[MIA, 0]]);
  assert.deepEqual(await ask(dump("d1", { createdAt: 5000 }), ago(2)), [[MIA, 5000]], "when it was written");
  const [[, wrote]] = await ask(dump("d2", { createdAt: Date.now() + 9e8 }), ago(2));
  assert.ok(wrote <= Date.now(), "a phone whose clock is ahead");
  assert.deepEqual(await ask({ do: "edit", id: "d1", fav: true }, ago(2)), []);
});

it("locks a notification so that only that phone can read it", async () => {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const phone = await crypto.subtle.generateKey(curve, true, ["deriveBits"]);
  const raw = Buffer.from(await crypto.subtle.exportKey("raw", phone.publicKey));
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const server = await generateKeyPair("ES256", { extractable: true });
  let sent;
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => ((sent = init), new Response("", { status: 201 }));
  const push = {
    endpoint: "https://web.push.apple.com/abc",
    p256dh: raw.toString("base64url"),
    auth: Buffer.from(secret).toString("base64url"),
  };
  const keysOfOurs = { PUSH_KEY: "public", PUSH_SECRET: JSON.stringify(await exportJWK(server.privateKey)) };
  assert.equal(await deliver(keysOfOurs, push, "بنویس."), true);
  globalThis.fetch = async () => new Response("", { status: 410 });
  assert.equal(await deliver(keysOfOurs, push, "x"), false, "that phone wants no more");
  globalThis.fetch = before;

  const [, jwt] = sent.headers.Authorization.match(/^vapid t=([^,]+), k=public$/);
  const { payload } = await jwtVerify(jwt, server.publicKey);
  assert.equal(payload.aud, "https://web.push.apple.com");
  // the phone's side of RFC 8291
  const body = Buffer.from(sent.body);
  const [salt, ours, locked] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
  const theirKey = await crypto.subtle.importKey("raw", ours, curve, false, []);
  const shared = Buffer.from(await crypto.subtle.deriveBits({ name: "ECDH", public: theirKey }, phone.privateKey, 256));
  const make = (key, more, info, size) => Buffer.from(hkdfSync("sha256", key, more, info, size));
  const main = make(shared, secret, Buffer.concat([Buffer.from("WebPush: info\0"), raw, ours]), 32);
  const open = createDecipheriv(
    "aes-128-gcm",
    make(main, salt, "Content-Encoding: aes128gcm\0", 16),
    make(main, salt, "Content-Encoding: nonce\0", 12),
  );
  open.setAuthTag(locked.subarray(-16));
  assert.equal(Buffer.concat([open.update(locked.subarray(0, -16)), open.final()]).toString(), "بنویس.\x02");
});
