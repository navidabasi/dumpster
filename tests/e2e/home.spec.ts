import type { Page } from "@playwright/test";
import { expect, test } from "./app";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0";

/** The other tests have been asked already. */
const askAgain = (page: Page) => page.evaluate(() => localStorage.removeItem("dumpster:home"));

/** Chrome only asks on pages it likes, and never here. This is a browser that can't, or one that just did. */
const without = (page: Page) =>
  page.addInitScript(() => void delete (window as { onbeforeinstallprompt?: unknown }).onbeforeinstallprompt);
const offer = (page: Page) =>
  page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, { prompt: async () => void (document.title = "asked") });
    window.dispatchEvent(event);
  });

test.describe("iPhone", () => {
  test.use({ userAgent: IPHONE });

  test("the steps come up once, and stay in the menu", async ({ app, page }) => {
    await without(page);
    await app.withDumps("one", "two");
    await askAgain(page);
    await app.open();
    await expect(app.sheet).toContainText("add dumpster to your home screen");
    await expect(app.sheet).toContainText("tap share");
    await expect(app.sheet).toContainText("sign in once more");
    await app.sheet.getByRole("button", { name: "got it" }).click();
    await expect(app.sheet).toHaveCount(0);

    await app.open();
    await page.waitForTimeout(3500);
    await expect(app.sheet).toHaveCount(0);
    await app.menu("add to home screen");
    await expect(app.sheet).toContainText("tap share");
  });

  test("nothing about it from the home screen itself", async ({ app, page }) => {
    await without(page);
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await app.withDumps("one", "two");
    await askAgain(page);
    await app.open();
    await page.waitForTimeout(3500);
    await expect(app.sheet).toHaveCount(0);
    await app.openMenu();
    await expect(app.sheet.getByRole("button", { name: "favorites" })).toBeVisible();
    await expect(app.sheet.getByRole("button", { name: "home screen" })).toHaveCount(0);
  });

  test("a visitor isn't interrupted, but finds it in the menu", async ({ app, page }) => {
    await without(page);
    await app.open();
    await askAgain(page);
    await app.open();
    await page.waitForTimeout(3500);
    await expect(app.sheet).toHaveCount(0);
    await app.menu("add to home screen");
    await expect(app.sheet).toContainText("tap share");
  });
});

for (const [name, userAgent, row] of [
  ["Mac", MAC, "add to dock"],
  ["Instagram", INSTAGRAM, null],
] as const)
  test.describe(name, () => {
    test.use({ userAgent });
    test(row ? `the menu says ${row}` : "the menu keeps quiet, it can't be done there", async ({ app, page }) => {
      await without(page);
      await app.open();
      await app.openMenu();
      await expect(app.sheet.getByRole("button", { name: "folders" })).toBeVisible();
      await expect(app.sheet.getByRole("button", { name: /home screen|dock|install/ })).toHaveCount(row ? 1 : 0);
      if (row) await expect(app.sheet.getByRole("button", { name: row })).toBeVisible();
    });
  });

test("Chrome and Edge: our button opens the browser's own question", async ({ app, page }) => {
  await app.withDumps("one", "two");
  await askAgain(page);
  await app.open();
  await offer(page);
  await expect(app.sheet).toContainText("install dumpster on your computer");
  await app.sheet.getByRole("button", { name: "install it" }).click();
  await expect(page).toHaveTitle("asked");
  await expect(app.sheet).toHaveCount(0);
  // it only works once
  await app.openMenu();
  await expect(app.sheet.getByRole("button", { name: "install the app" })).toHaveCount(0);
});

test("the browser finds a name, a start and icons of the sizes it wants", async ({ app, page }) => {
  await app.open();
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const answer = await page.request.get(href!);
  expect(answer.headers()["content-type"]).toContain("json");
  const manifest = await answer.json();
  expect(manifest).toMatchObject({ short_name: "dumpster", start_url: "/", display: "standalone" });
  for (const icon of manifest.icons) {
    const png = await (await page.request.get(icon.src)).body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
  }
});
