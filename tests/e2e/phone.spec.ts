import { expect, test } from "./app";

test("the menu slides in from the side and goes away again", async ({ app, page }) => {
  await app.withDumps("on the phone", "and another");
  const side = page.locator(".sideIn");
  await expect(side).not.toBeInViewport();
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await expect(side).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator(".menuPanel")).toBeHidden();
  await expect(side.getByRole("button", { name: "Change the theme" })).toBeVisible();
  await page.locator(".sideShade").tap({ position: { x: 10, y: 400 } });
  await expect(side).not.toBeInViewport();

  await app.menu("calendar");
  await expect(page.locator(".gridCard")).toHaveCount(2);
  await app.menu("timeline");
  await expect(app.lit).toContainText("on the phone");
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await page.keyboard.press("Escape");
  await expect(side).not.toBeInViewport();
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
