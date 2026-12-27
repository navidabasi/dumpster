import type { Page, Route } from "@playwright/test";
import { App, expect, test } from "./app";

const SCRIPTS = /\/_next\/static\/.*\.js/;

/** Loses every script this many times before it gets through. */
async function lose(page: Page, times: number): Promise<void> {
  const asked = new Map<string, number>();
  await page.route(SCRIPTS, (route: Route) => {
    const { pathname } = new URL(route.request().url());
    asked.set(pathname, (asked.get(pathname) ?? 0) + 1);
    return (asked.get(pathname) ?? 0) > times ? route.continue() : route.abort();
  });
}

// these don't use `app`, which takes every lost file for an error

test("lost scripts are fetched again until everything works, and no words get lost", async ({ page }) => {
  const app = new App(page);
  await lose(page, 2);
  await page.goto("/");
  // typed while the page is still only a picture of the app
  await app.box.fill("still here");
  await expect(page.locator(".signUp")).toBeVisible({ timeout: 25_000 });
  await expect(app.box).toHaveValue("still here");
  await app.dumpButton.click();
  await expect(app.gate).toContainText("still here");
});

test.describe("in a Persian browser", () => {
  test.use({ locale: "fa-IR" });

  test("a page that can't start says so, and trying again helps", async ({ page }) => {
    let stuck = true;
    // never answered, like on a line that hangs
    await page.route(SCRIPTS, (route) => (stuck ? undefined : route.continue()));
    await page.goto("/", { waitUntil: "commit" });
    const late = page.locator("#late");
    await expect(late).toHaveText("داره باز می‌شه...");
    await expect(late).toContainText("اینترنت کنده.", { timeout: 15_000 });
    stuck = false;
    await late.getByRole("button", { name: "دوباره" }).click();
    await expect(page.getByRole("button", { name: "منو", exact: true })).toBeVisible();
    await expect(late).toHaveCount(0);
  });
});
