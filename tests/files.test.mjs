// Runs worker/files.ts against Cloudflare's own R2 stand-in, with sign-ins signed by a key made here.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { getPlatformProxy } from "wrangler";
import { clean } from "../src/data/clean.ts";
import { files } from "../worker/files.ts";

const PROJECT = "demo-dumpster";
const MB = 1024 * 1024;
const PHOTO = "users/mia/dumps/d1/0-a.jpg";

let cloudflare;
let bucket;
let keys;
let ours;
let strangers;
before(async () => {
  cloudflare = await getPlatformProxy({ persist: false });
  bucket = cloudflare.env.FILES;
  const pair = await generateKeyPair("RS256");
  ours = pair.privateKey;
  strangers = (await generateKeyPair("RS256")).privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" }] });
});
after(() => cloudflare?.dispose());

const signIn = (uid, { key = ours, project = PROJECT, issuer = project, expires = "1h" } = {}) =>
  new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(`https://securetoken.google.com/${issuer}`)
    .setAudience(project)
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(key);

const ask = (method, path, { token, body, type = "image/jpeg", project = PROJECT, store = bucket } = {}) =>
  files(
    new Request(`https://dumpster.test/files/${path}`, {
      method,
      body,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": type, "Content-Length": String(body.byteLength) } : {}),
      },
    }),
    store,
    project,
    keys,
  );
const status = async (...question) => (await ask(...question)).status;

it("keeps a photo for its owner alone", async () => {
  const mia = await signIn("mia");
  const body = new Uint8Array([1, 2, 3]);
  assert.equal(await status("PUT", PHOTO, { token: mia, body }), 201);

  const answer = await ask("GET", PHOTO, { token: mia });
  assert.equal(answer.status, 200);
  assert.deepEqual(new Uint8Array(await answer.arrayBuffer()), body);
  assert.equal(answer.headers.get("Content-Type"), "image/jpeg");
  assert.match(answer.headers.get("Cache-Control"), /^private/);

  const sam = await signIn("sam");
  for (const method of ["GET", "PUT", "DELETE"]) {
    const sent = method === "PUT" ? { body } : {};
    assert.equal(await status(method, PHOTO, { token: sam, ...sent }), 403);
    assert.equal(await status(method, PHOTO, sent), 401);
  }

  assert.equal(await status("PUT", PHOTO, { token: mia, body: new Uint8Array([9]) }), 409, "never replaced");
  assert.equal((await (await bucket.get(PHOTO)).arrayBuffer()).byteLength, 3);
  assert.equal(await status("DELETE", PHOTO, { token: mia }), 204);
  assert.equal(await status("GET", PHOTO, { token: mia }), 404);
});

it("believes only sign-ins from this Firebase project", async () => {
  const wrong = {
    "another key": await signIn("mia", { key: strangers }),
    "another project": await signIn("mia", { project: "someone-else" }),
    "another issuer": await signIn("mia", { issuer: "someone-else" }),
    "too old": await signIn("mia", { expires: "-1m" }),
    nobody: await signIn(""),
    "not signed": `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(
      JSON.stringify({ sub: "mia", aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, exp: 9e9 }),
    ).toString("base64url")}.`,
    nonsense: "abc",
  };
  for (const [why, token] of Object.entries(wrong)) assert.equal(await status("GET", PHOTO, { token }), 401, why);

  const unset = await signIn("mia", { project: "", issuer: "" });
  assert.equal(await status("GET", PHOTO, { token: unset, project: "" }), 401, "a site built without its keys");
});

it("takes only images of a reasonable size, in the right place", async () => {
  const token = await signIn("mia");
  const body = new Uint8Array(10);
  assert.equal(await status("PUT", "users/mia/dumps/d1/a.html", { token, body, type: "text/html" }), 415);
  assert.equal(await status("PUT", "users/mia/dumps/d1/b.jpg", { token, body: new Uint8Array(8 * MB + 1) }), 413);
  assert.equal(await status("PUT", "users/mia/dumps/d1/b.jpg", { token, body: new Uint8Array(8 * MB) }), 201);
  assert.equal(await status("PUT", "users/mia/avatar/a.jpg", { token, body: new Uint8Array(5 * MB + 1) }), 413);
  assert.equal(await status("PUT", "users/mia/avatar/a.jpg", { token, body: new Uint8Array(5 * MB) }), 201);
  for (const place of ["public/a.jpg", "users/mia/a.jpg", "users/mia/dumps/d1/", "users/mia/dumps/d1/../../../x.jpg"])
    assert.equal(await status("PUT", place, { token, body }), 404, place);
  assert.equal(await status("GET", "users/mia/dumps/d1", { token }), 404, "no lists");
  assert.equal(await status("POST", "users/mia/avatar/b.jpg", { token, body }), 405);
});

it("stops before the free room runs out", async (t) => {
  const token = await signIn("mia");
  const nearlyFull = {
    list: async ({ cursor }) =>
      cursor
        ? { objects: [{ size: 5e9 }], truncated: false }
        : { objects: [{ size: 4e9 - 100 }], truncated: true, cursor: "more" },
    put: async () => ({}),
  };
  // the room is counted again after ten minutes
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 11 * 60 * 1000 });
  const put = (size) => status("PUT", PHOTO, { token, body: new Uint8Array(size), store: nearlyFull });
  assert.equal(await put(101), 507);
  assert.equal(await put(60), 201);
  assert.equal(await put(60), 507);
});

it("reads Firebase values copied with their quotation marks and commas", () => {
  for (const copied of ['"demo-dumpster",', " 'demo-dumpster' ", "demo-dumpster"]) assert.equal(clean(copied), PROJECT);
  assert.equal(clean('"1:23:web:4f",'), "1:23:web:4f");
  assert.equal(clean(undefined), "");
});
