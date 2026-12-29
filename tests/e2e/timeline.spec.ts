import { expect, picture, test } from "./app";

test("like, edit with a new date, and it stays that way", async ({ app, page }) => {
  await app.withDumps("newest", "slept until eleven", "oldest");
  await app.tab("timeline");
  await expect(app.lit).toContainText("newest");
  await app.lit.getByRole("button", { name: "Add to favorites" }).click();
  await expect(app.lit.getByRole("button", { name: "Remove from favorites" })).toBeVisible();

  await page.keyboard.press("ArrowDown");
  await expect(app.lit).toContainText("slept until eleven");
  await app.lit.getByRole("button", { name: "Edit this dump" }).click();
  await app.lit.getByLabel("Edit this dump").fill("slept until noon");
  await app.lit.getByLabel("Date of this dump").fill("2025-03-09");
  await app.lit.getByRole("button", { name: "dump it." }).click();
  await expect(page.getByText("Mar 9, 2025")).toBeVisible();
  await expect(app.lit).toContainText("slept until noon");

  await app.lit.getByRole("button", { name: "Edit this dump" }).click();
  await app.lit.getByLabel("Edit this dump").fill("never mind");
  await page.keyboard.press("Escape");
  await expect(app.lit).toContainText("slept until noon");

  const { dumps } = await app.stored();
  expect(dumps.find((dump) => dump.id === "d1")).toMatchObject({ body: "slept until noon", date: "2025-03-09" });
  expect(dumps.find((dump) => dump.id === "d0")).toMatchObject({ fav: true });
});

test("folders: make one, file a dump, filter by it, delete it and keep the dump", async ({ app, page }) => {
  await app.withDumps("home thing", "walk thing");
  await app.tab("timeline");
  await expect(app.lit).toContainText("home thing");
  await expect(app.lit.locator(".named")).toHaveCount(0);
  await app.still();
  await app.lit.getByRole("button", { name: "Edit this dump" }).click();
  await app.lit.getByRole("button", { name: "Put it in a folder" }).click();
  await page.getByLabel("New folder name").fill("home");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(app.lit.locator(".named")).toHaveText("home");

  await app.filters.getByRole("button", { name: /^home/ }).click();
  await expect(page.locator(".timelineCard")).toHaveCount(1);
  await expect(app.lit).toContainText("home thing");
  await app.filters.getByRole("button", { name: "Delete this folder" }).click();
  await expect(app.sheet).toContainText("the dumps inside stay in your timeline.");
  await app.sheet.getByRole("button", { name: "delete folder" }).click();
  await expect(page.locator(".timelineCard")).toHaveCount(2);
  const { dumps, folders } = await app.stored();
  expect(folders).toEqual([]);
  expect(dumps.map((dump) => dump.folderId)).toEqual([null, null]);
});

test("a notification after a long time away opens a favorite", async ({ app, page }) => {
  await app.withDumps("newest", "loved", "oldest");
  await page.goto("/?fav");
  await expect(app.lit).toBeVisible({ timeout: 15_000 }); // any of them, as long as none has a heart
  await app.still();
  await app.tab("timeline");
  await expect(app.lit).toContainText("newest");
  await app.still();
  await page.keyboard.press("ArrowDown");
  await expect(app.lit).toContainText("loved");
  await app.lit.getByRole("button", { name: "Add to favorites" }).click();
  await expect.poll(async () => (await app.stored()).dumps.filter(({ fav }) => fav).length).toBe(1);

  await page.goto("/?fav");
  await expect(app.lit).toContainText("loved", { timeout: 15_000 });
  expect(new URL(page.url()).search).toBe("");
});

test("favorites filter shows only hearts, and says so when there are none", async ({ app, page }) => {
  await app.withDumps("plain", "loved");
  await app.menu("favorites");
  await expect(page.getByText("no favorites yet. tap the heart on any dump.")).toBeVisible();
  await page.locator(".emptyState").click();
  await expect(app.lit).toContainText("plain");
  await page.keyboard.press("l");
  await app.menu("favorites");
  await expect(page.locator(".timelineCard")).toHaveCount(1);
  await expect(app.lit).toContainText("plain");
});

test("deleting asks first, and takes the photos along", async ({ app, page }) => {
  await app.withDumps("keep me");
  await app.box.fill("throw me away");
  await page.getByLabel("Add photos").setInputFiles([picture("one.png")]);
  await app.dumpButton.click();
  await expect(app.lit).toContainText("throw me away");
  expect((await app.stored()).files).toHaveLength(1);
  // Playwright scrolls to what it presses; while the page is still gliding, that sends it on to the next dump
  await page.waitForTimeout(1200);

  await app.lit.getByRole("button", { name: "Delete this dump" }).click();
  await expect(app.sheet).toContainText("delete this dump?");
  await expect(app.sheet).toContainText("1 photo");
  await expect(app.sheet).toContainText("throw me away");
  await app.sheet.getByRole("button", { name: "Keep it" }).click();
  await expect(app.lit).toContainText("throw me away");
  await app.lit.getByRole("button", { name: "Delete this dump" }).click();
  await app.sheet.getByRole("button", { name: "delete", exact: true }).click();
  await expect(page.locator(".timelineCard")).toHaveCount(1);
  await expect(app.lit).toContainText("keep me");
  await expect.poll(async () => (await app.stored()).files).toEqual([]);
});

test("photos can go in a dump that is already saved, five at most, and they stay", async ({ app, page }) => {
  await app.withDumps("no photos yet");
  await app.tab("timeline");
  const clip = app.lit.getByLabel("Put photos in this dump");
  const photos = app.lit.getByRole("button", { name: /^Open photo/ });
  await clip.setInputFiles([1, 2, 3, 4].map((k) => picture(`${k}.png`)));
  await expect(photos).toHaveCount(4);
  await clip.setInputFiles([picture("5.png"), picture("6.png")]);
  await expect(page.getByText("up to 5 photos in one dump.")).toBeVisible();
  await expect(photos).toHaveCount(5);
  await clip.setInputFiles([{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no") }]);
  await expect(page.getByText("photos can be JPG, PNG or WEBP")).toBeVisible();

  await page.reload();
  await app.tab("timeline");
  await expect(photos).toHaveCount(5);
  await expect.poll(() => photos.locator("img").evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth))).toBe(true); // prettier-ignore
  const { dumps, files } = await app.stored();
  expect(dumps[0]).toMatchObject({ body: "no photos yet" });
  expect(files.sort()).toEqual(dumps[0].photos.map((photo) => photo.path).sort());
});

test("the photo viewer opens, steps, likes, saves, deletes and closes", async ({ app, page }) => {
  await app.withDumps("no photos");
  await app.box.fill("two photos");
  await page.getByLabel("Add photos").setInputFiles([picture("one.png"), picture("two.png")]);
  await app.dumpButton.click();
  await app.lit.getByRole("button", { name: "Open photo 1 of 2" }).click();
  const viewer = page.getByRole("dialog", { name: "Photos in this dump" });
  await expect(viewer).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".vsr")).toHaveText("2 of 2");
  await page.locator(".vlike").click();
  await expect(page.locator(".vlike")).toHaveAttribute("aria-pressed", "true");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save this photo" }).click();
  expect((await download).suggestedFilename()).toMatch(/^dump-\d{4}-\d\d-\d\d-2\.png$/);
  await page.getByRole("button", { name: "Delete this photo" }).click();
  await page
    .getByRole("dialog", { name: "delete this photo?" })
    .getByRole("button", { name: "delete", exact: true })
    .click();
  await expect(page.locator(".vsr")).toHaveText("1 of 1");
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  expect((await app.stored()).files).toHaveLength(1);
});

test("search opens with the keyboard, finds words and goes there", async ({ app, page }) => {
  const long = `${"it went on and on, ".repeat(20)}until the Canal froze over.`;
  await app.withDumps("frost on the car", "the canal at dusk", "lightbulbs and oats", long);
  await page.keyboard.press("Control+k");
  const field = app.sheet.getByLabel("Search dumps");
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("inputmode", "none"); // no keyboard while the card moves
  await page.waitForTimeout(700); // the card is up
  await expect(field).not.toHaveAttribute("inputmode");
  await expect(field).toBeFocused();
  const top = (await field.boundingBox())?.y;
  expect(top).toBeLessThan(900);
  await field.fill("CANAL");
  await expect(app.sheet.locator(".foundRow")).toHaveCount(2);
  // the words are in view, even from deep inside a long dump
  await expect(app.sheet.locator("mark")).toHaveText(["canal", "Canal"]);
  await expect(app.sheet.locator(".foundRow").last()).toContainText(
    "...and on, it went on and on, until the Canal froze over.",
  );
  await page.waitForTimeout(500);
  expect((await field.boundingBox())?.y).toBe(top);
  await field.fill("zebra");
  await expect(app.sheet).toContainText("no dump has those words.");
  await field.fill("canal");
  await app.sheet.locator(".foundRow").first().click();
  await expect(app.sheet).toHaveCount(0);
  await expect(app.lit).toContainText("the canal at dusk");
});

test("the calendar opens on today, changes months, and deletes after asking", async ({ app, page }) => {
  const year = new Date().getFullYear();
  await app.withDumps(
    "now",
    ["june one", `${year - 1}-06-03`],
    ["june two", `${year - 1}-06-20`],
    ["june three", `${year - 1}-06-21`],
  );
  await app.tab("month");
  const calendar = page.locator(".overlay");
  await calendar.locator(".yearText").click();
  await calendar.locator(".pickerItem", { hasText: String(year - 1) }).click();
  await calendar.locator(".monthText").click();
  await calendar.getByRole("button", { name: "Jun", exact: true }).click();
  await expect(calendar.locator(".monthText")).toHaveText("June");
  await expect(calendar).toContainText("3 dumps");
  await expect(calendar.getByRole("button", { name: "Previous month" })).toBeDisabled();

  await calendar.locator(".gridCard", { hasText: "june two" }).getByRole("button", { name: "Delete dump" }).click();
  await expect(app.sheet).toContainText("delete this dump?");
  await app.sheet.getByRole("button", { name: "delete", exact: true }).click();
  await expect(calendar).toContainText("2 dumps");
  expect((await app.stored()).dumps.map((dump) => dump.body).sort()).toEqual(["june one", "june three", "now"]);

  await calendar.getByRole("button", { name: "Open jun 21" }).click();
  await expect(app.lit).toContainText("june three");
  await app.tab("month");
  const now = new Date().toLocaleDateString("en", { month: "long" });
  await expect(calendar.getByRole("button", { name: now, exact: true })).toBeVisible();
});

test("a hasty second tap on a bin deletes nothing", async ({ app, page }) => {
  await app.withDumps("one");
  await app.menu("folders");
  for (const name of ["a", "b", "c", "d", "e", "f"]) {
    await page.getByLabel("New folder name").fill(name);
    await page.keyboard.press("Enter");
  }
  await app.sheet.getByRole("button", { name: "Delete the folder f" }).click();
  // wherever it is while the card still moves
  await page.evaluate(() => document.querySelector<HTMLElement>(".riseGo.red")!.click());
  await expect(app.sheet).toContainText("the dumps inside stay in your timeline.");
  expect((await app.stored()).folders).toHaveLength(6);
  await app.sheet.getByRole("button", { name: "delete folder" }).click();
  await expect.poll(async () => (await app.stored()).folders.length).toBe(5);
});

test("a long timeline only draws what is near", async ({ app, page }) => {
  await app.withDumps(...Array.from({ length: 400 }, (_, k) => `dump number ${k}`));
  await app.tab("timeline");
  await expect(app.lit).toContainText("dump number 0");
  await expect(page.locator("[data-secn]")).toHaveCount(401);
  expect(await page.locator(".timelineCard").count()).toBeLessThan(20);
  await page.keyboard.press("Control+k");
  await app.sheet.getByLabel("Search dumps").fill("number 333");
  await app.sheet.locator(".foundRow").first().click();
  await expect(app.lit).toContainText("dump number 333", { timeout: 20_000 });
  expect(await page.locator(".timelineCard").count()).toBeLessThan(20);
  await page.keyboard.press("ArrowUp");
  await expect(app.lit).toContainText("dump number 332");
});

test("signing out clears the screen and this browser, but asks if something is unsaved", async ({ app, page }) => {
  await app.withDumps("private thing");
  await app.box.fill("half a thought");
  await page.getByLabel("Add photos").setInputFiles([picture("one.png")]);
  await app.menu("sign out");
  await expect(app.sheet).toContainText("signing out clears it.");
  await app.sheet.getByRole("button", { name: "stay" }).click();
  await expect(app.box).toHaveValue("half a thought");
  await app.menu("sign out");
  await app.sheet.getByRole("button", { name: "sign out anyway" }).click();

  await expect(page.locator(".topBar").getByRole("button", { name: "sign up" })).toBeVisible();
  await expect(app.box).toHaveValue("");
  await expect(page.getByText("private thing")).toHaveCount(0);
  const left = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("dumpster-draft");
      request.onsuccess = () => resolve(request.result);
    });
    const photos = await new Promise((resolve) => {
      const request = db.transaction("photos").objectStore("photos").count();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    // these belong to the device, not to whoever was signed in
    const device = ["dumpster:theme", "dumpster:home"];
    return { photos, keys: Object.keys(localStorage).filter((key) => !device.includes(key)) };
  });
  expect(left).toEqual({ photos: 0, keys: [] });
  await page.reload();
  await expect(page.getByText("your timeline is empty")).toBeAttached();
});

test("the profile keeps a name and a face", async ({ app, page }) => {
  await app.withDumps("hello");
  await app.menu("Your profile");
  await app.sheet.getByLabel("name").fill("mia f.");
  await app.sheet.getByLabel("Change your photo").setInputFiles(picture("me.png"));
  await app.sheet.getByRole("button", { name: "save" }).click();
  await expect(page.locator(".accountIdentity")).toHaveText("mia f.");
  await page.reload();
  await expect(page.locator(".accountIdentity")).toHaveText("mia f.");
  await expect(page.locator(".accountAvatar img")).toBeVisible();
  await app.menu("Your profile");
  await app.sheet.getByRole("button", { name: "Remove your photo" }).click();
  await app.sheet.getByRole("button", { name: "save" }).click();
  await expect(page.locator(".accountAvatar img")).toHaveCount(0);
  expect((await app.stored()).files).toEqual([]);
});

test("quick arrow keys each count, even while the page is still moving", async ({ app, page }) => {
  await app.withDumps(...Array.from({ length: 12 }, (_, k) => `dump number ${k}.`));
  await expect(page.getByText("dump number 0.")).toBeAttached();
  for (let k = 0; k < 5; k++) await page.keyboard.press("ArrowDown");
  await expect(app.lit).toContainText("dump number 4.");
  for (let k = 0; k < 3; k++) await page.keyboard.press("ArrowUp");
  await expect(app.lit).toContainText("dump number 1.");
});

test("an empty box starts them off with another sentence after every dump", async ({ app }) => {
  await app.withDumps();
  await expect(app.box).toHaveAttribute("placeholder", /^.+\.\.\.$/);
  const first = await app.box.getAttribute("placeholder");
  await app.dump("one");
  await expect(app.lit).toContainText("one");
  await app.tab("write");
  await expect(app.box).toHaveValue("");
  await expect(app.box).toHaveAttribute("placeholder", /^.+\.\.\.$/);
  expect(await app.box.getAttribute("placeholder")).not.toBe(first);
});
