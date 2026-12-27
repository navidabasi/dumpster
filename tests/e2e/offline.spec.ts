import { expect, picture, test } from "./app";

const HERE = "kept right here. it sends itself once you're online.";

test("without a connection it opens, takes dumps and changes, and sends them later", async ({ app, page, context }) => {
  await app.withDumps("from before", ["older", "2026-01-02"]);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForTimeout(500); // the letters are being kept
  await context.setOffline(true);
  await app.open();
  await expect(page.locator(".accountAvatar")).toBeVisible();

  await page.getByLabel("Add photos").setInputFiles(picture("train.png"));
  await app.dump("written on a train");
  await expect(app.lit).toContainText("written on a train", { timeout: 15_000 });
  await expect(app.lit.getByRole("status")).toContainText(HERE);
  await expect(app.lit.locator(".snap img")).toHaveJSProperty("naturalWidth", 2);
  await app.lit.getByRole("button", { name: "Add to favorites" }).click();

  // everything else can be changed too, and all of it survives closing the app
  await page.keyboard.press("ArrowDown");
  await expect(app.lit).toContainText("from before");
  await expect(app.lit.getByRole("status")).toHaveCount(0);
  await app.lit.getByRole("button", { name: "Edit this dump" }).click();
  await page.getByRole("textbox", { name: "Edit this dump" }).fill("from before, better");
  await app.lit.getByRole("button", { name: "dump it." }).click();
  await expect(app.lit).toContainText("from before, better");
  await expect(app.lit.getByRole("status")).toContainText(HERE);
  await app.open();
  await app.tab("timeline");
  await expect(app.lit).toContainText("written on a train");
  await expect(app.lit.getByRole("button", { name: "Remove from favorites" })).toBeVisible();
  await expect(app.lit.locator(".snap img")).toHaveJSProperty("naturalWidth", 2);

  await app.lit.getByRole("button", { name: "try again" }).click();
  await expect(app.lit.getByRole("status")).toContainText(HERE);
  expect((await app.stored()).dumps.map(({ body }) => body).sort()).toEqual(["from before", "older"]);

  await context.setOffline(false);
  await expect(page.getByText("all sent. your account has everything.")).toBeVisible();
  await expect(app.lit.getByRole("status")).toHaveCount(0);
  const { dumps, files } = await app.stored();
  expect(dumps.map(({ body, fav }) => [body, fav]).sort()).toEqual([
    ["from before, better", false],
    ["older", false],
    ["written on a train", true],
  ]);
  expect(files).toEqual([dumps.find(({ fav }) => fav)!.photos[0].path]);
});

test("a dump that never left can be thrown away, and signing out warns about the others", async ({
  app,
  page,
  context,
}) => {
  await app.withDumps("from before");
  await context.setOffline(true);
  await app.dump("on second thought, no");
  await expect(app.lit.getByRole("status")).toContainText(HERE, { timeout: 15_000 });
  await app.lit.getByRole("button", { name: "Delete this dump" }).click();
  await app.sheet.getByRole("button", { name: "delete", exact: true }).click();
  await expect(app.lit).toContainText("from before");

  await app.tab("write");
  await app.dump("but this one, yes");
  await expect(app.lit.getByRole("status")).toContainText(HERE, { timeout: 15_000 });
  await app.menu("sign out");
  await expect(app.sheet).toContainText("some changes haven't reached your account yet.");
  await app.sheet.getByRole("button", { name: "stay" }).click();
  await context.setOffline(false);
  await expect.poll(async () => (await app.stored()).dumps.length).toBe(2);
  await app.menu("sign out");
  await expect(page.locator(".topBar").getByRole("button", { name: "sign up" })).toBeVisible();
  const left = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("dumpster");
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction(["kept", "waiting", "photos"]);
    const counts = ["kept", "waiting", "photos"].map(
      (name) =>
        new Promise<number>((resolve) => {
          const request = tx.objectStore(name).count();
          request.onsuccess = () => resolve(request.result);
        }),
    );
    return Promise.all(counts);
  });
  expect(left, "nothing of the account stays on the phone").toEqual([0, 0, 0]);
  expect(await page.evaluate(() => localStorage.getItem("dumpster:who"))).toBeNull();
});

test("a visitor's dump waits for a connection, and only then for an account", async ({ app, page, context }) => {
  await app.open();
  await context.setOffline(true);
  await app.dump("hello from nowhere");
  await expect(page.getByText("it only needs an account once you're back.")).toBeVisible();
  await expect(app.gate).toHaveCount(0);
  await context.setOffline(false);
  await expect(app.gate).toContainText("hello from nowhere");
  await app.signUp();
  await expect(app.lit).toContainText("hello from nowhere", { timeout: 15_000 });
  expect((await app.stored()).dumps).toHaveLength(1);
});

test("what one tab does shows up in the other", async ({ app, page, context }) => {
  await app.withDumps("one");
  const other = await context.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "timeline" }).click();
  await expect(other.locator('[data-on="1"] .timelineCard')).toContainText("one");
  await app.dump("two");
  await expect(app.lit).toContainText("two", { timeout: 15_000 });
  await expect(other.locator(".timelineCard")).toHaveCount(2);
  await app.menu("sign out");
  await expect(other.locator(".topBar").getByRole("button", { name: "sign up" })).toBeVisible();
  await page.close();
});
