import type { Page } from "@playwright/test";
import { expect, test } from "./app";

test("the menu rises from the bottom edge and sinks back", async ({ app, page }) => {
  await app.withDumps("on the phone", "and another");
  const card = page.locator(".riseMenu .riseIn");
  await expect(card).not.toBeInViewport();
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await expect(card).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator(".menuPanel")).toBeHidden();
  await expect(card.getByRole("button", { name: "Change the theme" })).toBeVisible();
  await page.locator(".riseMenu .riseShade").tap({ position: { x: 10, y: 100 } });
  await expect(card).not.toBeInViewport();

  await app.menu("calendar");
  await expect(page.locator(".gridCard")).toHaveCount(2);
  await app.menu("timeline");
  await expect(app.lit).toContainText("on the phone");
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await page.keyboard.press("Escape");
  await expect(card).not.toBeInViewport();
});

test("signing up comes up over the composer and goes back down", async ({ app, page }) => {
  await app.open();
  await app.box.fill("from my pocket");
  await app.dumpButton.tap();
  await expect(app.gate).toBeInViewport({ ratio: 0.99 });
  await page.getByRole("button", { name: "Back to your dump" }).tap();
  await expect(app.gate).toHaveCount(0);
  await expect(app.box).toHaveValue("from my pocket");
  await app.dumpButton.tap();
  await app.signUp();
  await expect(app.lit).toContainText("from my pocket", { timeout: 15_000 });
});

test("in the glowing themes a swipe turns to the next dump, and a long one scrolls", async ({ app, page }) => {
  test.slow();
  const long = Array.from({ length: 90 }, (_, k) => `line ${k} of something that would not stop.`).join(" ");
  await app.withDumps("the newest", long, "the oldest");
  const swipe = (from: number, to: number) =>
    page.evaluate(
      ([start, end]) => {
        const target = document.querySelector(".tl article, .dug")!;
        const touch = (y: number) => new Touch({ identifier: 1, target, clientX: 190, clientY: y });
        const fire = (type: string, list: Touch[], changed: Touch[]) =>
          target.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: list, changedTouches: changed }));
        fire("touchstart", [touch(start)], [touch(start)]);
        fire("touchend", [], [touch(end)]);
      },
      [from, to],
    );
  for (const theme of ["spotlight", "landfill"]) {
    await app.pickTheme(theme);
    await page.locator(".tabs").getByRole("button", { name: "timeline" }).tap();
    const dump = page.locator(".tl article, .dug");
    await expect(dump).toContainText("the newest");
    await swipe(600, 400);
    await expect(dump).toContainText("line 0 of something");
    const words = dump.locator(".curBody, .dugBody");
    expect(await words.evaluate((node) => node.scrollHeight > node.clientHeight + 100)).toBe(true);
    await expect(dump.getByRole("button", { name: "Edit this dump" })).toBeInViewport({ ratio: 1 });
    await swipe(400, 600);
    await expect(dump).toContainText("the newest");
  }
});

test("nothing is wider than the screen", async ({ app, page }) => {
  test.slow();
  await app.withDumps("a", "b");
  for (const theme of ["in the light", "prints", "spotlight", "landfill"]) {
    await app.pickTheme(theme);
    for (const view of ["write", "timeline", "calendar"]) {
      await app.menu(view);
      const wide = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.querySelector(".dz")?.scrollLeft,
      ]);
      expect(wide).toEqual([390, 0]);
    }
  }
});

/** One finger, down at the first point and up at the last, `ms` between them. */
async function drag(page: Page, points: [x: number, y: number][], ms: number): Promise<void> {
  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: [number, number]) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  await send("touchStart", points[0]);
  for (const point of points.slice(1)) {
    await page.waitForTimeout(ms);
    await send("touchMove", point);
  }
  await send("touchEnd");
  await touch.detach();
}

test("a card follows the finger: let go early and it stays, throw it down and it closes", async ({ app, page }) => {
  await app.withDumps("the newest", "the one before");
  await app.pickTheme("spotlight");
  await app.menu("timeline");
  const dump = page.locator(".tl article");
  await expect(dump).toContainText("the newest");
  const menu = page.locator(".riseMenu .riseIn");
  const top = () => menu.evaluate((node) => Math.round(node.getBoundingClientRect().top));
  const settled = async () => {
    await expect(menu).toBeInViewport({ ratio: 0.99 });
    await expect.poll(async () => (await top()) === (await top())).toBe(true);
  };

  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await settled();
  await page.waitForTimeout(700);
  const home = await top();
  // slowly, starting on a row, and not far: it springs back and the row is not pressed
  await drag(page, [[190, home + 200], [190, home + 215], [190, home + 240], [190, home + 260], [190, home + 262]], 60); // prettier-ignore
  await expect.poll(top).toBe(home);
  await expect(menu).toBeVisible();

  // a short, quick flick is enough; the timeline behind it stays where it was
  await drag(page, [[190, home + 200], [190, home + 215], [190, home + 250], [190, home + 300]], 12); // prettier-ignore
  await expect(menu).toBeHidden();
  await expect(dump).toContainText("the newest");

  // sideways goes through the themes instead
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await menu.getByRole("button", { name: "Change the theme" }).tap();
  const row = page.locator(".themeRow");
  await expect(app.sheet.getByRole("button", { name: "spotlight" })).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(700);
  const before = await row.evaluate((node) => node.scrollLeft);
  const { y } = (await row.boundingBox())!;
  await drag(page, [[300, y + 40], [280, y + 40], [220, y + 41], [120, y + 42], [60, y + 42]], 20); // prettier-ignore
  await expect.poll(() => row.evaluate((node) => node.scrollLeft)).toBeGreaterThan(before + 60);
  await expect(app.sheet).toBeVisible();
});

test("the logo stays clear of the writing box", async ({ app, page }) => {
  await app.open();
  for (const theme of ["spotlight", "lights on", "wax", "landfill"]) {
    await app.pickTheme(theme);
    await page.waitForTimeout(900);
    const gap = await page.evaluate(() => {
      const logo = document.querySelector(".logo")!;
      // the letters hang a sixth of their size below the line
      const letters = logo.getBoundingClientRect().bottom + parseFloat(getComputedStyle(logo).fontSize) / 6;
      return document.querySelector(".blob.write")!.getBoundingClientRect().top - letters;
    });
    expect(gap, theme).toBeGreaterThan(8);
  }
});

test("a liked heart has nothing behind it", async ({ app }) => {
  await app.open();
  const heart = app.page.locator(".heartKey").first();
  await heart.tap();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(heart).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("faces are round: a tall photo is cropped, and a drawn one can be picked instead", async ({ app, page }) => {
  await app.withDumps("mine");
  const tall = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 300, height: 700 });
    canvas.getContext("2d")!.fillRect(0, 0, 300, 700);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const round = async (where: string) => {
    const box = (await page.locator(where).locator("visible=true").first().boundingBox())!;
    expect(Math.abs(box.width - box.height), where).toBeLessThan(1.5);
  };
  for (const theme of ["wax", "in the light"]) {
    await app.pickTheme(theme);
    await app.menu("profile");
    await app.sheet.getByLabel("Change your photo").setInputFiles({
      name: "tall.png",
      mimeType: "image/png",
      buffer: Buffer.from(tall, "base64"),
    });
    await round(".faceRow .facePic");
    await app.sheet.getByRole("button", { name: "save" }).click();
    await expect(app.sheet).toHaveCount(0);
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
    await expect(page.locator(".rise.open .riseFace .facePic")).toBeVisible();
    await round(".rise.open .riseFace .facePic");
    await page.keyboard.press("Escape");
  }

  await app.menu("profile");
  const beanie = app.sheet.getByRole("button", { name: "Drawn face: beanie" });
  await beanie.tap();
  await expect(beanie).toHaveAttribute("aria-pressed", "true");
  await app.sheet.getByRole("button", { name: "save" }).click();
  await expect(app.sheet).toHaveCount(0);
  expect((await app.stored()).files).toEqual([expect.stringMatching(/avatar.*\.webp$/)]);
});

test("from an iPhone's home screen the page takes back the strip under it", async ({ app, page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    Object.defineProperty(screen, "width", { get: () => innerWidth });
    Object.defineProperty(screen, "height", { value: 844 });
  });
  await app.withDumps("one", "two", "three", "four", "five");
  await app.menu("timeline");
  await page.waitForTimeout(1500);
  const short = page.locator("html[data-short]");
  await expect(short).toHaveCount(0);
  const scrolled = () => page.locator(".snapScroller").evaluate((node) => node.scrollTop);
  expect(await scrolled()).toBeGreaterThan(100);

  await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>(".dz")!;
    new MutationObserver(() => (document.title += "!")).observe(root, { attributeFilter: ["style"] });
  });
  await page.setViewportSize({ width: 390, height: 782 }); // no phone here to measure again, so it stays short
  await expect(short).toHaveCount(1);
  await expect(page).toHaveTitle(/!/);
  expect(await scrolled()).toBeGreaterThan(100);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(short).toHaveCount(0);
});
