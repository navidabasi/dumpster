// Tries to break into the database. Runs the real schema in a small Postgres inside node: npm run test:server
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const MIA = "11111111-1111-4111-8111-111111111111";
const EVE = "22222222-2222-4222-8222-222222222222";
const SAM = "33333333-3333-4333-8333-333333333333";
const schema = ["202612270001_accounts_and_dumps", "202612270002_sharing_and_leaving"].map((name) =>
  readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8"),
);

let db;
before(async () => {
  db = new PGlite();
  // what Supabase brings along
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  for (const each of schema) await db.exec(each);
});
beforeEach(() => db.exec(`delete from auth.users; insert into auth.users values ('${MIA}'), ('${EVE}'), ('${SAM}')`));

/** Runs one query the way the server does: as this person, or as nobody. */
async function as(who, sql, values = []) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${who ? "authenticated" : "anon"}`);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [who ?? ""]);
    return (await tx.query(sql, values)).rows;
  });
}
const sync = async (who, op = null, since = null) =>
  (await as(who, "select public.sync($1::jsonb, $2::timestamptz) as news", [op && JSON.stringify(op), since]))[0].news;
const HASH = (letter) => letter.repeat(64);
const invite = (who, folder, letter) => as(who, "select public.invite($1, $2)", [folder, HASH(letter)]);
const join = async (who, letter) => (await as(who, "select public.join_folder($1) as id", [HASH(letter)]))[0].id;
const link = async (who, dump, code) => (await as(who, "select public.link($1, $2) as code", [dump, code]))[0].code;
const seen = async (code) => (await as(null, "select public.seen($1) as dump", [code]))[0].dump;
const mayLook = async (who, path) => (await as(who, "select public.may_see($1) as yes", [path]))[0].yes;
const claim = (who, path, size = 1000) => as(who, "select public.claim($1, $2)", [path, size]);
const freed = (who, paths) => as(who, "select public.freed($1)", [paths]);

const dump = (id, more = {}) => ({
  do: "add",
  id,
  body: "hello",
  date: "2026-12-27",
  fav: false,
  folderId: null,
  photos: [],
  createdAt: Date.now(),
  ...more,
});
const photoOf = (who, id, name = "a.jpg") => ({
  path: `users/${who}/dumps/${id}/${name}`,
  type: "image/jpeg",
  size: 1000,
});

test("without signing in, nothing opens", async () => {
  for (const table of ["profiles", "folders", "dumps", "gone", "files", "links", "members", "invites"])
    await assert.rejects(as(null, `select * from public.${table}`), /permission denied/, table);
  await assert.rejects(sync(null), /permission denied/);
  await assert.rejects(claim(null, `users/${MIA}/avatar/a.jpg`), /permission denied/);
  // signed in, but the server lost who it is
  await assert.rejects(
    as("", "select 1").then(() =>
      db.transaction(async (tx) => {
        await tx.exec("set local role authenticated");
        await tx.query("select public.sync()");
      }),
    ),
    /sign in first/,
  );
});

test("every table is locked by row", async () => {
  const { rows } = await db.query(
    "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity",
  );
  assert.deepEqual(rows, []);
});

test("Eve can't see, change, delete or add to what is Mia's", async () => {
  await sync(MIA, { do: "addFolder", id: "f1", name: "ideas" });
  await claim(MIA, photoOf(MIA, "d1").path);
  await sync(MIA, dump("d1", { folderId: "f1", photos: [photoOf(MIA, "d1")] }));
  await sync(MIA, { do: "theme", name: "Mia", theme: "wax" });

  const seen = await sync(EVE);
  assert.deepEqual(
    [seen.dumps, seen.folders, seen.profile, seen.gone, seen.total, seen.free],
    [[], [], null, [], 0, []],
  );
  await sync(EVE, { do: "edit", id: "d1", body: "mine now", fav: true });
  await sync(EVE, { do: "dropPhoto", id: "d1", path: photoOf(MIA, "d1").path });
  await sync(EVE, { do: "delete", ids: ["d1"] });
  await sync(EVE, { do: "dropFolder", id: "f1" });
  await freed(EVE, [photoOf(MIA, "d1").path]);
  for (const table of ["profiles", "folders", "dumps", "files"]) {
    assert.deepEqual(await as(EVE, `select * from public.${table}`), [], table);
    await as(EVE, `delete from public.${table}`);
  }
  await as(EVE, "update public.dumps set body = 'mine now'");
  // straight into the table, in Mia's name
  await assert.rejects(
    as(EVE, "insert into public.dumps (user_id, id, body, day) values ($1, 'x', 'x', now())", [MIA]),
    /row-level security/,
  );
  await assert.rejects(as(EVE, "insert into public.gone (user_id, id) values ($1, 'd1')", [MIA]), /row-level security/);
  // Mia's photo in a dump of her own, or in Mia's place
  await assert.rejects(sync(EVE, dump("e1", { photos: [photoOf(MIA, "d1")] })), /violates check|photos-missing/);
  await assert.rejects(claim(EVE, `users/${MIA}/avatar/a.jpg`), /violates check|row-level security/);
  await assert.rejects(
    sync(EVE, { do: "profile", name: "Eve", avatar: photoOf(MIA, "d1").path }),
    /violates check|photos-missing/,
  );

  const [kept] = (await sync(MIA)).dumps;
  assert.deepEqual([kept.body, kept.fav, kept.folderId, kept.photos.length], ["hello", false, "f1", 1]);
});

test("a dump can't be handed to someone else", async () => {
  await sync(MIA, dump("d1"));
  await assert.rejects(as(MIA, "update public.dumps set user_id = $1", [EVE]), /row-level security/);
});

test("the same id can be Mia's and Eve's, and neither notices", async () => {
  await sync(MIA, dump("d1", { body: "from Mia" }));
  await sync(EVE, dump("d1", { body: "from Eve" }));
  assert.equal((await sync(MIA)).dumps[0].body, "from Mia");
  assert.equal((await sync(EVE)).dumps[0].body, "from Eve");
});

test("asking twice does it once", async () => {
  await claim(MIA, photoOf(MIA, "d1").path);
  await claim(MIA, photoOf(MIA, "d1").path);
  await sync(MIA, dump("d1", { photos: [photoOf(MIA, "d1")] }));
  await sync(MIA, dump("d1", { photos: [photoOf(MIA, "d1")], body: "again" }));
  const more = photoOf(MIA, "d1", "b.jpg");
  await claim(MIA, more.path);
  await sync(MIA, { do: "addPhotos", id: "d1", photos: [more] });
  await sync(MIA, { do: "addPhotos", id: "d1", photos: [more] });
  await sync(MIA, { do: "addFolder", id: "f1", name: "ideas" });
  const news = await sync(MIA, { do: "addFolder", id: "f1", name: "ideas" });
  assert.deepEqual([news.total, news.dumps[0].body, news.folders.length], [1, "hello", 1]);
  assert.deepEqual(
    news.dumps[0].photos.map((photo) => photo.path.at(-5)),
    ["a", "b"],
  );
});

test("a late copy doesn't bring a deleted dump back", async () => {
  await sync(MIA, dump("d1"));
  await sync(MIA, { do: "delete", ids: ["d1"] });
  const news = await sync(MIA, dump("d1"), new Date().toISOString());
  assert.deepEqual([news.total, news.gone], [0, ["d1"]]);
});

test("only what is new is sent again", async () => {
  await sync(MIA, dump("old"));
  await db.exec(
    "alter table public.dumps disable trigger on_dump; update public.dumps set changed_at = now() - interval '1 hour'; alter table public.dumps enable trigger on_dump",
  );
  const { now } = await sync(MIA);
  await sync(MIA, dump("new"));
  const news = await sync(MIA, null, now);
  assert.deepEqual([news.dumps.map((each) => each.id), news.total], [["new"], 2]);
});

test("a folder goes, its dumps stay, and other devices hear about both", async () => {
  await sync(MIA, { do: "addFolder", id: "f1", name: "ideas" });
  await sync(MIA, dump("d1", { folderId: "f1" }));
  await sync(MIA, dump("d2", { folderId: "never-made" }));
  const news = await sync(MIA, { do: "dropFolder", id: "f1" });
  assert.deepEqual([news.folders, news.dumps.map((each) => each.folderId)], [[], [null, null]]);
});

test("photos nothing uses are handed over to be deleted", async () => {
  const [a, b] = [photoOf(MIA, "d1"), photoOf(MIA, "d1", "b.jpg")];
  await claim(MIA, a.path);
  await claim(MIA, b.path);
  assert.deepEqual((await sync(MIA, dump("d1", { photos: [a, b] }))).free, []);
  assert.deepEqual((await sync(MIA, { do: "dropPhoto", id: "d1", path: a.path })).free, [a.path]);
  await assert.rejects(claim(MIA, a.path), /busy/);
  await freed(MIA, [a.path, b.path]); // b is still in use, so it stays
  assert.deepEqual((await sync(MIA, { do: "delete", ids: ["d1"] })).free, [b.path]);

  // sent ahead of a dump that comes three days later
  const c = photoOf(MIA, "d2");
  await claim(MIA, c.path);
  await db.exec("update public.files set created_at = now() - interval '3 days'");
  assert.ok((await sync(MIA)).free.includes(c.path));
  await assert.rejects(sync(MIA, dump("d2", { photos: [c] })), /photos-missing/);
  await freed(MIA, [c.path]);
  await claim(MIA, c.path);
  assert.equal((await sync(MIA, dump("d2", { photos: [c] }))).total, 1);
});

test("a new face frees the old one", async () => {
  const [a, b] = ["a", "b"].map((name) => `users/${MIA}/avatar/${name}.jpg`);
  await claim(MIA, a);
  await claim(MIA, b);
  await sync(MIA, { do: "profile", name: "Mia", avatar: a });
  const news = await sync(MIA, { do: "profile", name: "Mia", avatar: b });
  assert.deepEqual([news.profile.avatarPath, news.free], [b, [a]]);
});

test("nothing odd gets in", async () => {
  const odd = [
    { body: "" },
    { body: null },
    { body: "x".repeat(100_001) },
    { date: "soon" },
    { date: null },
    { fav: null },
    { id: "../x" },
    { id: "x".repeat(65) },
    { photos: {} },
    { photos: null },
    { photos: [{ ...photoOf(MIA, "d1"), path: `users/${MIA}/dumps/d1/../../x` }] },
    { photos: [{ ...photoOf(MIA, "d1"), type: "text/html" }] },
    { photos: [{ ...photoOf(MIA, "d1"), more: 1 }] },
    { photos: Array.from({ length: 6 }, (_, k) => photoOf(MIA, "d1", `${k}.jpg`)) },
  ];
  for (const part of odd)
    await assert.rejects(sync(MIA, dump("d1", part)), undefined, JSON.stringify(part).slice(0, 80));
  for (const op of [
    { do: "drop table" },
    {},
    { do: "theme", name: "Mia", theme: "pink" },
    { do: "addFolder", id: "f", name: "" },
  ])
    await assert.rejects(sync(MIA, op), undefined, JSON.stringify(op));
  assert.equal((await sync(MIA)).total, 0);
});

test("nobody can fill the place up", async () => {
  await db.query(
    "insert into public.files (user_id, path, size) select $1::uuid, 'users/' || $1::text || '/dumps/d/' || n, 2000000 from generate_series(1, 99) n",
    [MIA],
  );
  await claim(MIA, photoOf(MIA, "d1").path);
  await assert.rejects(claim(MIA, photoOf(MIA, "d2").path), /too-many/);
  await db.exec("update public.files set created_at = now() - interval '25 hours'");
  await claim(MIA, photoOf(MIA, "d2").path, 8_000_000);
  await assert.rejects(claim(MIA, photoOf(MIA, "d3").path, 8_000_000), /storage-full/);
  await claim(EVE, photoOf(EVE, "d1").path);

  await db.query(
    "insert into public.dumps (user_id, id, body, day) select $1::uuid, 'd' || n, 'x', now() from generate_series(1, 200) n",
    [MIA],
  );
  await assert.rejects(sync(MIA, dump("one-more")), /too-many/);
  await sync(EVE, dump("fine"));
});

test("nobody can claim to have written in the future", async () => {
  const { dumps } = await sync(MIA, dump("d1", { createdAt: Date.now() + 9e9 }));
  assert.ok(dumps[0].createdAt <= Date.now() + 1000);
});

// ---- sharing

const CODE = "abcdefghijklmnopqrstuvwxyz1";

test("a link opens one dump, says nothing about its writer, and turns off", async () => {
  await claim(MIA, photoOf(MIA, "d1").path);
  await sync(MIA, dump("d1", { body: "the canal", photos: [photoOf(MIA, "d1")] }));
  await sync(MIA, dump("d2", { body: "a secret" }));
  await sync(MIA, { do: "theme", name: "Mia", theme: "wax" });
  assert.equal(await link(MIA, "d1", CODE), CODE);
  assert.equal(await link(MIA, "d1", CODE.toUpperCase()), CODE, "one link for a dump, however often they ask");
  const open = await seen(CODE);
  assert.deepEqual(Object.keys(open).sort(), ["body", "date", "photos", "theme"]);
  assert.deepEqual([open.body, open.theme], ["the canal", "wax"]);

  const mine = (await sync(MIA)).dumps;
  assert.deepEqual(
    mine.map((each) => each.link?.code),
    [CODE, undefined],
  );
  // Eve can't turn it off, or make one for a dump that isn't hers
  await link(EVE, "d1", null);
  await assert.rejects(link(EVE, "d2", "e".repeat(27)), /refused/);
  assert.equal((await seen(CODE)).body, "the canal");
  assert.deepEqual((await sync(EVE)).dumps, []);

  await link(MIA, "d1", null);
  assert.equal(await seen(CODE), null);
  assert.equal(await seen("x".repeat(27)), null, "off and never there look the same");
  await link(MIA, "d1", CODE);
  await sync(MIA, { do: "delete", ids: ["d1"] });
  assert.equal(await seen(CODE), null, "gone with the dump");
});

test("nobody reads the lists of links, people and invites", async () => {
  for (const who of [MIA, null])
    for (const table of ["links", "members", "invites"])
      await assert.rejects(as(who, `select * from public.${table}`), /permission denied/);
  await assert.rejects(as(MIA, "select * from public.together($1)", [EVE]), /permission denied/);
  for (const call of ["join_folder('x')", "link('d1', null)", "may_see('x')", "shared()", "delete_me()", "my_links()"])
    await assert.rejects(as(null, `select public.${call}`), /permission denied/, call);
});

/** Mia's folder "evenings", with Eve in it, and one dump of each. */
async function evenings() {
  await sync(MIA, { do: "theme", name: "Mia", theme: "wax" });
  await sync(EVE, { do: "theme", name: "Eve", theme: "wax" });
  await sync(MIA, { do: "addFolder", id: "f1", name: "evenings" });
  await claim(MIA, photoOf(MIA, "m1").path);
  await sync(MIA, dump("m1", { body: "from Mia", folderId: "f1", photos: [photoOf(MIA, "m1")], fav: true }));
  await sync(MIA, dump("m2", { body: "Mia's own" }));
  await invite(MIA, "f1", "a");
  const id = await join(EVE, "a");
  await sync(EVE, dump("e1", { body: "from Eve", folderId: id }));
  await sync(EVE, dump("e2", { body: "Eve's own" }));
  return id;
}

test("in a shared folder everybody sees that folder, and nothing else", async () => {
  const id = await evenings();
  assert.equal(id, `${MIA}/f1`);
  const eve = (await sync(EVE)).shared;
  assert.deepEqual(
    eve.dumps.map((each) => [each.id, each.by, each.body, each.folderId]),
    [[`${MIA}~m1`, MIA, "from Mia", id]],
  );
  assert.equal("fav" in eve.dumps[0], false, "whether Mia likes it is hers");
  assert.deepEqual(
    eve.folders.map((each) => [each.id, each.name, each.people.map(({ name }) => name)]),
    [[id, "evenings", ["Mia", "Eve"]]],
  );
  const mia = (await sync(MIA)).shared;
  assert.deepEqual([mia.folders[0].id, mia.dumps.map((each) => each.body)], ["f1", ["from Eve"]]);
  assert.equal((await sync(EVE, null, null)).total, 2, "what others wrote is not counted as hers");
  // asked again, there is nothing new to tell
  const again = await as(EVE, "select public.sync(null, null, $1) as news", [eve.mark]);
  assert.equal(again[0].news.shared, null);

  assert.equal(await mayLook(EVE, photoOf(MIA, "m1").path), true);
  assert.equal(await mayLook(EVE, photoOf(MIA, "m2").path), false);
  assert.equal(await mayLook(SAM, photoOf(MIA, "m1").path), false);
  assert.deepEqual((await sync(SAM)).shared.folders, []);
});

test("in a shared folder nobody changes what someone else wrote", async () => {
  const id = await evenings();
  for (const target of ["m1", `${MIA}~m1`]) {
    await sync(EVE, { do: "edit", id: target, body: "mine now" });
    await sync(EVE, { do: "delete", ids: [target] });
    await sync(EVE, { do: "dropPhoto", id: target, path: photoOf(MIA, "m1").path });
  }
  await sync(MIA, { do: "edit", id: "e1", body: "mine now" });
  await as(EVE, "update public.dumps set body = 'mine now' where user_id <> $1", [EVE]);
  // Eve can't close it, invite others, or throw Mia out
  for (const folder of ["f1", id]) {
    await sync(EVE, { do: "closeFolder", id: folder });
    await sync(EVE, { do: "dropFolder", id: folder });
    await sync(EVE, { do: "takeOut", id: folder, who: MIA });
    await assert.rejects(invite(EVE, folder, "b"), /refused/);
  }
  const [mia, eve] = [await sync(MIA), await sync(EVE)];
  assert.equal(mia.dumps.find((each) => each.id === "m1").body, "from Mia");
  assert.equal(eve.dumps.find((each) => each.id === "e1").body, "from Eve");
  assert.deepEqual([mia.shared.folders[0].people.length, mia.shared.folders[0].closes], [2, null]);
});

test("nobody puts anything in a folder they are not in", async () => {
  const id = await evenings();
  const news = await sync(SAM, dump("s1", { folderId: id }));
  assert.equal(news.dumps[0].folderId, null, "the dump is saved, the folder isn't");
  await assert.rejects(
    as(SAM, "update public.dumps set in_owner = $1, in_folder = 'f1'", [MIA]),
    /violates foreign key/,
    "not straight into the table either",
  );
  await sync(SAM, { do: "edit", id: "s1", folderId: id });
  assert.deepEqual(
    (await sync(MIA)).shared.dumps.map((each) => each.body),
    ["from Eve"],
  );
});

test("an invite works once, for a day, and not for whoever made it", async () => {
  await sync(MIA, { do: "theme", name: "Mia", theme: "wax" });
  await sync(MIA, { do: "addFolder", id: "f1", name: "evenings" });
  await invite(MIA, "f1", "a");
  const says = async (letter) => (await as(null, "select public.invited($1) as it", [HASH(letter)]))[0].it;
  assert.deepEqual(await says("a"), { folder: "evenings", by: "Mia" });
  await assert.rejects(join(MIA, "a"), /own-invite/);
  await join(EVE, "a");
  await join(EVE, "a"); // the first answer got lost
  await assert.rejects(join(SAM, "a"), /old-invite/);
  assert.equal(await says("a"), null);

  await invite(MIA, "f1", "b");
  await db.exec("update public.invites set created_at = now() - interval '24 hours 1 minute'");
  assert.equal(await says("b"), null);
  await assert.rejects(join(SAM, "b"), /old-invite/);
  await assert.rejects(join(SAM, "c"), /old-invite/);

  for (let k = 0; k < 20; k++) await as(MIA, "select public.invite('f1', $1)", [k.toString(16).padStart(64, "0")]);
  await assert.rejects(invite(MIA, "f1", "d"), /too-many/);
});

test("a shared folder stays open for two days after it is closed, then everybody keeps their own", async () => {
  const id = await evenings();
  await invite(MIA, "f1", "b");
  let mia = await sync(MIA, { do: "dropFolder", id: "f1" });
  const hours = (mia.shared.folders[0].closes - Date.now()) / 3_600_000;
  assert.ok(hours > 47.9 && hours < 48.1, `${hours} hours`);
  await assert.rejects(join(SAM, "b"), /old-invite/);
  // reading goes on, adding doesn't
  assert.equal((await sync(EVE)).shared.dumps.length, 1);
  assert.equal((await sync(EVE, dump("e3", { folderId: id }))).dumps.find((each) => each.id === "e3").folderId, null);

  mia = await sync(MIA, { do: "openFolder", id: "f1" });
  assert.equal(mia.shared.folders[0].closes, null, "changed her mind");
  await sync(MIA, { do: "closeFolder", id: "f1" });
  await db.exec("update public.folders set closes_at = now() - interval '1 minute' where closes_at is not null");
  assert.equal(await mayLook(EVE, photoOf(MIA, "m1").path), false);
  const eve = await sync(EVE);
  assert.deepEqual([eve.shared.folders, eve.shared.dumps], [[], []]);
  assert.deepEqual(eve.dumps.map((each) => [each.id, each.folderId]).sort(), [
    ["e1", null],
    ["e2", null],
    ["e3", null],
  ]);
  mia = await sync(MIA);
  assert.deepEqual([mia.folders.length, mia.dumps.find((each) => each.id === "m1").folderId], [1, "f1"]);
});

test("leaving and being taken out: their dumps go along", async () => {
  const id = await evenings();
  const eve = await sync(EVE, { do: "leaveFolder", id });
  assert.deepEqual([eve.shared.folders, eve.dumps.find((each) => each.id === "e1").folderId], [[], null]);
  assert.deepEqual((await sync(MIA)).shared.dumps, []);

  await invite(MIA, "f1", "b");
  await join(EVE, "b");
  await sync(EVE, { do: "edit", id: "e1", folderId: id });
  assert.equal((await sync(MIA)).shared.dumps.length, 1);
  await sync(MIA, { do: "takeOut", id: "f1", who: EVE });
  assert.equal((await sync(EVE)).dumps.find((each) => each.id === "e1").folderId, null);
  assert.equal(await mayLook(EVE, photoOf(MIA, "m1").path), false);
});

test("an account is only deleted right after signing in, and only your own", async () => {
  const id = await evenings();
  await link(MIA, "m2", CODE);
  const goodbye = (who, secondsAgo) =>
    db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      const amr = secondsAgo === null ? [] : [{ method: "password", timestamp: Date.now() / 1000 - secondsAgo }];
      await tx.query(
        "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
        [who, JSON.stringify({ sub: who, amr })],
      );
      await tx.query("select public.delete_me()");
    });
  await assert.rejects(goodbye(MIA, 3600), /sign-in-again/);
  await assert.rejects(goodbye(MIA, null), /sign-in-again/);
  await goodbye(MIA, 5);
  for (const table of ["profiles", "folders", "dumps", "gone", "files"])
    assert.deepEqual((await db.query(`select * from public.${table} where user_id = '${MIA}'`)).rows, [], table);
  assert.equal(await seen(CODE), null);
  const eve = await sync(EVE);
  assert.deepEqual([eve.total, eve.shared.folders, eve.dumps.map((each) => each.folderId)], [2, [], [null, null]], id);
});
