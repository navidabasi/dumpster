import type { Page } from "@playwright/test";
import { expect, test } from "./app";

// what a browser does for someone who is new to the site
test.use({ launchOptions: { args: ["--autoplay-policy=document-user-activation-required"] } });

const TALL = { width: 1080, height: 1920 };
const lightOn = (page: Page) => page.locator('[data-on="1"]');

test("in a tall window the light starts on the box, and reaches every dump", async ({ app, page }) => {
  await page.setViewportSize(TALL);
  await app.open();
  await expect(lightOn(page)).toHaveAttribute("data-secn", "0");
  await page.waitForTimeout(600); // the page used to settle on the empty timeline after a moment
  await expect(lightOn(page)).toHaveAttribute("data-secn", "0");

  await app.withDumps("newest", "middle", "oldest");
  await page.mouse.move(540, 900);
  for (const body of ["newest", "middle", "oldest"]) {
    await page.keyboard.press("ArrowDown");
    await expect(app.lit).toContainText(body);
  }
});

for (const theme of ["in the light", "prints"])
  test(`you can write by clicking the blinking line, in ${theme}`, async ({ app, page }) => {
    await app.open();
    if (theme !== "in the light") await app.pickTheme(theme);
    const line = await page.locator(".pen .grow").evaluate((node) => {
      const { left, top } = node.getBoundingClientRect();
      const { paddingLeft, paddingTop, fontSize } = getComputedStyle(node);
      return { x: left + parseFloat(paddingLeft), y: top + parseFloat(paddingTop) + parseFloat(fontSize) * 0.7 };
    });
    await page.mouse.click(line.x - 6, line.y);
    await page.keyboard.type("hello");
    await expect(app.box).toHaveValue("hello");
  });

test("the light switch sounds once per session, and only in the default theme", async ({ app, page }) => {
  await page.addInitScript(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    window.Audio = class extends Audio {
      constructor(src?: string) {
        super(src);
        this.addEventListener("playing", () => heard.push(this.src));
      }
    };
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: string[] }).heard.length);
  await app.open();
  // most browsers allow no sound before the first click, some do: it is one either way
  await app.box.click();
  await expect.poll(heard).toBe(1);
  await page.waitForTimeout(300);
  await app.box.click();
  await app.box.click();
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await page.waitForTimeout(300);
  expect(await heard()).toBe(1);

  await page.reload();
  await app.box.click();
  await app.box.click();
  await page.waitForTimeout(300);
  expect(await heard()).toBe(0); // same session

  await app.pickTheme("wax");
  await page.evaluate(() => sessionStorage.clear()); // a new session
  await app.open();
  await app.box.click();
  await app.box.click();
  await page.waitForTimeout(300);
  expect(await heard()).toBe(0);
});
